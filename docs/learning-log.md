# Learning log

At the end of each session, add 3–5 bullets: what I learned, what confused me, and one interview talking point.

## 2026-11-15: Setup

- Set up the repo, `CLAUDE.md`, and the docs structure. Layer 1 is next.

## 2026-11-15: Planning and the shipment model

- **Learned:** build in vertical slices: one flow end to end (create a shipment, see its emissions) before widening. Each technology arrives on the slice whose flow needs it.
- **Learned:** where a rule lives. Declarative rules (`NOT NULL`, `CHECK`, foreign keys, `UNIQUE`) go in the database and are mirrored in Zod for friendly errors; rules across rows live in code. Triggers are for mechanical work on every write, or invariants with several writers.
- **Learned:** allocation. A default factor in grams per tonne-km already shares a vehicle's emissions across its cargo, which is why "my weight × distance × factor" is legitimate on a shared ship.
- **Confusing:** when a trigger is the right tool versus hidden logic. The question to ask: how many doors are there into this data?
- **Interview talking point:** "Constraints for invariants, Zod for the user, triggers only when there's more than one door. And I'd evolve the schema later with an expand-and-contract migration rather than over-model up front."

## 2026-11-15: Fixed value lists (issue #4)

- **Learned:** three ways to store a fixed list in Postgres: an enum type, `text` with a `CHECK` constraint, or a lookup table. A domain (`CREATE DOMAIN ... AS text CHECK (...)`) is a `CHECK` with a name, reusable across tables like an enum but changed like a constraint.
- **Learned:** an enum value can never be dropped, even when no row uses it (old copies may still sit in index pages). Removing one means a new type and a table rewrite under a lock. A value added with `ALTER TYPE ... ADD VALUE` can't be used in the same transaction, which matters because `node-pg-migrate` wraps each migration in one.
- **Learned:** the question to ask of a list is "what does a value know about itself, and who changes the list?" Enum: closed and ordered. `CHECK`: a label the code branches on. Lookup table: values carry data. And `text` keeps the cheap path to a lookup table open.
- **Confusing:** whether "removal is hard" is enough reason to avoid enums when removals are rare. It isn't on its own. The realistic change is a split (`rail` into `rail_diesel` and `rail_electric`), and a split includes a removal.
- **Interview talking point:** "I keep fixed lists as text with named CHECK constraints, or a domain when shared, and mirror them in a Zod enum with a test that keeps both in step. Enums make adding cheap but splitting and removing expensive, and the changes you actually get are splits."

## 2026-11-15: Number types and units (issue #5)

- **Learned:** `double precision` is a binary float, the same as a JavaScript `number` (`0.1 + 0.2 !== 0.3`); `numeric` is an exact decimal, and `pg` returns it as a string on purpose. Inputs with a known number of decimals go in `numeric`, so they read back exactly as entered.
- **Learned:** round once, at the edge. Store results exact, sum in SQL on the exact values, and round only when displaying. Rounding each leg first makes the stored total permanently less accurate (three legs of 0.444 give 1.32, not 1.33).
- **Learned:** a float is trustworthy to about 15 digits, and our stored results hold about 9 to 13, so per-leg math in floats is safe. The rule that follows: add up many results in SQL, never in a TypeScript loop.
- **Learned:** zero is legitimate for emission factors and results (an electric train has no exhaust, so its tank-to-wheel is 0) but a bug for weight and distance. Well-to-wheel is never below tank-to-wheel, and a cross-column `CHECK` catches swapped values that per-column checks miss.
- **Confusing:** the number logic and unit maths were slow to take in, especially which unit goes where. Putting the unit in every column and field name, and converting in exactly one place, is what makes it manageable.
- **Interview talking point:** "Store exact decimals, convert units in one place, round once at the display edge, and sum in the database. Unit bugs are off by a factor of 1000 and look plausible, so I pin the formula with a hand-calculated test."

## 2026-11-15: Distance and locations (issue #6)

