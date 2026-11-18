# ADR 0010: Integration tests use one Postgres container per run and one database per test file

- **Status:** accepted
- **Date:** 2026-11-18

## Context

Integration tests run against a real Postgres started by Testcontainers, not a mock, so constraints and transactions behave as in production. A container takes a few seconds to start. Vitest runs test files in separate processes, in parallel by default, so two files can touch the database at the same moment. We also need to test behaviour that only exists between two real connections: a second worker waiting on the first one's `processed_events` row (ADR 0009), and two relay instances taking different rows with `FOR UPDATE SKIP LOCKED`. See [issue #11](https://github.com/amirhossein-ata/freight-emissions-lab/issues/11).

## Options considered

- **One container per test.** Strongest isolation, but minutes of start-up. Not realistic.
- **One container per test file.** Isolated, but about 3 seconds per file, paid on every run.
- **One container per run, tables shared by all files.** Fast, but two files running in parallel can collide: duplicate keys, or one file's truncate wiping another's rows mid-test. The failures depend on timing, so they are intermittent, and an intermittent suite stops being trusted.
- **One container per run, one database per file, copied from a template.** Needs a migrated template and a copy step, but a copy of a small schema takes well under a second.
- **Rollback per test (wrap each test in a transaction, roll it back).** Fast, but one connection with one open transaction cannot show a second connection's wait or lock, and it breaks code that opens its own transactions or connections, such as the worker and the relay.
- **Truncate tables between tests.** A few milliseconds, works with any code and any number of connections. Needs care with reference data.
- **A fresh database from the template for every test.** Strongest, slower.
- **A hand-written test schema.** Easy to write, but a second definition of the schema drifts from the real one.

## Decision

- **One Postgres container per run,** started in Vitest's `globalSetup`, which passes the connection details to the test files.
- **A template database,** built once per run by `globalSetup` using the same migration files production uses, never a separate test schema. The migration connection is closed before any copy is made, because a template cannot have open connections. If the migrations fail on an empty database, the whole run fails.
- **One database per test file,** created with `CREATE DATABASE ... TEMPLATE`. Files run in parallel, and none can see another's rows.
- **Between tests, truncate** the shipment-side tables with `RESTART IDENTITY CASCADE`. Reference data (emission factors, location codes) is left alone, or re-seeded before each test.
- **For the rare test that needs a pristine schema,** a fresh database copied from the template.

## Consequences

- A full run pays the container start-up once (about 3 seconds) plus one migration pass, however many files there are.
- Every run also tests the migrations on an empty database, at no extra cost.
- Tests of waits, locks and several connections work, because each test can open as many real connections as it needs.
- Every test file must create and drop its own database in its own setup and teardown; a helper in the test code does this for all files.
- The template step has one rule to remember: no open connection to it while copying.
- Tests that share reference data must not change it, or must restore it afterwards.
- Revisit if the migration or the copy step becomes slow as the schema grows (for example, reuse the container between runs, or copy fewer reference rows).
