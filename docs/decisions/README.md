# Decisions

| #                                     | Decision                                                       |
| ------------------------------------- | -------------------------------------------------------------- |
| [1](0001-nats-jetstream.md)           | NATS JetStream as the broker                                   |
| [2](0002-own-load-generator.md)       | A small closed-loop load generator instead of autocannon or k6 |
| [3](0003-scope.md)                    | What is in scope for v0.1                                      |
| [4](0004-shared-code.md)              | Share the contract and SQL between the variants                |
| [5](0005-deferred-payment-variant.md) | Test the middle path instead of recommending it                |
| [6](0006-repeats-and-latency.md)      | Repeat runs, and put a network between the processes           |
| [7](0007-reconciliation.md)           | Refund charges that arrive after we gave up                    |
