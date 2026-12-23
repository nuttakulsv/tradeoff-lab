import { EventEmitter2 } from '@nestjs/event-emitter';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../src/monolith/inventory/inventory.service.js';
import { DeferredPaymentsService } from '../src/monolith/orders/deferred-payments.service.js';
import { OrdersService } from '../src/monolith/orders/orders.service.js';
import { RecoveryService } from '../src/monolith/orders/recovery.service.js';
import { PaymentsService } from '../src/monolith/payments/payments.service.js';
import type { Pool } from '../src/shared/db.js';

const deferred = { order_id: 'o', amount: 8500, attempts: 2, deferred_at: new Date(0) };
const deleteDeferred = 'DELETE FROM payments.deferred WHERE order_id = $1';

function setup() {
  vi.stubEnv('PAYMENT_MODE', 'deferred');
  vi.stubEnv('PAYMENT_URL', 'http://provider.test');
  const client = { query: vi.fn(), release: vi.fn() };
  const pool = { query: vi.fn(), connect: vi.fn().mockResolvedValue(client) };
  const db = pool as unknown as Pool;
  const payments = new PaymentsService(db);
  const orders = new OrdersService(db, new InventoryService(db), payments, new EventEmitter2());
  return { client, pool, payments, orders, db };
}

afterEach(() => vi.unstubAllEnvs());

describe('deferred payments', () => {
  it('cleans up old retry rows without charging orders that have already finished', async () => {
    const { db, pool, orders, payments } = setup();
    pool.query
      .mockResolvedValueOnce({ rows: [deferred] })
      .mockResolvedValueOnce({ rows: [{ status: 'REJECTED' }] });
    const charge = vi
      .spyOn(payments, 'chargeOnce')
      .mockResolvedValue({ ok: true, chargeId: 'ch_1' });

    await new DeferredPaymentsService(db, orders, payments).run();

    expect(charge).not.toHaveBeenCalled();
    expect(pool.query).toHaveBeenCalledWith(deleteDeferred, ['o']);
  });

  it.each([
    { status: 'CONFIRMED', result: { ok: true, chargeId: 'ch_1' } },
    { status: 'REJECTED', result: { ok: false, kind: 'unavailable' } },
  ] as const)(
    'deletes the retry row in the transaction that sets $status',
    async ({ status, result }) => {
      const { db, pool, client, orders, payments } = setup();
      pool.query
        .mockResolvedValueOnce({ rows: [deferred] })
        .mockResolvedValueOnce({ rows: [{ status: 'PENDING' }] });
      client.query
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ rows: [{ status, amount: 8500 }] });
      vi.spyOn(payments, 'chargeOnce').mockResolvedValue(result);

      await new DeferredPaymentsService(db, orders, payments).run();

      const calls = client.query.mock.calls;
      expect(calls[0]).toEqual(['BEGIN']);
      expect(calls[1][1]).toEqual([
        'o',
        ['PENDING'],
        status,
        status === 'REJECTED' ? 'PAYMENT_UNAVAILABLE' : null,
        null,
        null,
      ]);
      expect(calls).toContainEqual([deleteDeferred, ['o']]);
      expect(calls.at(-1)).toEqual(['COMMIT']);
      // Giving up is remembered, so that a charge that arrives later can be refunded.
      const failed = calls.filter(([, params]) => params?.[3] === 'failed');
      expect(failed.map(([, params]) => params)).toEqual(
        status === 'REJECTED' ? [['o', null, 8500, 'failed']] : [],
      );
      expect(pool.query).not.toHaveBeenCalledWith(deleteDeferred, ['o']);
    },
  );
});

it('rejects a recovered payment with a known decline', async () => {
  const { db, pool, client, orders, payments } = setup();
  pool.query.mockResolvedValue({ rows: [{ id: 'o', status: 'PENDING', amount: 8500 }] });
  client.query.mockResolvedValueOnce({}).mockResolvedValueOnce({ rows: [{ status: 'REJECTED' }] });
  vi.spyOn(payments, 'findCharge').mockResolvedValue({
    id: 'ch_1',
    key: 'o',
    amount: 8500,
    status: 'declined',
  });
  const reject = vi.spyOn(orders, 'reject');

  await new RecoveryService(db, orders, payments).run();

  expect(reject).toHaveBeenCalledWith('o', 'PAYMENT_DECLINED', true);
});