- **Learned:** who supplies a number decides how far it can be trusted. A client-sent distance can be off by a factor of 16 with no error, so the API derives distance from coordinates through one swappable function and clients cannot send it.
- **Learned:** copy a calculated value onto the row when it is created (a snapshot), and never recalculate it. That protects past reports whether the source is our formula or a third party, and whether the change is a better method or a season. A periodic refresh is safe only because of the snapshot.
- **Learned:** the primary key is the column everything else references, so it is the hardest to change. Real-world codes (UN/LOCODE) get corrected or retired, so locations use their own ids and a separate table of codes, and a code change touches one row.
- **Learned:** reject unknown input instead of inventing it. A location created on the fly has no coordinates, so the whole request fails with a 422 naming every unknown code, with a foreign key as the backstop.
- **Interview talking point:** "I snapshot calculated values onto the record so reported numbers are reproducible, and I key rows by our own ids and treat external codes as lookup data, because external standards change and keys are the hardest thing to migrate."

## 2026-11-15: Which emission factor applies (issue #8)

- **Learned:** an emission factor is an industry average, grams of CO2e per tonne-km for a mode (sea about 9, road about 84, air about 817). With mode as the only input, a US small truck gets the Europe truck row, so the result is roughly right, not exact.
- **Learned:** pick the factor version in force on the shipment date, not the calculation date, so a report describes the world when the goods moved. If no version exists for that date, fail with a 422 instead of inventing a number.
- **Learned:** never overwrite a result. A recalculation adds a new result with its own factor id, so a report already sent to an auditor can still be reproduced. Saving `factor_id` on every result lets us list exactly which results a wrong factor row touched.
- **Confusing:** at the start, what a "factor" even is. It clicked once it was framed as the one unknown number in weight × distance × factor.
- **Interview talking point:** "Results are append-only and point at the exact factor version that produced them, so corrections are restatements, not edits, and a bad factor row can be traced to every affected result."

## 2026-11-15: Default vs. primary data (issue #19)

