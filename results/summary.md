# Results

Machine: Apple M2, 8 cores, 8 GB RAM, darwin 24.3.0, Node v24.22.1.
Each run used one machine for PostgreSQL, NATS, the fake payment provider, and the load generator.

Runs per scenario: 3. With more than one run, every row shows the run with the median throughput. Brackets give the lowest and highest value over all runs.

## Scenarios

| Scenario | Variant | Orders done | Confirmed/s | Rejected | Errors | Answer p50 / p95 / p99 (ms) | POST p95 (ms) | Server p95 (ms) | Consistency |
|---|---|---:|---:|---:|---:|---|---:|---:|---|
| baseline-c1 | monolith | 355 | 17.7 (16.7–18.5) | 0 | 0 | 55 / 62.8 (54.8–63.1) / 90.6 | 62.5 | 57 | ok |
| baseline-c1 | monolith-deferred | 363 | 18.1 (17.7–18.1) | 0 | 0 | 54.7 / 57 (56.4–60.3) / 65.3 | 56.9 | 54.2 | ok |
| baseline-c1 | microservices | 174 | 8.7 (7.4–9.2) | 0 | 0 | 107.8 / 167.7 (127.3–227.9) / 180.3 | 7.8 | 107.7 | ok |
| baseline-c16 | monolith | 5,770 | 287.9 (241.2–291.7) | 0 | 0 | 53.6 / 61.2 (58.6–114.4) / 79.4 | 61.1 | 56.7 | ok |
| baseline-c16 | monolith-deferred | 5,626 | 280.7 (265.9–287.4) | 0 | 0 | 54.4 / 67.8 (61.5–82.9) / 107.6 | 67.7 | 60.9 | ok |
| baseline-c16 | microservices | 2,503 | 124.4 (72.9–134.4) | 0 | 0 | 112.6 / 187.5 (164.8–514.4) / 270 | 24.1 | 130.5 | ok |
| baseline-c64 | monolith | 21,605 | 1,076.6 (735.7–1,177.8) | 0 | 0 | 54.8 / 79.7 (62.6–193) / 116.3 | 79.7 | 70.9 | ok |
| baseline-c64 | monolith-deferred | 17,029 | 849.2 (832.6–1,119.2) | 0 | 0 | 61.7 / 144.7 (73.6–156) / 254 | 144.7 | 113.6 | ok |
| baseline-c64 | microservices | 6,250 | 309.8 (208.8–372.5) | 0 | 0 | 191.6 / 309.2 (233.9–615) / 562.7 | 57.4 | 227.1 | ok |
| hot-item | monolith | 53,245 | 10 | 53,145 | 0 | 5.3 / 10.1 (10.1–44.5) / 14.4 | 10.1 | 2.8 | ok |
| hot-item | monolith-deferred | 44,217 | 10 (9.9–10) | 44,117 | 0 | 6.4 / 11.7 (11.7–26.4) / 17.4 | 11.7 | 3.7 | ok |
| hot-item | microservices | 4,131 | 9.9 | 4,031 | 0 | 64.4 / 137 (80.7–137) / 224.9 | 36 | 69.9 | ok |
| slow-payment | monolith | 320 | 15.7 (14.9–15.8) | 0 | 0 | 2018 / 2,137.6 (2,132.2–2,371.4) / 2155.2 | 2137.6 | 2037.2 | ok |
| slow-payment | monolith-deferred | 320 | 15.7 (15.7–15.8) | 0 | 0 | 2015 / 2,132.1 (2,132.1–2,252.1) / 2147.1 | 2132.1 | 2042 | ok |
| slow-payment | microservices | 320 | 14.6 (14.6–15) | 0 | 0 | 2136.8 / 2,640.1 (2,384.6–2,640.1) / 2645 | 298.8 | 2273.4 | ok |
| payment-outage | monolith | 5,960 | 187.2 (179.8–188.1) | 336 | 0 | 55.1 / 456.3 (456.3–463.1) / 474.6 | 456.3 | 454 | ok |
| payment-outage | monolith-deferred | 4,914 | 163.6 (159.1–164.2) | 0 | 0 | 54.5 / 60.8 (60.8–68.6) / 73.8 | 60.8 | 57 | ok |
| payment-outage | microservices | 2,400 | 79.7 (74.2–80.9) | 0 | 0 | 108 / 170.2 (164.3–191.4) / 387 | 13.5 | 122.6 | ok |
| lost-answers | monolith | 5,966 | 187.6 (178.2–187.6) | 336 | 0 | 54.9 / 458 (74–458.3) / 472.6 | 458 | 455.2 | **broken in 3 of 3 runs**: 336 charged, no order |
| lost-answers | monolith-deferred | 5,188 | 172.7 (157.1–175.9) | 0 | 0 | 55 / 70.1 (64.3–105) / 116.1 | 69.9 | 61.3 | ok |
| lost-answers | microservices | 1,861 | 61.8 (59.6–85.2) | 0 | 0 | 126.5 / 289.3 (144.9–300) / 583.2 | 27.4 | 203.6 | ok |
| late-charges | monolith | 6,136 | 193.7 (192.7–194) | 320 | 0 | 54.2 / 467.2 (460.1–467.2) / 488.4 | 467.1 | 460.8 | **broken in 3 of 3 runs**: 320 charged, no order |
| late-charges | monolith-deferred | 5,806 | 192.2 (190.4–192.4) | 32 | 0 | 54.1 / 62.8 (61.2–62.8) / 120.7 | 62.8 | 57.4 | ok |
| late-charges | microservices | 2,693 | 88.3 (87.1–92.1) | 32 | 0 | 108.3 / 175.4 (158.4–175.4) / 4155.1 | 15.4 | 113.4 | ok |
| crash | monolith | 6,565 | 218.5 (206.5–225.9) | 0 | 1,781 | 55 / 77.8 (61.7–77.8) / 107.7 | 77.7 | 66.5 | ok |
| crash | monolith-deferred | 6,635 | 220.9 (202.4–234.5) | 0 | 1,776 | 55.4 / 71.5 (61.3–97.5) / 107 | 71.4 | 63.1 | ok |
| crash | microservices | 2,557 | 84.8 (84.8–116.1) | 0 | 0 | 112.2 / 186.2 (150–197.2) / 495.6 | 19.5 | 133.5 | ok |
| duplicates | monolith | 3,694 | 244.6 (227.6–246.1) | 0 | 0 | 54.2 / 107.2 (106.9–115) / 114.3 | 60.2 | 56.4 | ok |
| duplicates | monolith-deferred | 3,625 | 240.3 (235.9–243.4) | 0 | 0 | 55.1 / 109.6 (107.2–112.4) / 126.7 | 65.7 | 59.2 | ok |
| duplicates | microservices | 1,773 | 117.4 (113.3–140.9) | 0 | 0 | 116.1 / 180.6 (138.3–252.1) / 369.9 | 22.5 | 133.3 | ok |

