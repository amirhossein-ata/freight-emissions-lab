# ADR 0025: The outbox relay wakes on a Postgres notification with a slower safety poll, and one relay at a time holds an advisory lock

- **Status:** accepted
- **Date:** 2026-12-20

## Context

The outbox relay (#34) must find new outbox rows, send them to Kafka, and mark them published, without losing an event and without sending one shipment's events out of order. Decided in the #34 design drill.

## Options considered

- **Polling only, about every 500 milliseconds.** Simple and works through any connection pooler. Every poll is a query even when nothing is new, and an event waits up to one interval.
- **Listen/notify plus a slower safety poll.** The relay is woken as soon as a row commits; the poll (every few seconds) catches anything sent while the relay wasn't listening. Needs one connection held open for `LISTEN`, which doesn't work through PgBouncer in transaction mode, and a second code path.
- **Change data capture (for example Debezium) on the write-ahead log.** The fastest, with no polling at all, but one more system to run and operate.
- **Several relays with `SKIP LOCKED`.** More throughput, but two relays can send two events of one shipment out of order.
- **One active relay, held by a Postgres advisory lock.** Order comes free; throughput is one relay's.

## Decision

A trigger on `outbox` calls `pg_notify('outbox_row_created')` once per inserting statement; Postgres delivers it on commit. The relay listens on that channel and also polls every 5 seconds by default (`RELAY_SAFETY_POLL_INTERVAL_MILLISECOND`). Both paths run the same send: in one transaction, take up to 100 unpublished rows oldest first with `FOR UPDATE SKIP LOCKED`, send them keyed by `shipment_id` with `acks=all` and the idempotent producer, then mark them published.

The relay takes a session-level advisory lock (`pg_try_advisory_lock(hashtext('outbox-relay'))`) on the same connection it listens on, before sending anything. A second relay waits until the lock is free. If that connection drops, the relay exits rather than send without the lock.

Published rows older than 30 days are deleted hourly in batches of 1000; unpublished rows are never deleted.

## Consequences

- Both wake-up paths are equally safe: polling alone never misses a row, notify only makes delivery faster.
- A crash between the send and the commit sends the same rows again with the same `event_id`; the worker skips repeats (ADR 0009).
- The relay needs a direct connection to Postgres for `LISTEN` and the lock, not one through PgBouncer in transaction mode (scale log #63).
- Throughput is capped by one relay. When it can't keep up, split relays by `hash(shipment_id) % relay_count` (scale log #63).
- The send transaction holds its row locks while Kafka answers; a slow broker slows the relay, never the API, because the API only inserts new rows.
