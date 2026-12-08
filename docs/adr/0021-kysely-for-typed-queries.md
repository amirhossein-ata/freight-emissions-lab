# ADR 0021: Kysely for typed queries, with table types generated from the database

- **Status:** accepted
- **Date:** 2026-12-08

## Context

The brief chose `pg` with raw SQL strings so the SQL stays visible. In practice every query needed a hand-written row type and a Zod schema to check what came back, and a renamed column only failed at run time. Amirhossein decided on Dec 8 2026 to use the best production tool for database access and to practise reading SQL separately.

The migrations are plain SQL files (ADR 0014), the API maps constraint names to named errors (ADR 0020), and the queries use Postgres features such as `DISTINCT ON`, `unnest` and `RETURNING`.

## Options considered

- **Kysely:** a typed query builder whose code reads like SQL. Table types are generated from a migrated database with `kysely-codegen`, so the SQL migrations stay. Anything the builder lacks can be written with the `sql` template, still typed. Stable for years. It's a query builder, not an ORM, so there are no relations or models to learn.
- **Drizzle:** very popular; tables are defined in TypeScript and its own migration tool replaces ours (or it introspects the database). Version 1.0 was still a release candidate in December 2026.
- **Prisma:** the most used ORM, with the best tooling. Its own schema language and migrations would replace ADR 0014, and `DISTINCT ON` or `unnest` batches need raw SQL anyway.

## Decision

Use Kysely on top of the existing `pg` pool. `kysely-codegen` writes the table types to `apps/api/src/database/generated/database.ts`; `bun run database:type` regenerates it, and a test fails when the file no longer matches the migrated database. Column names stay snake_case in queries, like the SQL. Fixed value lists (`mode`, `direction`) are typed with the shared Zod types. Migrations stay plain SQL with `node-pg-migrate`.

## Consequences

- A wrong table or column name, or a wrong value type, is a compile error instead of a run-time error, and query results no longer need hand-written row types.
- A new migration needs `bun run database:type` in the same commit; the test points it out otherwise.
- `runInTransaction` uses Kysely's controlled transactions. Kysely gives the connection back after a commit or rollback, including a failed rollback, and the pool drops a dead connection.
- `watchPoolError` listens for `error` on the pool and on every client. Without it, a dropped connection on a client in use (a database restart) emits an event nobody handles, and Node stops the process.
- Database errors are still `pg` errors with a constraint name, so ADR 0020 is unchanged.
- The generated file is excluded from lint, because its names follow the generator, not our standards.
