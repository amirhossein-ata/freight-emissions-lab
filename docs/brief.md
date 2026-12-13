# Freight Emissions Lab: Project Brief

A learning project to get hands-on with a backend stack similar to Flexport's (Postgres, Kafka, gRPC, GraphQL, Kubernetes) and with the basics of freight emissions accounting, ahead of an interview for the Senior Software Engineer (Climate) role.

**The main goal is learning, not shipping a product.** A working app is the by-product. Success means I can explain every piece, why it's there, what breaks without it, and how I'd do it differently at scale.

A rough clickable prototype of the finished product lives on the `prototype/product-walkthrough` branch (`docs/prototypes/product-walkthrough.prototype.html`).

---

## 1. Context about me (for Claude Code)

- Senior frontend engineer, 8+ years. Strong in TypeScript, React, Next.js, TanStack Query, Zod, Vitest, Playwright, Docker basics.
- **Little or no hands-on experience** with: Postgres beyond basics, SQL migrations, Kafka, gRPC, GraphQL servers, Kubernetes, backend testing with real databases.
- New to the climate and logistics domain.
- Full-time job: sessions are about 1 hour on weekday evenings and about 3 hours on weekend days. Interview is about two weeks away.

## 2. How to work with me (put this in CLAUDE.md)

You are a tutor and pair programmer, not a code generator. Follow these rules:

1. **Concept first, briefly.** Before each step, explain the concept in a few sentences and why it exists. Then ask me to predict something (for example, "what happens if the worker crashes after writing but before committing the offset?") before showing the answer.
2. **I write the core, you scaffold the boring parts.** I write: SQL schema and migrations, queries, domain logic (emissions calculation), Kafka producer and consumer logic, the outbox relay, gRPC handlers, GraphQL resolvers, and tests for them. You may write: config files, Dockerfiles, docker-compose, tsconfig, lint setup, and Kubernetes YAML boilerplate, but explain any line I ask about. The web app is the exception: it's my strongest area, so you scaffold the shell, routing, and styling, and I write the data layer.
3. **Hints before solutions.** When I'm stuck, give a hint, then a bigger hint, then the answer. Don't rewrite my code in review. Point out the problem and let me fix it.
4. **Break it on purpose.** Each slice has "break it" exercises. Make me run them and observe the result before explaining.
5. **Quiz me at the end of each slice** with the "check yourself" questions, and don't mark the slice done until I can answer them.
6. **Stay inside the current slice.** Don't add technologies or features that belong to a later slice. Small commits, one concept per commit.
7. **Keep the learning log.** At the end of each session, help me add 3–5 bullets to `docs/learning-log.md`: what I learned, what confused me, and one interview talking point.
8. **Record decisions.** Any real choice (library, pattern) gets a short architecture decision record (ADR) in `docs/adr/`.
9. **Plain words over abbreviations.** In explanations, docs, code names, and the interface, write terms out ("tank-to-wheel", not "TTW"). Keep only abbreviations that are the normal name of a thing (SQL, CO2e, gRPC).

## 3. What the app does

1. **Shipments with legs.** A shipment (for example Shanghai → Rotterdam → Utrecht) has one or more legs, each with a transport mode (sea, air, rail, road), origin, destination, and distance. The shipment has a weight and a direction (inbound or outbound).
2. **Emissions per shipment.** For each leg: distance (kilometres) × weight (tonnes) × emission factor (grams CO2e per tonne-kilometre) for that mode. Store both tank-to-wheel and well-to-wheel values.
3. **Compare options.** Given an origin, destination, and weight, return options (air, sea + road, sea + rail, road) with estimated cost, transit time, and CO2e, so the tradeoff is visible.
4. **Reporting.** Emissions per customer per month, grouped by Scope 3 category.
5. **Web interface.** A small React app that grows with each slice: shipment pages first, then compare options, then the list and the report.

## 4. Domain concepts (learn one at a time)

