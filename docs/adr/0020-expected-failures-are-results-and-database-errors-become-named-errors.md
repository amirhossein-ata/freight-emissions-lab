# ADR 0020: Expected failures are Results, and database errors become named errors in the data layer

- **Status:** accepted
- **Date:** 2026-12-05

## Context

Creating a shipment runs several steps inside one transaction (issue #29), and each can fail in a way the client must hear about: unknown customer, unknown location codes, no emission factor, duplicate reference. Some of these are only known to the database (a unique index decides duplicates without a race). We want one pattern that every write flow follows, that the gRPC (slice 2) and GraphQL (slice 3) entry points can reuse, and that cannot be forgotten on the next route.

## Options considered

How a database error becomes an API error:
- **try/catch in each route.** Simple, and easy to forget on the next route.
- **One central map from constraint name to HTTP error, used by the error handler.** One file, but the HTTP layer knows the schema, and each new transport needs its own map.
- **Named errors from the data layer.** The data layer turns a constraint name into a named error (`ReferenceDuplicateErrorType`); each transport maps named errors to its own format. Cleaner layers, a little more code.

How steps report failure:
- **Plain async functions that throw named errors.** Closest to everyday TypeScript, but the failures are invisible in the types.
- **Results (railway style).** Each step returns success or a typed failure; a chain stops at the first failure. Libraries: a hand-written `Result`, `neverthrow`, or Effect (a whole runtime; parked as #54).
- **A workflow definition in JSON with code generation.** Most structure, but an engine of our own to build and debug, for a short synchronous flow.

How a transaction is opened and always closed:
- **By hand in each flow**, **one shared helper**, or **an implicit transaction through `AsyncLocalStorage`**.

## Decision

- Expected failures are values: steps return `Result` / `ResultAsync` from `neverthrow` and are chained with `andThen`. Unexpected failures (a lost connection, a bug) still throw and become a 500.
- The data layer owns `ruleByConstraint`: every constraint on the tables the API writes maps to a named error or to `"unexpected"`. A test compares the map with the constraints Postgres reports, so a new constraint fails CI until someone decides what it means.
- `runInTransaction` is the only way a write flow opens a transaction. It commits only on `Ok`, rolls back on `Err` or a throw, and always releases the connection (destroying it if the rollback itself fails).
- Status codes: 400 only when the body is not JSON, 422 for every rule problem (Zod or database), 404 for an unknown customer or a malformed id, 409 for a duplicate reference.
- `neverthrow`'s own method names (`andThen`, `mapErr`) are the library's; the verb rule applies to our functions.

## Consequences

- A failure a client can see is visible in a function's return type.
- An `Err` does not throw, so a transaction helper that only rolls back on exceptions would commit half a shipment. `runInTransaction` checks the result, and its tests cover this.
- Readers need to know `ResultAsync` and `andThen`. Oxlint has no rule for an ignored `Result` (`eslint-plugin-neverthrow` is ESLint-only), so review checks it.
- Revisit Effect after the interview (#54), and workflow engines or state machines when the outbox makes emissions asynchronous.
