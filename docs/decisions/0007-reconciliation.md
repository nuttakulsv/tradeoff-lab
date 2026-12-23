# 7. Refund charges that arrive after we gave up

Status: accepted. Closes the gap described in [decision 5](0005-deferred-payment-variant.md).

## Context

Before a retrying variant gives up, it asks the provider whether the charge exists. "No" is only true at that moment. The request may still be on its way, and then the money is taken for an order that has been rejected.

## Decision

- Giving up is written down: a `failed` row in `payments.payments`, in the same transaction as the rejection. The microservices variant already did this.
- A job looks those rows up at the provider again, for 24 hours. A charge that has turned up is refunded and the row becomes `refunded`. The code is in [src/shared/reconcile.ts](../../src/shared/reconcile.ts) and both retrying variants use it.
- The order stays rejected. The customer has been told no, and the stock may be sold.
- Add the scenario `late-charges`: the provider hangs up at once and takes the money 12 s later, while the variants give up after 3 s.
- The plain monolith does not get the job. It stays the example of what happens without one.

## Alternatives

- **Wait longer before giving up.** Makes the gap smaller, never closes it, and holds stock longer.
- **Cancel the idempotency key at the provider.** The cleanest fix, but not every provider can do it.
- **Compare with the provider's daily report.** Also finds charges that we have no row for. A real shop should do this too. The lab's provider has no report.

## Consequences

- For a while the customer has paid for nothing. How long depends on how often the job runs (`RECONCILE_INTERVAL_MS`, one minute by default).
- A charge that turns up after more than 24 hours is still missed.
- One round looks at 200 payments, the least recently checked first, so after a long outage it takes several rounds to see them all.
- Two copies of the process may both send the refund. That is safe only because the provider keeps one refund per charge.
