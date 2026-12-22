# 6. Repeat runs, and put a network between the processes

Status: accepted

## Context

v0.1 ran each scenario once, with every process on localhost. Its own limitations section said that crash timing varies between runs and that localhost flatters microservices.

## Decision

- `--runs N` repeats every scenario and reports the median with the lowest and highest run. Rounds go through all variants before repeating, so a machine that gets slower over time affects all of them.
- `--net N` puts a TCP proxy between app and database, app and broker, and gateway and service. It holds every packet for N ms each way.
- There is no delay in front of the customer or the payment provider. Those are equally far away in every variant.

## Why a proxy and not `tc netem`

`tc` needs root and Linux. The proxy is about 30 lines, runs wherever Node runs, and was checked with `SELECT 1`: at 1 ms each way a round trip took 2.5 to 2.8 ms, against 0.1 to 0.2 ms without it. The part above 2 ms is timer resolution and the proxy itself.

## Consequences

- A full run with `--runs 3` takes about 45 minutes instead of 9.
- Three runs show how much a number moves. They are not enough for a confidence interval, so the report does not print one.
- The proxy does not model packet loss, jitter or limited bandwidth.