"Answer" is the time a customer waits from POST until the order shows CONFIRMED or REJECTED, including polling every 50 ms when the API answers 202. "Server" is `updated_at - created_at` of finished orders, without the polling.

## Failures

| Scenario | Variant | Rejected (reason) | Charged, no order | Errors seen by clients | Answers slower than 1 s | Longest wait (ms) | Recovery after restart (ms) |
|---|---|---|---:|---:|---:|---:|---|
| slow-payment | monolith | 0 | 0 | 0 | 320 | 2,156.6 (2,144.1–2,477.7) | n/a |
| slow-payment | monolith-deferred | 0 | 0 | 0 | 320 | 2,154.5 (2,154.5–2,265.7) | n/a |
| slow-payment | microservices | 0 | 0 | 0 | 320 | 2,645.2 (2,439.2–2,695.7) | n/a |
| payment-outage | monolith | 336 PAYMENT_UNAVAILABLE | 0 | 0 | 0 | 541.5 (512–541.5) | n/a |
| payment-outage | monolith-deferred | 0 | 0 | 0 | 16 | 13,073.9 (13,073.9–13,164.3) | n/a |
| payment-outage | microservices | 0 | 0 | 0 | 16 | 12,273.9 (12,273.9–12,409.2) | n/a |
| lost-answers | monolith | 336 PAYMENT_UNAVAILABLE | 336 (154–336) | 0 (0–8) | 0 | 531.2 (531.2–4,495.1) | n/a |
| lost-answers | monolith-deferred | 0 | 0 | 0 | 16 | 11,860.5 (11,649.1–11,860.5) | n/a |
| lost-answers | microservices | 0 | 0 | 0 | 16 | 12,584.8 (12,250.5–12,584.8) | n/a |
| late-charges | monolith | 320 PAYMENT_UNAVAILABLE | 320 (320–336) | 0 | 0 | 507.6 (507.6–519) | n/a |
| late-charges | monolith-deferred | 32 PAYMENT_UNAVAILABLE | 0 | 0 | 32 | 4,984.5 (4,984.5–5,107.6) | n/a |
| late-charges | microservices | 32 PAYMENT_UNAVAILABLE | 0 | 0 | 48 | 4,231.9 (4,173.4–4,231.9) | n/a |
| crash | monolith | 0 | 0 | 1,781 (1,667–1,781) | 0 | 268.4 (179.6–3,064.6) | 5,717 (5,697–9,277) |
| crash | monolith-deferred | 0 | 0 | 1,776 (1,680–1,776) | 0 | 210.1 (164.9–359.4) | 5,475 (5,475–6,182) |
| crash | microservices | 0 | 0 | 0 | 16 | 10,132.9 (5,639.1–10,132.9) | 686 (23–686) |

