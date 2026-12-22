// What do database sessions wait for when a network sits between the app and PostgreSQL?
// npx tsx harness/lock-waits.ts   (about a minute)
import { runLoad } from './load.js';
import { randomItems } from './scenarios.js';
import { configureProvider, startInfra, startVariant } from './session.js';

const infra = await startInfra(false);
let next = 0;
const ownRow = () => [{ sku: `P${next++ % 2000}`, qty: 1 }];

try {
  for (const net of [0, 1]) {
    for (const [name, items] of [
      ['shared stock rows', randomItems],
      ['a stock row per order', ownRow],
    ] as const) {
      await configureProvider({ latencyMs: 50 }, true);
      const variant = await startVariant(infra, 'monolith', {}, net);
      await infra.pg.query(
        'monolith',
        `INSERT INTO inventory.products
         SELECT (jsonb_populate_record(p, jsonb_build_object('sku', 'P' || g))).*
         FROM inventory.products p, generate_series(0, 1999) g WHERE p.sku = 'LATTE'`,
      );
      let lockWaits = 0;
      let samples = 0;
      const timer = setInterval(() => {
        void infra.pg
          .query(
            'postgres',
            `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = 'monolith' AND wait_event_type = 'Lock'`,
          )
          .then(([row]) => {
            lockWaits += Number(row!.n);
            samples++;
          });
      }, 100);
      const load = await runLoad({
        baseUrl: variant.spec.baseUrl,
        concurrency: 64,
        durationMs: 7000,
        items,
      });
      clearInterval(timer);
      const confirmed = load.samples.filter((s) => s.final === 'CONFIRMED').length;
      console.log(
        `${net} ms each way, ${name}: ${Math.round((confirmed / load.elapsedMs) * 1000)} orders/s, ` +
          `${(lockWaits / samples).toFixed(1)} sessions waiting for a lock on average`,
      );
      await variant.stop();
    }
  }
} finally {
  await infra.stop();
}
process.exit(0);
