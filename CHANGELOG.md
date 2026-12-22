# Changelog

## 0.2.0 - unreleased

- Third variant `monolith-deferred`: the monolith keeps an order whose payment got no answer and charges it later. No broker.
- New scenario `lost-answers`: the provider takes the money but the answer never arrives. The plain monolith fails it.
- Retrying variants ask the provider whether a charge exists before they give up on an order.
- `--runs N` repeats scenarios and reports the median and range. `--net N` adds latency between processes.
- `harness/lock-waits.ts` measures how long orders queue for a stock row.
- `run` accepts several scenarios separated by commas.

## 0.1.0 - 2026-10-03

First release.

- Order system (place, cancel, get, list) built twice: a modular monolith and event-driven microservices on NATS JetStream, both NestJS 12 on PostgreSQL.
- One HTTP contract (`openapi.yaml`) and one black-box contract test suite that both variants pass.
- Lab runner without Docker (embedded PostgreSQL and a downloaded `nats-server`), plus docker-compose profiles for both variants.
- Scenarios: happy path at 1/16/64 customers, a hot item with 100 units, slow payment provider, payment outage, `kill -9` mid-order, duplicate requests and duplicate message delivery.
- Consistency checks from the databases and the payment provider's ledger after every scenario.
- Cost-of-change numbers and the "add a discount code" exercise as patches for both variants.