| Concept | Short explanation | Where it shows up |
|---|---|---|
| Tonne-kilometre and emission intensity | Freight emissions scale with weight × distance. Intensity (grams CO2e per tonne-kilometre) differs a lot by mode | `emission_factor` table, core formula (slice 1) |
| CO2e | Several greenhouse gases converted to one CO2-equivalent number | Unit of every result (slice 1) |
| Tank-to-wheel vs. well-to-wheel | Tank-to-wheel counts burning the fuel. Well-to-wheel adds producing and delivering the fuel. ISO 14083 asks for well-to-wheel | Two columns per result (slice 1) |
| Default vs. primary data | Default factors are industry averages. Primary data comes from the actual carrier. Customers care which one a number uses | `data_quality` flag on results (slice 1) |
| Distance methods | Great-circle distance differs from the real route. Methods add adjustments for detours | Distance function you can swap out (slice 2) |
| Modal shift and consolidation | Moving freight from air to sea, or combining shipments, is where cost and emissions savings line up | Compare-options feature (slice 2) |
| Scope 3, Categories 4 and 9 | For a shipper, freight is Scope 3: Category 4 is upstream (inbound) transport, Category 9 is downstream (outbound) | `direction` field, reporting query (slice 3) |

**Reading, in small pieces (about 30 minutes per slice):**
- GLEC Framework (Smart Freight Centre): overview, emission factors by mode, tank-to-wheel vs. well-to-wheel
- ISO 14083: a summary article is enough, not the standard itself
- GHG Protocol Scope 3: Categories 4 and 9 only

**Emission factors are placeholders.** Keep them in one seeded table with a `source` column set to `placeholder`. Part of slice 1 is looking up rough GLEC default values and noting where real values would come from.

## 5. Tech choices

| Area | Choice | Why |
|---|---|---|
| Language | Node.js + TypeScript | Focus on backend concepts, not new syntax. Optional stretch: rewrite the worker in Kotlin |
| HTTP | Fastify | Simple, fast, good TypeScript support, built-in schema validation |
| Database access | Kysely (a typed query builder) on `pg` (node-postgres), plus `node-pg-migrate` for plain SQL migrations | Queries that read like SQL and are checked by the compiler. No ORM. Changed from raw SQL on Dec 8 2026 (ADR 0021) |
| Validation | Zod | Already familiar |
| Tests | Vitest + Testcontainers (real Postgres and Kafka in tests) | Learn to test against real infrastructure, not mocks |
| Kafka | Apache Kafka in KRaft mode (Docker). Client: check the current status of Confluent's JavaScript client and KafkaJS, pick one, record it in an ADR | Matches Flexport's stack |
| gRPC | `@grpc/grpc-js` with `.proto` files and generated TypeScript types | Learn contract-first APIs |
| GraphQL | GraphQL Yoga + DataLoader | Lightweight, shows the N+1 problem clearly |
| Web | Vite + React + TanStack Query. REST in slices 1–2, GraphQL with GraphQL Codegen from slice 3 | My strongest area: kept thin so the time goes to the backend |
| Logging | pino (structured JSON logs) | Needed for debugging across services |
| Kubernetes | kind (local cluster) with plain YAML manifests | Learn the primitives before Helm |

## 6. Data model (starting point; I write the migrations)

- `location`: code, name, latitude, longitude (seed about 10 ports and cities)
- `shipment`: id (uuid), reference, customer_id, direction (`inbound` | `outbound`), weight_kilogram, status, created_at, updated_at
- `leg`: id, shipment_id (foreign key), sequence, mode (`sea` | `air` | `rail` | `road`), origin_code, destination_code, distance_kilometre
- `emission_factor`: id, mode, tank_to_wheel_gram_per_tonne_kilometre, well_to_wheel_gram_per_tonne_kilometre, source, valid_from
- `emission_result`: id, shipment_id, leg_id, version, tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e, factor_id, data_quality (`default` | `primary`), calculated_at
- `outbox` (slice 1, second half): id, aggregate_id, event_type, payload (jsonb), created_at, published_at
- `processed_event` (slice 1, second half): event_id (primary key), processed_at, for idempotent consumers

## 7. Repo structure

