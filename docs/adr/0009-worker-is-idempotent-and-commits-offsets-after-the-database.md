# ADR 0009: The worker applies each event once by writing to the database first and committing the Kafka offset after

- **Status:** accepted
- **Date:** 2026-11-18

## Context

Kafka delivers each event at least once, never exactly once. A worker can be killed, or a consumer group can reassign a partition while the first worker is still busy, so the same event can reach the worker twice. Kafka and Postgres cannot commit together, so a crash always leaves a gap between the database commit and the offset commit. We need rules for the order of the two, for recognising a repeat, for an event that keeps failing, and for retrying a shipment later. See [issue #16](https://github.com/amirhossein-ata/freight-emissions-lab/issues/16).

## Options considered

- **Commit the offset first, then the database.** A crash in the gap loses the event: Kafka has moved on, nothing was written, and the shipment stays `pending` for ever. At-most-once delivery.
- **Commit the database first, then the offset.** A crash in the gap delivers the event again. Safe if the second delivery is recognised. At-least-once delivery.
- **Check first (`SELECT`, then write).** Two copies can both pass the check. Only the primary key stops the second, and it does so by throwing an error.
- **Insert with `ON CONFLICT DO NOTHING` as the first statement.** The second copy waits for the first transaction to end, then either skips (0 rows) or takes over if the first rolled back.
- **Keep the attempt count in memory or in a message header.** A process killed during an attempt never increments it, so an event that kills the worker is retried for ever.
- **Keep the attempt count in Postgres, written before each attempt.** Survives a crash, at the cost of one small write per event.
- **Failed events recorded only in Postgres.** Simplest, and enough for any event that names a real shipment. But an event that cannot be parsed has no shipment to mark `failed`.
- **Failed events also published to a dead-letter topic.** An extra topic and publish step, but the only record of an event Postgres cannot describe.

## Decision

Delivery is at-least-once, and the worker makes it safe to repeat.

- **Order.** Do the database work first, commit the Kafka offset after. Automatic offset commit is turned off, because it advances the bookmark on a timer whether or not the database transaction finished.
- **Offset value.** After each event, commit the message's offset plus one, the next offset to read. Commit after every event, not in batches.
- **One at a time.** Events of one partition are handled one at a time, in order. A later offset marks everything below it as done, so finishing event 45 before event 43 and then crashing would lose 43. Parallelism comes from more partitions and more workers, never from concurrency inside a partition.
- **Recognising a repeat.** The first statement of the worker's transaction is `INSERT INTO processed_events (event_id) ... ON CONFLICT DO NOTHING`. Zero rows inserted means the event was already handled: skip it and commit the offset. The result, the status change and the `processed_events` row commit in one transaction. The table is keyed on `event_id`, not `shipment_id`, so a recalculation (a new event with a new id) is not swallowed.
- **Counting attempts.** Before every attempt, in its own committed statement, the worker upserts `event_attempts (event_id, attempts, last_error)` and adds one. If the new count is above 3, it does not try. The count is per event, so a recalculation starts fresh.
- **Giving up.** After the third failure, in this order: one Postgres transaction sets the shipment to `failed` with the reason and inserts the `processed_events` row; then the worker publishes the event to `shipment-events.dead-letter`; then it commits the offset. A crash after the first step is safe: the redelivered event hits `ON CONFLICT` and is skipped, so the dead-letter message may be missing but is never doubled. Postgres is the source of truth for "this shipment failed"; the dead-letter topic is a best-effort copy.
- **Events that cannot be parsed.** An event that fails Zod parsing or has an unknown `schema_version` names no reliable shipment. The worker publishes its raw bytes to the dead-letter topic with the error in headers, then commits the offset. This is the only record such an event leaves.
- **Dead-letter message.** Same key, the original value, and headers for the error, the attempt count, and the source topic, partition and offset. Its retention is set longer than the main topic's 30 days, about 90 days, when the topic is created. Anything in it needs someone to look, so an alert fires while it is not empty.
- **Retrying later.** A retry or recalculation is a new outbox row with a new `event_id` and a different event type, with the shipment set back to `pending`. The old `processed_events` and `event_attempts` rows and the dead-letter message stay untouched as history. An event id is never reused. Building this is later work.

## Consequences

- A crash at any point leaves at most a repeat, and the repeat is skipped. No crash window loses an event.
- Every event costs one extra small write for the attempt count, accepted at slice 1 volume.
- The dead-letter topic is a second place to look. Postgres is where to look first.
- `processed_events` and `event_attempts` grow without end; delete old rows on a rolling basis once their events can no longer be redelivered (after the main topic's retention).
- The worker keeps one slow event from blocking its partition only by giving up after 3 attempts. A long outage of Postgres should pause the worker, not exhaust attempts; handling that is left until the worker is built.
- Not covered here: restarting a worker that crashes in a loop (slice 4), and finding a shipment stuck in `pending` because its event was lost before reaching the worker (the sweeper in the outbox relay notes).
- Revisit the dead-letter topic's retention if malformed events become common, and batching offset commits if volume grows.
- When writing the consumer, check whether the Confluent client's commit call adds the plus one itself.