- **Learned:** default data is an industry average shared by everyone; primary data is measured for one trip (a carrier's fuel figures). Results carry `data_quality` so a reader knows how far to trust the number.
- **Learned:** the trust question again, with a twist. For distance we could derive the truth ourselves; for primary data only the carrier knows, so we can't verify it. We can only record who supplied it and label it, never treat it as our own.
- **Learned:** modelling a distinction without using it is a legitimate choice: keep the column and its `CHECK`, send nothing through it yet, and add the trusted channel later.
- **Interview talking point:** "I label every result with the quality of its data, and primary data enters only through an authenticated channel with its source recorded, because an unverifiable number mixed into our own results would quietly lower trust in all of them."

## 2026-11-16: API contract and error shape (issue #10)

- **Learned:** define a route's schema once and derive the rest. Validation, handler types and Swagger written separately drift apart. A Fastify type provider lets Zod validate and infer the types, and feeds the same schema to Swagger.
- **Learned:** plain JSON schema cannot hold code. Zod refinements (like "each leg starts where the previous one ended") are functions, so a JSON-schema-only setup would skip them silently and let bad data through.
- **Learned:** a rule that needs the database (an unknown location code) can never live in a schema in any option. It runs in the handler and joins the same list of errors.
- **Learned:** return a concise error to the client and log everything on our side. One error shape for every failure (`code`, `message`, `errors` with a `path` per field, and a `request_id`), while the log keeps full Zod issues, database error codes and stack traces.
- **Confusing:** I wasn't sure the third option, Zod only generating JSON schema, was a real alternative until we saw what it loses.
- **Interview talking point:** "I use one schema as the source of truth for validation, types and docs, and one error shape for every failure. Clients get a small, stable response with a request id; the server logs the full detail, so monitoring is never trimmed to suit the frontend."

## 2026-11-16: Types for REST responses (issue #20)

- **Learned:** TypeScript types are a promise, not a check. Shared Zod schemas give both: the build fails when a field is renamed (the web app imports the same schema file), and `safeParse` at runtime catches version skew when an old bundle meets a newer API.
- **Learned:** the three sources fail differently. Shared schemas fail at build time, generated types fail only if someone regenerates them, and hand-written types fail silently with `undefined` in front of a user.
- **Learned:** tolerant is not the same as hiding. The page reports parse failures to monitoring and never crashes, but a field that fails to parse shows "unknown", never `0` or a raw value, because a wrong-looking number is worse than a missing one in a reporting product.
- **Confusing:** I first said the shared-schema setup wouldn't fail at build time. It does; the runtime check is the second layer, for what the build cannot see.
- **Interview talking point:** "I share Zod schemas between API and web so a contract change breaks the build, parse at runtime to catch version skew, and degrade to 'unknown' rather than guess, because in emissions reporting a plausible wrong number is the worst failure."

## 2026-11-16: How "pending" is represented (issue #17)

- **Learned:** inferring "pending" from "no result row" can't tell pending from failed, since both have no row. It also breaks when a recalculation adds a result to a shipment that already has one. A stored `emissions_status` makes every situation explicit.
- **Learned:** the worker must write the result and flip the status in one transaction, otherwise the two can disagree. Storing a status trades one more thing to keep consistent for clarity.
- **Learned:** a `200` with the status in the body beats `202` here. Both carry the same information, `202` mainly helps generic HTTP software we don't have, and it would make the status live in two places. One response schema is easier to share and parse.
- **Learned:** retries belong where the work happens. The page can only re-read the endpoint, so automatic retries live in the worker (3 attempts, then `failed`), and the page shows a plain message.
- **Confusing:** I first thought inference could separate failed from pending. It can't, because both look the same until you record the failure somewhere, which is a stored status.
- **Interview talking point:** "I store the processing status explicitly instead of inferring it from missing data, because absence can't tell 'not yet' from 'never', and the endpoint always answers 200 with the status in the body so the client has one schema and one place to branch."

## 2026-11-16: Kafka client and event shape (issues #13, #14)

- **Learned:** Kafka is a durable, ordered log between programs, not a queue. A queue deletes a message once handled; a log keeps it, and each reader has its own bookmark. For our volume a Postgres jobs table would do, and Kafka is here for the learning goal and for the day several readers need the same event. Replay and audit are not reasons for us, because Postgres already holds the data and `emission_results` is the audit trail.
- **Learned:** pick a client library by who owns the fix. KafkaJS has no active maintainer, so nobody fixes it when a new broker breaks it; Confluent's client has an owner. The cost is a native library underneath, so we pin Node 24.
- **Learned:** thin events (only the shipment id) always give the worker current data, while a fat event is a snapshot and would miss a later correction. The audit record belongs on the result row (weight, distance and factor used), not in the event, because events expire. An event id identifies the event, not the shipment, so a recalculation is not mistaken for a repeat.
- **Confusing:** what a message can carry so a worker copes with old shapes. The answer is a plain `schema_version` number plus a rule that an unknown version is an error. I also assumed replica lag could be "timed around"; it can't, it needs a retry rule.
- **Interview talking point:** "I chose the Kafka client that has an owner, and kept events thin with an event id and a schema version. The audit record lives in the result row, so the event only has to say 'go and look', and a duplicate is recognised by its event id."

## 2026-11-16: Topic setup (issue #18)

- **Learned:** a topic is a named stream, split into partitions. The key (`shipment_id`) picks the partition, so order holds per shipment but not across shipments. In one consumer group each partition has at most one reader, so the partition count is the ceiling on useful workers; extra instances only wait as standby. Partitions can be added later but not removed, and adding them breaks per-key order for a while, so we start with 3.
- **Learned:** with auto-create on, a typo in a topic name succeeds silently, creating a new topic with default settings while the real one stays empty and shipments hang `pending`. An explicit script with auto-create off makes the same typo fail loudly.
- **Learned:** retention is a safety margin against outages, not storage for history. Events that expire unread are lost to the worker silently. The consumer group name is the identity under which bookmarks are kept; a typo makes a new team that either skips unread events (`latest`) or re-reads everything (`earliest`), which the event id makes safe.
- **Confusing:** what "consumer group" and "same name versus different name" mean; it clicked with a card index of bookmarks filed under a team name. Production replication of 3 with `min.insync.replicas` 2 and `acks=all` is still mostly something I memorise rather than feel.
- **Interview talking point:** "Partitions set the ceiling on parallelism and give ordering per key. I create topics explicitly with auto-create off so a typo fails loudly, keep the topic and group names as shared constants, and use 3 replicas with two in-sync in production so one broker can die without losing acknowledged events."

## 2026-11-16: How the outbox relay works (issue #15)

- **Learned:** the relay sends to Kafka and then marks the row published, in that order on purpose. A crash in between gives a duplicate, which the event id makes harmless; the other order could lose an event for good. That is at-least-once delivery, and exactly once across two systems is not possible without extra machinery.
- **Learned:** a Postgres notification is a hint, never the truth. `LISTEN`/`NOTIFY` messages are not stored, so a relay that was down misses them and its rows sit unpublished. The relay therefore polls the table, about every 500 milliseconds. A lock released by the database when a relay crashes beats a "claimed" flag that can stay stuck, and `FOR UPDATE SKIP LOCKED` lets several relays take different rows without waiting.
- **Learned:** published outbox rows are kept for 30 days (matching Kafka retention) and deleted on a rolling basis; unpublished rows are never deleted. A shipment still `pending` long after that needs a sweeper that finds old pending shipments, alerts, and writes a new outbox row with a new event id, because recovery works from the shipment, not from the old row.
- **Confusing:** "pending" means two things: an outbox row that is unpublished, and a shipment whose `emissions_status` is `pending`. I also first answered the notification question as if the relay checked the table on startup, which is polling, not notification.
- **Interview talking point:** "The relay sends first and marks after, so a crash gives a duplicate, never a loss, and the event id makes duplicates harmless. It polls instead of relying on notifications because notifications are not stored, and a sweeper working from the shipments table covers anything that still gets stuck."

## 2026-11-18: Worker idempotency and offset commits (issue #16)

- **Learned:** the committed offset is a bookmark for the whole partition, not an acknowledgement of one message. Committing it before the database work finishes loses the event if the worker dies (at-most-once), and committing a later offset first skips earlier events that are still running. So: database first, offset after, automatic commit off, one event at a time per partition, and commit offset plus one. Parallelism comes from more partitions and workers, never from concurrency inside a partition.
- **Learned:** `INSERT ... ON CONFLICT DO NOTHING` on `processed_events` as the first statement makes a repeat safe. It does not throw: it reports 0 rows, and the worker skips. A second copy running at the same time waits for the first transaction, then skips if it committed or takes over if it rolled back. Keying on `event_id`, not `shipment_id`, lets a recalculation (a new event) through.
- **Learned:** an attempt count that is written after a failure never moves when the process is killed mid-attempt, so a poison event loops for ever. Write the count before each attempt, in its own committed statement. The dead-letter topic is the standard Kafka answer, but Postgres is the source of truth for a failed shipment; the topic earns its place for events too malformed to name a shipment, which leave no other record.
- **Confusing:** which attempt number the count should show after a kill during attempt 2 (it is 2, "started", not 1), and that `ON CONFLICT DO NOTHING` skips silently instead of raising an error. I also keep wanting to add a topic when a table would do.
- **Interview talking point:** "Delivery is at-least-once, so the worker writes to the database first and commits the Kafka offset after, and the first statement of its transaction is an insert into a processed-events table with ON CONFLICT DO NOTHING, so a repeat is skipped. It records each attempt before making it, so a crash loop can't hide, and a retry is a new event with a new id, so history is never rewritten."

## 2026-11-18: Test database strategy (issue #11)

- **Learned:** a container costs seconds to start, so share it: one Postgres container per test run, and give each test file its own database copied from a migrated template (`CREATE DATABASE ... TEMPLATE`). That gives the speed of sharing and the isolation of a container per file. Without it, parallel files collide on the same tables, and the failures are intermittent, which teaches people to ignore red.
- **Learned:** rolling back a transaction after each test sounds clean, but it cannot test what this project needs most. A rolled-back test has one connection, and the worker's "second copy waits for the first, then skips" and the relay's `SKIP LOCKED` only exist between two real connections. It also breaks code that opens its own transactions. Truncating tables between tests works with any code. Reference data (factors, location codes) is left alone or re-seeded.
- **Learned:** build the template with the real migration files, never a hand-written test schema, so every test run also tests the migrations on an empty database. A template cannot have open connections while it is copied, so the migration step closes its own first.
- **Confusing:** why "isolated tests" and "tests of concurrency" pull in different directions (one connection and a rollback versus several real connections), and that a database per file is a copy, not a new container. I also guessed the files would have to share tables to stay fast.
- **Interview talking point:** "I run integration tests against real Postgres in one container per run, with a database per test file copied from a migrated template, so files run in parallel without touching each other. I truncate between tests instead of rolling back, because the worker and relay tests need several real connections. And the template is built from the production migrations, so every run tests them too."

## 2026-12-02: First migrations and reference data (issue #24)

- **Learned:** a foreign key's default (`NO ACTION`) makes deleting a parent with children fail, it doesn't leave orphans. `ON DELETE CASCADE` fits a child that means nothing without its parent (a location code), never history (a leg). A partial unique index, `UNIQUE (location_id) WHERE is_primary`, gives "at most one" primary code, not "exactly one".
- **Learned:** `numeric(precision, scale)` counts all digits and the digits after the point, so longitude needs `numeric(9, 6)`. `bigint GENERATED ALWAYS AS IDENTITY` refuses hand-written ids, which `serial` quietly accepts until the counter collides with one. Primary keys and `UNIQUE` create indexes, foreign key columns don't, and an index helps the column you search by, not the columns you read back.
- **Learned:** data goes where it belongs in production. Reference data every environment needs (locations, emission factors) is a migration, which also dates every factor change. Demo data (sample customers) is a development-only seed that can't reach production (ADR 0018).
- **Confusing:** SQL syntax slips (`{}` instead of `()`, `PRIMARY_KEY`, a missing `;`) and which digits `numeric(9, 8)` leaves before the point. Also why a missing `;` breaks the next statement, not the one it belongs to.
- **Interview talking point:** "Constraints live in the database, named, so every writer is held to them and errors say which rule broke. Reference data such as emission factors ships as migrations with a valid-from date and a unique mode and date, so a calculation always finds exactly one factor and old reports stay reproducible. Demo data never goes in a migration."

## 2026-12-02: Test database setup (issue #25)

- **Learned:** Vitest's global setup starts one Postgres container per run with Testcontainers, runs the real migrations into a template database, and passes the connection details to every test file. Each file copies the template under a random name and drops it at the end, so files run in parallel without seeing each other's rows. A broken migration stops the whole run.
- **Learned:** Postgres refuses to copy a template while anyone is connected to it, so the template stops accepting connections once it is migrated. A connection stuck halfway through signing in blocked every `DROP DATABASE` on the server, because dropping a database waits for every connection to acknowledge it.
- **Learned:** cleanup between tests empties every table except a keep-list of reference tables (`TRUNCATE ... RESTART IDENTITY CASCADE`), so new shipment-side tables are covered without anyone remembering to add them. Constraint tests check the constraint's name, so a test can't pass because the row failed for another reason.
- **Confusing:** why rolling back a transaction after each test can't work here: a transaction belongs to one connection, and the worker, the relay and lock tests need several.
- **Interview talking point:** "Every test run builds a template from the production migrations and tests them up, down and up again, then each test file gets its own copy in milliseconds. That gives parallel, isolated tests against real Postgres, and lets me test locks and background workers with real connections."
