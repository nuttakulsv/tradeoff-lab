import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { requireEnv, type Pool, type Queryable } from '../../shared/db.js';
import { PaymentClient, type ChargeResult } from '../../shared/payment-client.js';
import { PAYMENTS_DDL, findPayment, recordPayment } from '../../shared/payments-store.js';
import { startReconciling } from '../../shared/reconcile.js';
import { DB } from '../database.js';

const DEFERRED_DDL = `
  CREATE TABLE IF NOT EXISTS payments.deferred (
    order_id uuid PRIMARY KEY,
    amount integer NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    deferred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp()
  );
  CREATE INDEX IF NOT EXISTS deferred_due_idx ON payments.deferred (next_attempt_at);
`;

const ATTEMPTS = Number(process.env.PAYMENT_ATTEMPTS ?? 3);

@Injectable()
export class PaymentsService
  implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown
{
  /** PAYMENT_MODE=deferred: keep an order whose payment got no answer, and charge it later. */
  readonly canDefer = process.env.PAYMENT_MODE === 'deferred';
  private readonly client = new PaymentClient(requireEnv('PAYMENT_URL'));
  private stopReconciling?: () => void;

  constructor(@Inject(DB) private readonly db: Pool) {}

  async onModuleInit() {
    await this.db.query(PAYMENTS_DDL);
    if (this.canDefer) await this.db.query(DEFERRED_DDL);
  }

  onApplicationBootstrap() {
    if (this.canDefer) this.stopReconciling = startReconciling(this.db, this.client);
  }

  onApplicationShutdown() {
    this.stopReconciling?.();
  }

  /** The customer is waiting on this call, so retries are short: a few hundred ms in total. */
  async charge(orderId: string, amount: number): Promise<ChargeResult> {
    let result: ChargeResult = { ok: false, kind: 'unavailable' };
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      result = await this.client.charge(orderId, amount);
      if (result.ok || result.kind === 'declined') return result;
      if (attempt < ATTEMPTS) await sleep(100 * attempt);
    }
    return result;
  }

  chargeOnce(orderId: string, amount: number, lastTry: boolean): Promise<ChargeResult> {
    return lastTry
      ? this.client.chargeOrFind(orderId, amount)
      : this.client.charge(orderId, amount);
  }

  async defer(orderId: string, amount: number) {
    await this.db.query(
      'INSERT INTO payments.deferred (order_id, amount) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [orderId, amount],
    );
  }

  async removeDeferred(db: Queryable, orderId: string) {
    await db.query('DELETE FROM payments.deferred WHERE order_id = $1', [orderId]);
  }

  findCharge(orderId: string) {
    return this.client.findCharge(orderId);
  }

  record(tx: Queryable, orderId: string, amount: number, chargeId: string) {
    return recordPayment(tx, orderId, amount, 'captured', chargeId);
  }

  /** Remember that we gave up, so that a charge that arrives later is refunded. */
  recordFailed(tx: Queryable, orderId: string, amount: number) {
    return recordPayment(tx, orderId, amount, 'failed');
  }

  async refund(orderId: string): Promise<boolean> {
    const payment = await findPayment(this.db, orderId);
    if (!payment?.charge_id) return false;
    if (payment.status === 'refunded') return true;
    if (!(await this.client.refund(payment.charge_id))) return false;
    await recordPayment(this.db, orderId, payment.amount, 'refunded');
    return true;
  }
}
