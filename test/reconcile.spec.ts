import { expect, it, vi } from 'vitest';
import type { Queryable } from '../src/shared/db.js';
import { refundLateCharges } from '../src/shared/reconcile.js';

const charge = (key: string, status: 'captured' | 'declined') => ({
  id: `ch_${key}`,
  key,
  amount: 100,
  status,
});

function setup(ids: string[]) {
  const query = vi
    .fn()
    .mockResolvedValue({ rows: ids.map((order_id) => ({ order_id, amount: 100 })) });
  return { query, db: { query } as unknown as Queryable };
}

it('refunds only charges that arrived after we gave up', async () => {
  const { db, query } = setup(['none', 'declined', 'late']);
  const refund = vi.fn().mockResolvedValue(true);
  const findCharge = vi.fn(async (id: string) =>
    id === 'none' ? null : charge(id, id === 'late' ? 'captured' : 'declined'),
  );

  expect(await refundLateCharges(db, { findCharge, refund })).toBe(1);

  expect(refund.mock.calls).toEqual([['ch_late']]);
  expect(query.mock.calls.slice(1).map(([, params]) => params)).toEqual([
    ['late', 'ch_late', 100, 'refunded'],
  ]);
});

it('tries again next time when the refund gets no answer', async () => {
  const { db, query } = setup(['late']);
  const findCharge = vi.fn().mockResolvedValue(charge('late', 'captured'));

  expect(await refundLateCharges(db, { findCharge, refund: async () => false })).toBe(0);
  expect(query).toHaveBeenCalledTimes(1); // still 'failed'
});

it('stops the round when the provider is down', async () => {
  const { db } = setup(['a', 'b', 'c']);
  const findCharge = vi.fn().mockResolvedValue(undefined);

  await refundLateCharges(db, { findCharge, refund: vi.fn() });
  expect(findCharge).toHaveBeenCalledTimes(1);
});
