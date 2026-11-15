# ADR 0002: Locations have their own ids, and a separate table holds their codes

- **Status:** accepted
- **Date:** 2026-11-15

## Context

A leg starts and ends at a location. The real-world name for a port or city is a UN/LOCODE such as `NLRTM`. The United Nations maintains that list, and codes are sometimes corrected, retired, or replaced. Legs reference locations, so whatever column they reference is the hardest to change later. See [issue #6](https://github.com/amirhossein-ata/freight-emissions-lab/issues/6).

## Options considered

- **The code as the primary key.** Readable, with no join to see which place a leg refers to. But if a code changes, every leg that references it has to change with it, and every other table that ever references a location inherits that problem.
- **A generated id, with one unique `locode` column on the location.** A code change is one `UPDATE` on one row. But a location has one code at a time, so a request using the old code stops working.
- **A generated id, with a separate table of codes (one row per code, each unique, each pointing at a location).** A location can be known by several codes, and a request can use any of them. It costs one more table and one more join.

## Decision

A location has its own generated id, and every other table references that id. Location codes live in their own table, one row per code, each unique and pointing at a location. Requests name locations by code, and any code of a location is accepted. Locations are added only by seed or migration, never by a shipment request, because a location created on the fly would have no coordinates.

## Consequences

- A corrected or retired code never touches a leg, and the old code can stay in the table so clients that still send it keep working.
- Looking up a location by code is a join, and a request must resolve every code before any shipment is inserted. An unknown code fails the whole request with HTTP 422 naming every unknown code.
- We build a second table before slice 1 needs more than one code per place. We chose this knowingly, to avoid reshaping the table that legs reference later.
- The foreign key from legs to locations makes an orphan leg impossible even if the lookup code is wrong.