```
freight-emissions-lab/
  apps/
    api/                 # Fastify REST (slice 1), GraphQL added in slice 3
    emissions-worker/    # Kafka consumer (slice 1)
    calculator/          # gRPC service (slice 2)
    web/                 # React app (slice 1, grows each slice)
  packages/
    shared/              # types, Zod schemas, emissions formula
    proto/               # .proto files (slice 2)
  infra/
    docker-compose.yml   # Postgres, Kafka
    k8s/                 # slice 4
  docs/
    adr/
    learning-log.md
  CLAUDE.md
```

## 8. Slices

The project is built as **vertical slices**: each slice is one user flow, built end to end through every part of the system it needs. A technology arrives on the slice where the flow actually needs it. Each new slice repeats the basics (migrations, transactions, tests) on a new flow, which is what makes them stick.

Each slice: learning goals, steps, break-it exercises, check-yourself questions, and an interview talking point.

### Slice 1: Create a shipment and see its emissions (about 7–8 hours, before the interview)

**The flow:** form → `POST /customer/:customer_id/shipment` → Postgres → outbox → Kafka → emissions worker → `emission_result` → the shipment page shows "calculating", then the numbers.

**Learning goals:** schema design, migrations, constraints, transactions, connection pools, integration tests against a real database; topics, partitions, keys and ordering, consumer groups, offsets, at-least-once delivery, idempotency, the transactional outbox pattern; a frontend designed for an asynchronous backend.

**Steps:**
1. docker-compose with Postgres. Migrations for `location`, `shipment`, `leg`, `emission_factor`, `emission_result`, with foreign keys, CHECK constraints, and enums. Seed locations and placeholder emission factors.
2. The emissions calculation as a pure function in `packages/shared`, with unit tests.
3. `POST /customer/:customer_id/shipment` (with legs, in **one transaction**) that calculates emissions **synchronously in the same transaction**, plus `GET /customer/:customer_id/shipment/:id` and `GET /customer/:customer_id/shipment/:id/emissions` (the customer is in the URL and every query filters by it; sign-in comes later, see ADR 0012). Integration tests with Testcontainers.
4. A minimal `apps/web`: create-shipment form and shipment page, over REST.
5. Move the calculation out of the request: Kafka in docker-compose; `POST /customer/:customer_id/shipment` writes the shipment **and** an `outbox` row in the same transaction; an outbox relay publishes unpublished rows to `shipment-event` (key = shipment_id) and marks them published; `emissions-worker` consumes `shipment.created`, calculates, writes `emission_result`, and records the event in `processed_event` so duplicates are ignored; `GET /customer/:customer_id/shipment/:id/emissions` returns `pending` until the worker finishes; add `data_quality` to results.
6. The shipment page shows "calculating…" and polls while emissions are `pending`.

Step 5 is the heart of the slice: you feel exactly what changes when work moves from inside the request to the background.

**Break it:**
- Make the third leg insert fail inside `POST /customer/:customer_id/shipment`. Check that no shipment row was left behind. Then remove the transaction and see the difference.
- Set the pool size to 1 and fire 20 parallel requests. Watch what happens.
- Optional: enforce "every shipment has at least one leg" with a deferred constraint trigger. Where does its error show up, and how does that compare with the Zod check? Then remove it.
- Kill the worker after it writes results but before it commits the offset. Restart it. Did it process the event twice? Did idempotency save you?
- Publish directly to Kafka **without** the outbox, then make the database commit fail. What's now inconsistent?
- Run two worker instances in the same consumer group. Which partitions does each get?
- Stop the worker, create a shipment, and watch the page. Start the worker again. Does the page catch up on its own?

**Check yourself:**
- What does a foreign key protect you from, and what does it cost?
- What's the difference between a unit test of the formula and an integration test of the endpoint, and why do you need both?
- What changed when the calculation moved from the request into the worker, and what did that cost the user?
- Why key messages by shipment_id?
- What does "at-least-once" mean for your consumer code?
- What problem does the outbox solve that "write to the database, then publish" doesn't?

**Interview talking point:** "I built one flow end to end first. The shipment write and its event go in one transaction through an outbox so they can't get out of sync, the consumer is idempotent because Kafka delivers at least once, and the frontend shows a pending state instead of a wrong number."

### Slice 2: Compare options (about 3–4 hours, before the interview if time allows)

