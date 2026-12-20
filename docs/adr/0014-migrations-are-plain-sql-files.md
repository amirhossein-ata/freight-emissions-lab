# ADR 0014: Migrations are plain SQL files run by node-pg-migrate

- **Status:** accepted
- **Date:** 2026-12-01

## Context

`node-pg-migrate` runs the schema migrations for `apps/api` (issue #23). It accepts migrations either as `.sql` files or as TypeScript files that call its builder (`pgm.createTable(...)`). The learner writes the schema, and learning Postgres is the point of the project. Every test run builds its template database from these same migrations ([ADR 0010](0010-integration-tests-use-one-container-and-a-database-per-file.md)), and the apps compile with `tsc` into `dist/` ([ADR 0015](0015-apps-compile-with-tsc-into-dist.md)).

## Options considered

- **Plain SQL files.** Each file has an `-- Up Migration` and a `-- Down Migration` section with real `CREATE TABLE`, `CHECK` and index statements. What runs is exactly what was written, and the skill carries over to any migration tool. Down sections are written by hand, and nothing is checked before the migration runs.
- **TypeScript builder.** Autocomplete and type errors for the builder's method and option names, and some down steps are generated. But column types, `CHECK` constraints, defaults and row-level security policies are still strings, so the riskiest parts are no safer. The SQL is hidden behind a library API, and the files would need their own compile step, because they live outside `src/`.
- **TypeScript files whose body is `pgm.sql(...)`.** Real SQL inside a TypeScript file, but with the same compile step and little gain over a `.sql` file.

## Decision

Migrations are plain `.sql` files in `packages/database/migration/`, run with `bun run migrate up` and `bun run migrate down`. node-pg-migrate records applied migrations in the `applied_migration` table and reads `DATABASE_URL` from `packages/database/.env` through `dotenv`.

## Consequences

- The schema is read and reviewed as SQL, the same language Postgres reports errors in.
- A broken migration fails when it runs, which happens at the start of every test run (ADR 0010).
- Down sections need the same care as up sections.
- If a migration ever needs a loop or a data backfill in code, node-pg-migrate can run a `.ts` or `.js` migration next to the `.sql` ones.
