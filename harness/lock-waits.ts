// What do database sessions wait for when a network sits between the app and PostgreSQL?
// npx tsx harness/lock-waits.ts   (about a minute)
import { runLoad } from './load.js';
import { configureProvider, startInfra, startVariant } from './session.js';

const infra = await startInfra(false);

try {
  for (const net of [0, 1]) {
    for (const [name, shared] of [
      ['shared stock rows', true],
      ['a stock row per order', false],
    ] as const) {
      await configureProvider({ latencyMs: 50 }, true);
      const variant = await startVariant(infra, 'monolith', {}, net);
      // 64 customers waiting at least 50 ms per charge can start fewer than 10,000 orders in 7 s.
      const firstSku = 10_000;
      await infra.pg.query(
        'monolith',
        `INSERT INTO inventory.products
         SELECT (jsonb_populate_record(p, jsonb_build_object('sku', 'P' || g))).*
         FROM inventory.products p, generate_series($1::int, $1 + 9999) g WHERE p.sku = 'LATTE'`,
        [firstSku],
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
      let next = 0;
      const load = await runLoad({
        baseUrl: variant.spec.baseUrl,
        concurrency: 64,
        durationMs: 7000,
        items: () => [
          { sku: `P${firstSku + (shared ? Math.floor(Math.random() * 3) : next++)}`, qty: 1 },
        ],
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
