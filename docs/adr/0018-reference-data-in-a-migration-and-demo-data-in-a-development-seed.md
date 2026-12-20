# ADR 0018: Reference data is inserted by a migration, demo data by a development seed

- **Status:** accepted
- **Date:** 2026-12-02

## Context

Slice 1 needs data before anything works (issue #24). Some of it is reference data that is true in every environment and that production cannot work without: locations with their codes, and the default emission factors. Some of it is demo data that only exists so development has something to use: sample customers. Every test run builds its template database from the migrations ([ADR 0010](0010-integration-tests-use-one-container-and-a-database-per-file.md)), and migrations are plain SQL files ([ADR 0014](0014-migrations-are-plain-sql-files.md)).

## Options considered

- **Everything in a migration.** Every database, including each test database and production, gets the same rows after `bun run migrate up`. Right for reference data. Wrong for demo data: production would start with fake customers that someone has to delete.
- **Everything in a seed script.** Schema and data stay apart and the data can be reloaded freely. But production would need the script run by hand before it can calculate anything, tests and CI must remember it, and a change to an emission factor would leave no dated record in the migration history.
- **Split by kind.** Reference data in a migration, demo data in a development-only seed.

## Decision

Split by kind. Reference data is inserted by a migration, starting with `insert-reference-data`, whose down section deletes exactly the rows it inserted. Demo data lives in `packages/database/seed/` as SQL that can run more than once without creating duplicates, loaded with `bun run database:seed` into the local Postgres from `infra/docker-compose.yml`. Tests that need a customer insert their own.

## Consequences

- A fresh production database can calculate emissions right after `migrate up`, and holds no fake customers.
- A new emission factor version or a new location is a new migration, which records when the data changed. That matters for emissions reports, which must be reproducible.
- Once real rows reference the seeded factors and locations, foreign keys stop their down migration from deleting them. Down sections of data migrations are in practice for development only.
- The seed command only reaches the local Docker database, so it cannot be run against production by accident.
