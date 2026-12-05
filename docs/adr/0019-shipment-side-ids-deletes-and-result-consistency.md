# ADR 0019: Shipment-side tables use version 7 uuids, protect results from deletes, and tie each result to its leg's shipment

- **Status:** accepted
- **Date:** 2026-12-02

## Context

Issue #26 adds `shipment`, `leg` and `emission_result`. The issue fixed most of their shape, but four choices were left open: the id type of `leg` and `emission_result`, what deleting a shipment does, how to keep a result's `shipment_id` and `leg_id` in agreement, and who keeps `shipment.updated_at` correct. Results are the audit record behind reports ([ADR 0008](0008-shipment-events-are-thin-and-carry-an-id-and-version.md), issue #8), so they must never change or disappear as a side effect.

## Options considered

**Id type.** `shipment.id` is a uuid because it travels in events and URLs.
- **Version 7 uuids from `uuidv7()` for all three tables.** One id style, safe to show in the API. Version 7 starts with a timestamp, so new rows go at the end of the index instead of at random places, as random version 4 uuids would. Costs 16 bytes per id and reveals each row's creation time.
- **Counting numbers (`bigint`) for `leg` and `emission_result`.** Smaller, but a counter in a URL reveals how many rows exist, and two id styles live side by side.

**Deleting a shipment.**
- **Cascade everything.** One `DELETE` silently erases results that reports were built from.
- **Restrict everything.** Safe, but deleting a fresh shipment means deleting its legs by hand first.
- **Cascade legs, restrict results.** A shipment without results deletes cleanly; one with results cannot be deleted until its results are removed on purpose.

**Keeping `shipment_id` and `leg_id` in agreement on a result.**
- **Trust the application.** A bug can store a result whose leg belongs to another shipment, and every single-column foreign key still passes.
- **Drop `shipment_id` and reach the shipment through the leg.** No duplication, but the most common read, all results of a shipment, always needs a join.
- **A two-column foreign key `(leg_id, shipment_id)` to `leg (id, shipment_id)`.** The database guarantees agreement, on insert and when a leg changes later. Needs a `UNIQUE (id, shipment_id)` on `leg` as the key's target, which costs one index.

**`updated_at`.**
- **The application sets it in each `UPDATE`.** Visible in the query, but easy to forget in one code path.
- **A `BEFORE UPDATE` trigger.** No code path can forget. The behaviour lives in the database, out of sight of someone reading only the TypeScript.

## Decision

Version 7 uuids from `uuidv7()` for all three tables. Legs cascade with their shipment; results restrict deleting their shipment, leg and emission factor. Each result's `(leg_id, shipment_id)` is a foreign key to `leg (id, shipment_id)`. A trigger function `update_updated_at()` sets `updated_at` on every update of a shipment.

## Consequences

- Results can only be removed by a deliberate delete of the results themselves, so reports stay reproducible.
- A leg that has results cannot be moved to another shipment; the two-column key rejects the update.
- `update_updated_at()` is reusable by any later table that has an `updated_at` column.
- Version 7 ids need Postgres 18 or later (`uuidv7()` is new in 18). Ids reveal when a row was created, which is acceptable for shipments a customer created themselves.
- Not enforced in the database: that a result's factor has the same mode as its leg, and that leg sequences have no gaps. The application checks those when it creates a shipment.
