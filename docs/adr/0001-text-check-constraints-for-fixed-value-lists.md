# ADR 0001: Text with CHECK constraints for fixed value lists

- **Status:** accepted
- **Date:** 2026-11-15

## Context

Transport mode, direction, data quality, and emissions status each take a small fixed set of values. Postgres can enforce that with an enum type, a `text` column with a `CHECK` constraint, or a lookup table with a foreign key. Removing a value outright is rare, but splitting one is likely: the default rail factor is for diesel rail, so `rail` may become `rail_diesel` and `rail_electric`, which means adding values, moving rows, and removing the old value. Slice 2 may also give each transport mode its own data (a distance adjustment factor). See [issue #4](https://github.com/amirhossein-ata/freight-emissions-lab/issues/4).

## Options considered

- **Enum type:** adding a value is instant, renaming is instant, and values sort in declared order. But there is no way to drop a value: removing one means creating a new type and rewriting every table that uses it under a lock. A value added with `ALTER TYPE ... ADD VALUE` can't be used in the same transaction, and `node-pg-migrate` wraps each migration in one, so "add a mode and seed its factor" needs two migrations. Moving to a lookup table later also rewrites the column type.
- **`text` + `CHECK`:** every change is ordinary SQL (`UPDATE` the rows, then drop and re-add the constraint). Adding a constraint re-checks existing rows; `NOT VALID` followed by `VALIDATE CONSTRAINT` avoids a long lock. A list used on several tables can be named once as a domain (`CREATE DOMAIN ... AS text CHECK (...)`). Moving to a lookup table later is an added foreign key with no rewrite.
- **Lookup table:** right when values carry their own data or are added while the app runs. None of these lists does that yet.

## Decision

Fixed value lists are `text` with a named `CHECK` constraint. A list used on more than one table is a domain: transport mode is `CREATE DOMAIN transport_mode`, used by legs and emission factors. A list used on one table (direction, data quality, emissions status) gets a plain `CHECK` on that table. A list becomes a lookup table once its values carry their own data.

## Consequences

- Each list exists twice: in SQL, and as a `z.enum` in `packages/shared`, which is what TypeScript and request validation use. Both are written by hand, and an integration test keeps them in step: every Zod value must insert successfully, and a value outside the list must fail with a constraint error. Migrations are never generated from TypeScript, because they must stay frozen history.
- Constraints are named explicitly (for example `shipments_direction_check`) so migrations can drop and replace them by a known name.
- We give up the declared-order sorting of enums, which none of these lists needs.
- Revisit transport mode in slice 2: if modes get distance adjustment factors, it becomes a `transport_mode` lookup table that replaces the domain of the same name.
