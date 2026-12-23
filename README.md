# tradeoff-lab

English | [ภาษาไทย](README.th.md)

The same order system built three ways: a modular monolith, the same monolith with deferred payment, and event-driven microservices. All three are load-tested and broken on purpose. Use it to argue about architecture with numbers instead of opinions.

[![CI](https://github.com/nuttakulsv/tradeoff-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/nuttakulsv/tradeoff-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![NestJS 12](https://img.shields.io/badge/NestJS-12-e0234e)
![NATS JetStream](https://img.shields.io/badge/NATS-JetStream-27aae1)

![Happy path: confirmed orders per second and time to a final answer for the three variants](docs/charts/baseline.svg)

|                                                            | Modular monolith | Monolith + deferred payment | Microservices + events |
| ---------------------------------------------------------- | ---------------: | --------------------------: | ---------------------: |
| Confirmed orders/s, 64 customers                           |        **1,077** |                         849 |                    310 |
| Time to a final answer, p95                                |        **80 ms** |                      145 ms |                 309 ms |
| Payment provider down 10 s: orders rejected                |              336 |                       **0** |                  **0** |
| Payment provider down 10 s: longest wait                   |        **0.5 s** |                      13.1 s |                 12.3 s |
| Payment answers lost for 10 s: customers charged, no order |          **336** |                           0 |                      0 |
| `kill -9` mid-order: failed requests                       |            1,781 |                       1,776 |                  **0** |
| Memory at idle                                             |           105 MB |                       95 MB |  381 MB + 19 MB broker |
| Deployable units / containers / env vars                   |        1 / 3 / 3 |                   1 / 3 / 4 |             5 / 8 / 16 |

One Apple M2 laptop (8 cores, 8 GB), everything local, three runs per scenario. Each cell comes from the run with the median throughput. The runs differ a lot: at 64 customers the two monoliths overlap (736 to 1,178 and 833 to 1,119 orders/s), so do not read a winner into that row. Ranges are in [results/summary.md](results/summary.md).

Three results that are easy to miss:

1. **"No answer" does not mean "no charge".** When the provider takes the money and the connection drops, the plain monolith tells the customer the payment failed. It happened in all three runs, to 154 to 336 customers.
2. **One table fixes most of it.** Keeping unanswered payments in a table and charging again later gave the monolith the same result as the microservices in both payment scenarios, with 75 more lines and no broker. It does not help when the process itself dies.
3. **One millisecond of network erased the monolith's lead.** With 1 ms each way between processes, 64 customers got 86 orders/s from the monolith and 79 from the microservices. [Row locks are the reason](#with-a-network-in-between).

## Quick start

```bash
git clone https://github.com/nuttakulsv/tradeoff-lab.git
cd tradeoff-lab && npm install
npm run lab -- contract all
```

```console
monolith: up in 520 ms, running contract tests
 Test Files  1 passed (1)
      Tests  11 passed (11)
monolith-deferred: up in 415 ms, running contract tests
 Test Files  1 passed (1)
      Tests  11 passed (11)
microservices: up in 554 ms, running contract tests
 Test Files  1 passed (1)
      Tests  11 passed (11)
```

No Docker needed. The lab starts a real PostgreSQL 18 from the [`embedded-postgres`](https://github.com/leinelissen/embedded-postgres) package and downloads a pinned `nats-server` binary into `.lab/`. Node 22.12 or newer.

| Command                        | What it does                                                                                                      |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `npm run lab -- contract all`  | Run the black-box contract tests against every variant                                                            |
| `npm run lab -- run all crash` | Run one scenario on every variant (`--quick` for a 20% run, `--runs 3` to repeat, `--net 1` to add 1 ms each way) |
| `npm run bench`                | Every scenario on every variant three times, then rebuild the report and charts (about 40 minutes)                |
| `npm run lab -- up monolith`   | Start a variant and leave it running on port 4000 (microservices: 4100)                                           |

With Docker instead:

```bash
docker compose --profile monolith up --build --wait        # http://localhost:4000
docker compose --profile microservices up --build --wait   # http://localhost:4100
```

## What is compared

A small shop: place an order (reserve stock, charge a payment provider, confirm), cancel it (refund, put stock back), read orders, and send a confirmation. All variants implement the same [OpenAPI spec](openapi.yaml) and pass the same [contract tests](contract/orders.contract.ts).

**Modular monolith.** One NestJS process. Modules for orders, inventory, payments and notifications, each with its own schema in one PostgreSQL database. Placing an order reserves stock in the same transaction, calls the provider, and answers `201 CONFIRMED` or `201 REJECTED`. A recovery job finishes orders that were interrupted by a crash.

**Monolith + deferred payment.** The same process and code, started with `PAYMENT_MODE=deferred`. When a charge gets no answer, the order goes into a table, the API answers `202 PENDING`, and a job in the same process charges again with backoff ([why](docs/decisions/0005-deferred-payment-variant.md)).

**Microservices, event-driven.** Five processes (gateway, orders, inventory, payments, notifications), four databases, NATS JetStream in between. The order service answers `202 PENDING` straight away and a saga drives the order to its final state, with an outbox in every service, idempotent consumers, and compensation when payment fails.

[docs/architecture.md](docs/architecture.md) has sequence diagrams. The code that all share (request schemas, SQL, the payment client) lives in `src/shared/`, so differences come from structure, not from one side having better queries ([why](docs/decisions/0004-shared-code.md)).

## Method

- A closed-loop load generator ([harness/load.ts](harness/load.ts)): each virtual customer places an order, polls every 50 ms until it is CONFIRMED or REJECTED, then places the next one. "Time to a final answer" is what the customer waits. For orders answered with 202 this includes polling, so the [full results](results/summary.md) also show server-side time without it.
- After every scenario, [harness/check.ts](harness/check.ts) reads the databases and the payment provider's ledger and counts stuck orders, duplicate orders, leaked or oversold stock, money taken without an order, orders confirmed without money, and missing notifications. The plain monolith fails this check in the lost-answers and late-charges scenarios. Every other run in this README came back clean.
- The fake payment provider answers in 50 ms by default and can be made slow, failing or down at runtime.
- Each scenario starts from empty databases and a fresh broker. Runs are repeated in rounds across all variants, so a machine that gets slower affects all of them.
- `--net 1` puts a TCP proxy that holds every packet for 1 ms between app and database, app and broker, and gateway and service ([details](docs/decisions/0006-repeats-and-latency.md)).

| Scenario                | What happens                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| baseline-c1 / c16 / c64 | Happy path with 1, 16 and 64 customers for 20 s                                                          |
| hot-item                | 32 customers race for 100 mooncake boxes                                                                 |
| slow-payment            | The provider takes 2 s per charge                                                                        |
| payment-outage          | The provider is down from 5 s to 15 s                                                                    |
| lost-answers            | From 5 s to 15 s the provider takes the money, then hangs up without answering                           |
| late-charges            | From 5 s to 15 s the provider hangs up at once and takes the money 12 s later. Retries give up after 3 s |
| crash                   | `kill -9` on the inventory code at 8 s, restart at 13 s. In the monolith that is the whole process       |
| duplicates              | Every HTTP request sent twice at once; in the microservices variant every event is also published twice  |

## Results

On the happy path the monolith does 2 to 3.5 times the orders per second and answers in under half the time. Each order in the event-driven version crosses four hops (database transaction, outbox poll, broker) before it is confirmed. Its POST returns faster (8 to 57 ms at p95), but that only means the customer starts waiting sooner.

When the bottleneck is someone else's API, the architecture stops mattering for throughput. With a 2 s payment provider all variants did about 15 orders per second with 32 customers, and customers waited 2.1 to 2.6 s.

All variants sold exactly 100 mooncake boxes in the hot-item race, and none charged anyone twice in the duplicates scenario.

### With a network in between

| 1 ms each way, orders/s | Monolith | Monolith + deferred payment | Microservices |
| ----------------------- | -------: | --------------------------: | ------------: |
| 16 customers, no delay  |      288 |                         281 |           124 |
| 16 customers, 1 ms      |       98 |                          92 |            53 |
| 64 customers, no delay  |    1,077 |                         849 |           310 |
| 64 customers, 1 ms      |       86 |                          89 |            79 |

The microservices have more hops, but the monolith lost more throughput. Going from 16 to 64 customers no longer helped it at all, which points at a queue.

The queue is the stock row. The transaction locks it, then makes more round trips to the database before it commits, and everyone who wants the same product waits. The load uses only a few products. [harness/lock-waits.ts](harness/lock-waits.ts) tests this: one item per order, 1 ms each way and 64 customers. With three products to choose from, the monolith did about 215 orders/s and on average 10 of its 20 database connections were waiting for a lock. When every order got a stock row of its own, it did about 415 orders/s and nobody waited. Without the delay both did about 1,100. The orders in the table above have one to three items, so they hold more locks and do worse.

So measure with a realistic distance to the database before you trust a local benchmark, and keep the lock on a popular row to as few round trips as possible.

### When things break

![Payment provider down for 10 seconds](docs/charts/outage.svg)

With the payment provider down, the plain monolith did what you would expect from a synchronous call. It tried three times over about 0.45 s, then rejected the order with `PAYMENT_UNAVAILABLE`: 336 rejected orders, each customer told within about half a second. The other two kept every order as PENDING and retried with backoff. Nobody was rejected, 16 customers waited up to 12 to 13 s, and every order was confirmed. They took 2 to 3 s to catch up after the provider came back, because of the backoff.

The lost-answers scenario looks the same to the monolith, and that is the problem. It gave the same 336 rejections, but this time the provider had taken the money. Trying again with the same idempotency key is what makes the other two variants safe: the provider returns the first charge instead of making a second one. A synchronous API that has to say yes or no right away has no correct answer here. It needs a third one, "we don't know yet".

Late-charges is the case that retrying alone cannot fix. The two retrying variants ask the provider before they reject an order, but the request can still be on its way, and then the money is taken after the "no". Both rejected 32 orders in every run. A job looks up the payments that were given up on and refunds the ones that turned out to be charged ([decision 7](docs/decisions/0007-reconciliation.md)), so nobody was left without their money. With the job turned off, in a single run, all 32 were charged for nothing. The plain monolith has no such job and left 320 to 336 customers in that state per run.

![kill -9 on the inventory code](docs/charts/crash.svg)

Killing either monolith takes everything down: about 1,700 requests failed while it was gone. Orders caught in the middle of a payment were finished by the recovery job 5 to 9 s after the restart. Killing only the inventory service failed no requests at all, but confirmations stopped for everyone, because every order needs stock. 16 customers waited up to 10.1 s. JetStream's `ack_wait` causes the delay after the restart: messages the dead process had taken are handed out again only after 10 s (the NATS default is 30 s). How long that takes depends on when the kill lands, and the longest wait ranged from 5.6 to 10.1 s over three runs.

### Cost of running and changing it

|                                               | Monolith | Microservices |
| --------------------------------------------- | -------: | ------------: |
| Own TypeScript (non-blank, non-comment lines) |      480 |           695 |
| Shared by both                                |      452 |           452 |
| Deployable units                              |        1 |             5 |
| Containers in docker-compose                  |        3 |             8 |
| App environment variables                     |        3 |            16 |
| Databases / brokers                           |    1 / 0 |         4 / 1 |
| Cold start of all processes                   |   514 ms |        907 ms |
| Add a discount code: files / lines changed    |   3 / 51 |        4 / 69 |

Deferred payment adds 75 lines to the monolith's 480. The refund job for late charges is in the shared code. The discount code change ([exercises/discount-code](exercises/discount-code)) stayed inside one context in both code bases, so the gap is small. CI applies both patches and runs the contract tests on them, so they keep working. A change that crosses contexts is the next exercise to add.

Rough monthly cloud cost for a small production setup with redundancy, using [DigitalOcean list prices](https://www.digitalocean.com/pricing/droplets) (checked 3 October 2026) at 1 USD = 33.5 THB (market rate on 2 October 2026):

|                                                                                                 |                Monolith |                      Microservices |
| ----------------------------------------------------------------------------------------------- | ----------------------: | ---------------------------------: |
| App servers                                                                                     |    2 × 2 vCPU/4 GB: $48 | 5 services × 2 × 1 vCPU/2 GB: $120 |
| Broker                                                                                          |                    none |          3 × 1 vCPU/2 GB NATS: $36 |
| [Managed PostgreSQL](https://www.digitalocean.com/pricing/managed-databases), primary + standby |    2 vCPU/4 GB: $121.80 | same cluster, 4 databases: $121.80 |
| Total                                                                                           | **$169.80 ≈ 5,690 THB** |            **$277.80 ≈ 9,310 THB** |

These are estimates from assumptions, not measurements: instance sizes are a guess at a small HA setup, load balancers and bandwidth are left out because both need the same, and giving each service its own database cluster would put the microservices total near $400 (13,390 THB). For most teams the bigger cost is people: on-call for eight containers and a broker, tracing across services, and the saga code itself.

## Which one should you pick?

| If this is true                                                      | It leans towards                                  |
| -------------------------------------------------------------------- | ------------------------------------------------- |
| One team, fewer than about 10 engineers                              | Modular monolith                                  |
| Most changes touch one area of the product                           | Either; the monolith is cheaper                   |
| Several teams that need to deploy independently                      | Microservices                                     |
| Losing an order during an outage costs more than a slow confirmation | Monolith with deferred payment, or event-driven   |
| Customers need an immediate yes or no (checkout, ticketing)          | Monolith, but reconcile charges without an answer |
| One part needs to scale or fail separately from the rest             | Microservices for that part                       |
| No tracing, no on-call, no one who has run a broker in production    | Modular monolith                                  |

What the numbers support: start with the modular monolith, keep the module boundaries strict (no reaching into another module's tables), and defer the calls to other companies' APIs whose answer you cannot afford to lose. Split out a service when a team or a scaling need asks for it, not before.

## Limitations

- Everything ran on one laptop: databases, broker, eight Node processes and the load generator shared the CPU. The main results have no network delay. The `--net` runs add a fixed 1 ms each way, without packet loss, jitter or bandwidth limits.
- Three runs per scenario show how much a number moves. They are too few for a confidence interval.
- The load orders only a few products, so stock rows are busier than in a shop with a large catalogue.
- The monolith runs as one Node process. Running several replicas behind a load balancer would raise its throughput; the same is true for each microservice.
- Late charges are refunded only if they turn up within 24 hours, and only for payments the system has a record of. A real shop should also compare its books with the provider's report.
- The outbox relay polls every 10 ms. LISTEN/NOTIFY would cut latency per hop.
- The variants share code, which makes the change exercise kinder to microservices than a polyrepo setup would be.
- The cost table is an estimate, as described above.

Decisions behind the lab are in [docs/decisions](docs/decisions). Two articles in Thai go deeper: [No answer does not mean no charge](docs/articles/no-answer-is-not-no-charge.th.md) and [One millisecond took nine tenths of the throughput](docs/articles/one-millisecond.th.md).

## Contributing

New variants are the most useful contribution: synchronous microservices over HTTP, Kafka, serverless. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to add one and how to add scenarios and exercises. Please post the machine with any numbers you share.

## License

[MIT](LICENSE)