**The flow:** the compare page → `POST /option/compare` → gRPC call to the calculator → options with cost, transit time, and CO2e. Nothing is stored; the user is waiting.

**Learning goals:** contract-first APIs with protobuf, generated types, deadlines and timeouts, synchronous vs. asynchronous communication.

**Steps:**
- `.proto` file for `EmissionsCalculator` with `CalculateLeg` and `CompareOptions`
- `calculator` service implements them, using a distance function (great-circle distance plus a detour adjustment per mode)
- `POST /option/compare` in the API calls the calculator over gRPC
- Set deadlines on gRPC calls and handle the timeout in the API
- A compare page in `apps/web`

**Break it:**
- Make the calculator sleep longer than the deadline. What does the API return, and what does the page show?
- Add a field to the proto. Does the old client still work? Remove a field. What breaks?

**Check yourself:**
- Why is compare-options synchronous (gRPC) but per-shipment calculation asynchronous (Kafka)?
- How does protobuf handle backward compatibility?

**Interview talking point:** "I'd use synchronous calls when the user is waiting for an answer and events when the work can happen in the background."

### Slice 3: Shipment list and Scope 3 report (about 4–5 hours, after the interview)

**The flow:** the list page pages through all shipments; the report page shows a customer's month split into Category 4 and Category 9.

**Learning goals:** cursor pagination, indexes and `EXPLAIN`, GraphQL schema design, resolvers, the N+1 problem, DataLoader, SQL aggregation.

**Steps:**
- `GET /customer/:customer_id/shipment` with cursor pagination
- GraphQL schema: `shipment(id)` → `allLeg` → `emissions`, and `allShipment(first, after)`, with DataLoader for legs and emissions
- Reporting query: emissions per customer per month by Scope 3 category (inbound = Category 4, outbound = Category 9), as a SQL view
- List and report pages in `apps/web`, moved to GraphQL with GraphQL Codegen. The GraphQL client library choice goes in an ADR

**Break it:**
- Seed 100,000 shipments, run `EXPLAIN ANALYZE` on the list query, add an index, run it again.
- Query 50 shipments with legs, without DataLoader. Count the SQL queries in the logs. Add DataLoader and count again.

**Check yourself:**
- Why cursor pagination instead of OFFSET for large tables?
- When is GraphQL a better choice than REST, and when is it worse?
- Where would this reporting query live at Flexport instead (hint: Snowflake), and why?
- What do generated types from the GraphQL schema protect you from, and what don't they?

**Interview talking point:** "I wrote the schema and migrations by hand and used EXPLAIN to justify each index."

### Slice 4: Run it in Kubernetes (about 3 hours, after the interview)

**Learning goals:** Pods, Deployments, Services, ConfigMaps, Secrets, liveness and readiness probes, rolling updates.

**Steps:**
- Dockerfiles for each app
- kind cluster with manifests for the API, worker, and calculator. Postgres and Kafka can stay in docker-compose for simplicity
- `/healthz` and `/readyz` endpoints, wired to probes

**Break it:**
- Make readiness fail. Does the Service stop sending traffic?
- Scale the worker to 3 replicas. How does that relate to Kafka partitions?
- Deploy a broken image. Watch the rolling update stop.

**Check yourself:**
- Liveness vs. readiness: what's the difference, and what goes wrong if you mix them up?

## 9. Timeline (fits around a full-time job)

| When | Work |
|---|---|
| Today (Sunday 15 November) | Slice 1, steps 1–3 |
| Weekday evenings (1 hour each) | Slice 1 steps 3–4, first break-it exercises, domain reading, learning log |
| Saturday 21 – Sunday 22 November | Slice 1, steps 5–6 (Kafka and the worker) |
| Following weekend, or before the interview if time allows | Slice 2 |
| After the interview | Slices 3 and 4 |

Slice 1 covers the biggest gaps (Postgres and Kafka). If time runs short, stop there: understanding one flow end to end beats rushing through four.

## 10. Definition of done for each slice

- All tests pass locally
- Break-it exercises run, with results written in the learning log
- I can answer the check-yourself questions without notes
- One ADR for any real decision made in the slice
- Committed in small, readable commits
