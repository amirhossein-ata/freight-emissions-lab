# ADR 0024: Migrations, database types and test database helpers live in packages/database

- **Status:** accepted
- **Date:** 2026-12-20

## Context

Until now only the API touched Postgres, so the migrations, the generated Kysely types and the test database helpers lived in `apps/api`. Slice 1 adds two more processes that read and write the same tables: the outbox relay (#34) and the emissions worker (#35). Each needs the table types, and each needs tests against a real, migrated Postgres. Apps must not import from each other.

## Options considered

- **A `packages/database` package.** One owner for the schema: migrations, seed, generated types, `buildDatabase`, and the Testcontainers helpers, imported by every app. Costs a one-time move and a second tsconfig and Vitest project.
- **Run the relay and worker as more entry points inside `apps/api`.** No move at all, but the API then carries the Kafka client and every process deploys together.
- **Each app types the tables it uses by hand.** Small now, but hand-written types drift from the real schema, which the codegen check exists to prevent.

## Decision

A `packages/database` package. Apps import `@freight-emissions-lab/database` for `buildDatabase`, `watchPoolError` and `DatabaseType`, and `@freight-emissions-lab/database/test-support/<file>` for the test helpers, which are TypeScript files that only Vitest loads. Code that is specific to one app's flows, such as the API's constraint-error map and `runInTransaction`, stays in that app.

## Consequences

- `bun run migrate`, `bun run database:type` and `bun run database:seed` now work in `packages/database`; a local `.env` with `DATABASE_URL` for migrations moves to `packages/database/.env`.
- Each app's Vitest project starts its own Postgres container through the shared global setup file.
- The schema has one owner, so a migration change shows up in one package's diff, and every app's types follow it.
- If an app ever needs its own database, it gets its own package rather than a folder inside this one.