## With a network between the processes

A proxy holds every packet between app and database, app and broker, and gateway and service. The delay is each way, so a round trip costs at least twice that.

| Scenario | Variant | Delay | Confirmed/s, no delay | Confirmed/s, with delay | Answer p95, no delay (ms) | Answer p95, with delay (ms) |
|---|---|---:|---:|---:|---:|---:|
| baseline-c16 | monolith | 1 ms | 287.9 (241.2–291.7) | 98 (93.4–100.9) | 61.2 (58.6–114.4) | 362 (351.4–395.4) |
| baseline-c64 | monolith | 1 ms | 1,076.6 (735.7–1,177.8) | 85.6 (84.1–92.5) | 79.7 (62.6–193) | 1,369.8 (1,256.1–1,404) |
| baseline-c16 | monolith-deferred | 1 ms | 280.7 (265.9–287.4) | 92 (84–96.8) | 67.8 (61.5–82.9) | 414.6 (388.1–490.5) |
| baseline-c64 | monolith-deferred | 1 ms | 849.2 (832.6–1,119.2) | 88.7 (85.7–94.6) | 144.7 (73.6–156) | 1,267.1 (1,239.8–1,374.6) |
| baseline-c16 | microservices | 1 ms | 124.4 (72.9–134.4) | 52.9 (39.9–56.4) | 187.5 (164.8–514.4) | 419.5 (417.9–534.7) |
| baseline-c64 | microservices | 1 ms | 309.8 (208.8–372.5) | 78.6 (72.5–80.8) | 309.2 (233.9–615) | 1,457.8 (1,452.9–1,663.6) |

## Running cost on this machine

| Variant | Cold start (ms) | App memory idle / peak (MB) | Broker memory (MB) |
|---|---:|---|---:|
| monolith | 514 | 105 / 263 | 0 |
| monolith-deferred | 778 | 95 / 219 | 0 |
| microservices | 907 | 381 / 529 | 19 |

## Code and moving parts

| | Monolith | Microservices |
|---|---:|---:|
| Lines of TypeScript (own) | 480 | 695 |
| Extra for deferred payment | 75 | built in |
| Lines shared by both (contract, SQL) | 452 | 452 |
| Deployable units | 1 | 5 |
| Containers in docker-compose | 3 | 8 |
| App environment variables | 3 | 16 |
| Databases | 1 | 4 |
| Message brokers | 0 | 1 |
| "Add a discount code": files / lines changed | 3 / 51 | 4 / 69 |
