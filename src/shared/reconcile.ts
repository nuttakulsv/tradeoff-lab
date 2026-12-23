import type { Queryable } from './db.js';
import type { PaymentClient } from './payment-client.js';
import { recordPayment } from './payments-store.js';

const EVERY_MS = Number(process.env.RECONCILE_INTERVAL_MS ?? 60_000);
const WINDOW_MS = Number(process.env.RECONCILE_WINDOW_MS ?? 24 * 3_600_000);
const BATCH = 200;

/**
 * "No such charge" is only true at the moment you ask: the request may still be on its way. So
 * payments we gave up on are looked up again for a day, and money that did arrive is sent back.
 * Refunding twice is safe, because the provider keeps one refund per charge.
 */
export async function refundLateCharges(
  db: Queryable,
  client: Pick<PaymentClient, 'findCharge' | 'refund'>,
  windowMs = WINDOW_MS,
): Promise<number> {
  const { rows } = await db.query<{ order_id: string; amount: number }>(
    `UPDATE payments.payments SET checked_at = clock_timestamp() WHERE order_id IN (
       SELECT order_id FROM payments.payments
       WHERE status = 'failed' AND updated_at > clock_timestamp() - $1 * interval '1 millisecond'
       ORDER BY checked_at NULLS FIRST LIMIT ${BATCH})
     RETURNING order_id, amount`,
    [windowMs],
  );
  let refunded = 0;
  for (const { order_id: id, amount } of rows) {
    const charge = await client.findCharge(id);
    if (charge === undefined) break; // the provider is down, the next round continues
    if (charge?.status !== 'captured' || !(await client.refund(charge.id))) continue;
    await recordPayment(db, id, amount, 'refunded', charge.id);
    refunded++;
  }
  return refunded;
}

/** Runs refundLateCharges now and then, one round at a time. Returns a function that stops it. */
export function startReconciling(db: Queryable, client: PaymentClient): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const refunded = await refundLateCharges(db, client);
      if (refunded) console.log(`refunded ${refunded} late charges`);
    } catch (err) {
      console.error('reconciling payments failed', err);
    } finally {
      running = false;
    }
  }, EVERY_MS);
  return () => clearInterval(timer);
}
