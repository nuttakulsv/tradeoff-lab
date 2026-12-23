# 5. Test the middle path instead of recommending it

Status: accepted

## Context

The v0.1 README told readers to start with a modular monolith and "add an outbox for the one flow where an outage must not lose orders". Nothing in the lab measured that advice.

While adding it, we found a failure that v0.1 did not cover. A payment call that gets no answer has two possible meanings: no money was taken, or money was taken and the answer got lost. The synchronous monolith treats both as "payment failed" and rejects the order.

## Decision

- Add a third variant, `monolith-deferred`. It is the same code as `monolith` with `PAYMENT_MODE=deferred`. When a charge gets no answer, the order waits in `payments.deferred` and the API answers `202 PENDING`. A job in the same process charges it again with the backoff the microservices variant uses.
- Add the scenario `lost-answers`: the provider takes the money and hangs up.
- Before any retrying variant gives up, it asks the provider whether the charge exists. If the provider cannot be asked, the order stays pending.
- Leave the plain monolith as it is. An API that must say yes or no at once has no correct answer here, and showing that is the reason for the scenario.

## Consequences

- The API of the third variant has two success answers: 201 most of the time, 202 when payment is late. Clients must handle both.
- The table is a queue in the same database, so there is no broker to run. It also means the variant is down whenever the one process is down; the crash scenario shows that.
- One gap remains. If a charge request is delayed and arrives after the provider has said that no charge exists, the money is taken for an order we have already rejected. This applies to every variant that gives up. Closing it needs reconciliation with the provider's records, or a provider that can cancel an idempotency key. This version of the lab does neither; [decision 7](0007-reconciliation.md) adds the first.
- The consistency column can now say "broken". Before v0.2 it was "ok" everywhere, which said more about the scenarios than about the variants.
