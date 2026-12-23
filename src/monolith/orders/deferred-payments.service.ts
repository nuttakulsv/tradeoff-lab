import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Pool } from '../../shared/db.js';
import { findOrder } from '../../shared/orders-store.js';
import { decidePayment } from '../../shared/payment-policy.js';
import { DB } from '../database.js';
import { PaymentsService } from '../payments/payments.service.js';
import { OrdersService } from './orders.service.js';

const EVERY_MS = Number(process.env.DEFERRED_POLL_MS ?? 100);
const WINDOW_MS = Number(process.env.PAYMENT_RETRY_WINDOW_MS ?? 60_000);

interface Deferred {
  order_id: string;
  amount: number;
  attempts: number;
  deferred_at: Date;
}

/**
 * The monolith's answer to a payment outage: orders whose payment got no answer wait in
 * payments.deferred and are charged again here, with the same backoff the payment service in the
 * microservices variant uses. Charges are keyed by order id, so trying twice is safe.
 */
@Injectable()
export class DeferredPaymentsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DeferredPaymentsService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @Inject(DB) private readonly db: Pool,
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  onApplicationBootstrap() {
    if (this.payments.canDefer) this.timer = setInterval(() => void this.run(), EVERY_MS);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async run() {
    if (this.running) return;
    this.running = true;
    try {
      const { rows } = await this.db.query<Deferred>(
        `SELECT order_id, amount, attempts, deferred_at FROM payments.deferred
         WHERE next_attempt_at <= clock_timestamp() ORDER BY next_attempt_at LIMIT 50`,
      );
      await Promise.all(rows.map((row) => this.retry(row).catch((err) => this.logger.error(err))));
    } catch (err) {
      this.logger.error(err);
    } finally {
      this.running = false;
    }
  }

  private async retry({ order_id: id, amount, attempts, deferred_at }: Deferred) {
    const order = await findOrder(this.db, id);
    if (order?.status !== 'PENDING') {
      await this.payments.removeDeferred(this.db, id);
      return;
    }
    const now = Date.now(); // read once, so giving up always goes through chargeOrFind
    const since = deferred_at.getTime();
    const result = await this.payments.chargeOnce(id, amount, now - since >= WINDOW_MS);
    const decision = decidePayment(result, attempts + 1, since, now, WINDOW_MS);
    if ('retryInMs' in decision) {
      await this.db.query(
        `UPDATE payments.deferred SET attempts = attempts + 1,
         next_attempt_at = clock_timestamp() + $2 * interval '1 millisecond' WHERE order_id = $1`,
        [id, decision.retryInMs],
      );
      return;
    }
    if (decision.emit === 'payments.succeeded')
      await this.orders.confirm(id, amount, decision.chargeId, true);
    else await this.orders.reject(id, decision.reason, true);
  }
}
