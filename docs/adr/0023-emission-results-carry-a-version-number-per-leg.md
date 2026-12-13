# ADR 0023: Emission results carry a version number per leg, and the highest version is current

- **Status:** accepted
- **Date:** 2026-12-13

## Context

`emission_result` is append-only ([ADR 0019](0019-shipment-side-ids-deletes-and-result-consistency.md)): a recalculation adds a row and never replaces one. Every read of a shipment's emissions (issue #30, and the Scope 3 report later) needs exactly one row per leg, the current one. Summing all rows of a shipment counts a recalculated leg twice. So "current" must have a precise, enforced meaning.

## Options considered

- **Newest `calculated_at` wins.** No new column. But `calculated_at` defaults to `now()`, which is the start time of the transaction, so two results written in one transaction share a timestamp and the tie needs a second rule (the version 7 uuid). Nothing in the database stops two rows from claiming to be the newest.
- **A version number per leg, unique on `(leg_id, version)`; the highest version wins.** No ties by construction, and the unique constraint turns two writers that both think they are "next" into a visible conflict. Costs a column, and every writer must state its version.
- **A pointer to the current result stored on the leg.** The fastest read, but two tables must change together on every recalculation, and the pointer can drift from the results.

## Decision

Each result has a `version integer NOT NULL CHECK (version >= 1)`, with `UNIQUE (leg_id, version)`. The current result of a leg is its highest version. The column has no default: whoever writes a result states its version. Creating a shipment writes version 1. Existing rows were numbered per leg by `calculated_at`, then `id`.

When two recalculations of the same leg race and both choose `max + 1`, the unique constraint lets one win. The loser retries as the next version instead of being dropped, because its inputs (for example a newer factor) may be the newer answer. That retry is built with the recalculation work.

## Consequences

- Reads pick the highest version per leg with `DISTINCT ON (leg_id) ... ORDER BY leg_id, version DESC`, served by the unique index on `(leg_id, version)`. The old `(leg_id, calculated_at)` index is dropped.
- "Highest version wins" orders by write order, not by when the inputs were valid. If a stale recalculation retries and lands last, it becomes current; revisit if recalculations can carry older inputs.
- At scale, the migration's backfill rewrites every row and `SET NOT NULL` plus the unique index lock the table while they run. Fine now, with no production data; a large table would need a batched backfill, a `NOT VALID` check validated separately, and `CREATE UNIQUE INDEX CONCURRENTLY` outside a transaction.
