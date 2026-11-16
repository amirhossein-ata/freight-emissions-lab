# ADR 0008: Shipment events are thin and carry an event id, a type, and a schema version

- **Status:** accepted
- **Date:** 2026-11-16

## Context

When a shipment is created, an event goes through the outbox and Kafka to the emissions worker. The event is a contract with every present and future reader, and it stays in Kafka for the retention period, so its shape is hard to change later. The worker needs the shipment's legs, weight and date to calculate. See [issue #14](https://github.com/amirhossein-ata/freight-emissions-lab/issues/14).

## Options considered

- **Thin event (only the shipment id).** The worker reads the current shipment from Postgres. Always uses current data, and the event never goes out of date. Costs one extra read per event, and every reader needs access to Postgres and knowledge of its tables.
- **Fat event (the full shipment, legs and weight).** Readers need no call back, so they are independent of the database. But it is a snapshot: a correction made after the event was written is not seen by the worker, which would calculate with old values. Making this correct needs a further event for every change, read in order.
- **Thin event plus a read replica for the worker's reads.** Takes load off the main database, but a replica lags, so a thin event can arrive before its row has. A later scaling step, not needed now.

## Decision

Thin events. The worker needs Postgres anyway, to read factors and to write the result and status in one transaction (ADR 0006), so the extra read adds no new dependency. The audit record lives in the result, not the event: each result stores the inputs it was calculated from (weight, distance, factor id).

Every event has this shape, defined as a Zod schema in `packages/shared`:

```json
{
  "event_id": "uuid",
  "event_type": "shipment.created",
  "schema_version": 1,
  "occurred_at": "2026-11-16T10:00:00Z",
  "shipment_id": "uuid"
}
```

- `event_id` is created when the outbox row is written, in the same transaction as the shipment, so a relay that publishes the same row twice sends the same id. It identifies the event, not the shipment, so a recalculation event for the same shipment is not mistaken for a repeat.
- `event_type` says what happened; `schema_version` says what shape it has.
- `occurred_at` is for debugging and for measuring how far behind the worker is. Order comes from the Kafka key (`shipment_id`), not from time.
- Additive changes (a new optional field) keep the version; breaking changes (rename, remove, make required) bump it, and the worker reads both while old events remain in the topic.
- The worker parses every event with `safeParse`. A version it does not know is an error, never a guess; what happens to the failed message is decided in issue #16.

## Consequences

- The worker always calculates from current data, and a later correction is seen.
- Every reader of these events must reach Postgres. If readers outside this database appear (a warehouse, another team's service), revisit fat events or change data capture.
- Results must store the weight and distance they used. This is a change to the result table, to be added to the data model when it is written.
- Reading from a replica later needs a rule for a row that is not there yet (retry, or read from the main database).
- Deploy readers before writers, so the worker is never behind the producer's version.
