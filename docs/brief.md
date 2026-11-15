# Freight Emissions Lab: Project Brief

A learning project to get hands-on with a backend stack similar to Flexport's (Postgres, Kafka, gRPC, GraphQL, Kubernetes) and with the basics of freight emissions accounting, ahead of an interview for the Senior Software Engineer (Climate) role.

**The main goal is learning, not shipping a product.** A working app is the by-product. Success means I can explain every piece, why it's there, what breaks without it, and how I'd do it differently at scale.

---

## 1. Context about me (for Claude Code)

- Senior frontend engineer, 8+ years. Strong in TypeScript, React, Next.js, TanStack Query, Zod, Vitest, Playwright, Docker basics.
- **Little or no hands-on experience** with: Postgres beyond basics, SQL migrations, Kafka, gRPC, GraphQL servers, Kubernetes, backend testing with real databases.
- New to the climate and logistics domain.
- Full-time job: sessions are about 1 hour on weekday evenings and about 3 hours on weekend days. Interview is about two weeks away.

## 2. How to work with me (put this in CLAUDE.md)

You are a tutor and pair programmer, not a code generator. Follow these rules:

1. **Concept first, briefly.** Before each step, explain the concept in a few sentences and why it exists. Then ask me to predict something (for example, "what happens if the worker crashes after writing but before committing the offset?") before showing the answer.
2. **I write the core, you scaffold the boring parts.** I write: SQL schema and migrations, queries, domain logic (emissions calculation), Kafka producer and consumer logic, the outbox relay, gRPC handlers, GraphQL resolvers, and tests for them. You may write: config files, Dockerfiles, docker-compose, tsconfig, lint setup, and Kubernetes YAML boilerplate, but explain any line I ask about.
3. **Hints before solutions.** When I'm stuck, give a hint, then a bigger hint, then the answer. Don't rewrite my code in review. Point out the problem and let me fix it.
4. **Break it on purpose.** Each layer has "break it" exercises. Make me run them and observe the result before explaining.
5. **Quiz me at the end of each layer** with the "check yourself" questions, and don't mark the layer done until I can answer them.
6. **Stay in scope.** Don't add technologies or features outside the current layer. Small commits, one concept per commit.
7. **Keep the learning log.** At the end of each session, help me add 3–5 bullets to `docs/learning-log.md`: what I learned, what confused me, and one interview talking point.
8. **Record decisions.** Any real choice (library, pattern) gets a short ADR in `docs/adr/`.

## 3. What the app does

1. **Shipments with legs.** A shipment (for example Shanghai → Rotterdam → Utrecht) has one or more legs, each with a transport mode (sea, air, rail, road), origin, destination, and distance. The shipment has a weight and a direction (inbound or outbound).
2. **Emissions per shipment.** For each leg: distance (km) × weight (tonnes) × emission factor (g CO2e per tonne-km) for that mode. Store both tank-to-wheel and well-to-wheel values.
3. **Compare options.** Given an origin, destination, and weight, return options (air, sea + road, sea + rail, road) with estimated cost, transit time, and CO2e, so the tradeoff is visible.
4. **Reporting.** Emissions per customer per month, grouped by Scope 3 category.

No UI at first: Swagger (REST) and GraphiQL (GraphQL) serve as the interface.

## 4. Domain concepts (learn one per layer)

| Concept | Short explanation | Where it shows up |
|---|---|---|
| Tonne-km and emission intensity | Freight emissions scale with weight × distance. Intensity (g CO2e per tonne-km) differs a lot by mode | `emission_factors` table, core formula (Layer 1) |
| CO2e | Several greenhouse gases converted to one CO2-equivalent number | Unit of every result (Layer 1) |
| Tank-to-wheel vs. well-to-wheel | TTW counts burning the fuel. WTW adds producing and delivering the fuel. ISO 14083 asks for WTW | Two columns per result (Layer 1) |
| Default vs. primary data | Default factors are industry averages. Primary data comes from the actual carrier. Customers care which one a number uses | `data_quality` flag on results (Layer 2) |
| Distance methods | Great-circle distance differs from the real route. Methods add adjustments for detours | Distance function you can swap out (Layer 3) |
| Modal shift and consolidation | Moving freight from air to sea, or combining shipments, is where cost and emissions savings line up | Compare-options feature (Layer 3) |
| Scope 3, Categories 4 and 9 | For a shipper, freight is Scope 3: Category 4 is upstream (inbound) transport, Category 9 is downstream (outbound) | `direction` field, reporting query (Layer 4) |

**Reading, in small pieces (about 30 minutes per layer):**
- GLEC Framework (Smart Freight Centre): overview, emission factors by mode, TTW vs. WTW
- ISO 14083: a summary article is enough, not the standard itself
- GHG Protocol Scope 3: Categories 4 and 9 only

**Emission factors are placeholders.** Keep them in one seeded table with a `source` column set to `placeholder`. Part of Layer 1 is looking up rough GLEC default values and noting where real values would come from.

## 5. Tech choices

| Area | Choice | Why |
|---|---|---|
| Language | Node.js + TypeScript | Focus on backend concepts, not new syntax. Optional stretch: rewrite the worker in Kotlin |
| HTTP | Fastify | Simple, fast, good TypeScript support, built-in schema validation |
| Database access | `pg` (node-postgres) with **raw SQL**, plus `node-pg-migrate` | Learning SQL is the point. No ORM hiding the queries |
| Validation | Zod | Already familiar |
| Tests | Vitest + Testcontainers (real Postgres and Kafka in tests) | Learn to test against real infrastructure, not mocks |
| Kafka | Apache Kafka in KRaft mode (Docker). Client: check the current status of Confluent's JavaScript client and KafkaJS, pick one, record it in an ADR | Matches Flexport's stack |
| gRPC | `@grpc/grpc-js` with `.proto` files and generated TypeScript types | Learn contract-first APIs |
| GraphQL | GraphQL Yoga + DataLoader | Lightweight, shows the N+1 problem clearly |
| Logging | pino (structured JSON logs) | Needed for debugging across services |
| Kubernetes | kind (local cluster) with plain YAML manifests | Learn the primitives before Helm |

## 6. Data model (starting point; I write the migrations)

- `locations`: code, name, latitude, longitude (seed about 10 ports and cities)
- `shipments`: id (uuid), reference, customer_id, direction (`inbound` | `outbound`), weight_kg, status, created_at, updated_at
- `legs`: id, shipment_id (FK), sequence, mode (`sea` | `air` | `rail` | `road`), origin_code, destination_code, distance_km
- `emission_factors`: id, mode, ttw_g_per_tkm, wtw_g_per_tkm, source, valid_from
- `emission_results`: id, shipment_id, leg_id, ttw_kg_co2e, wtw_kg_co2e, factor_id, data_quality (`default` | `primary`), calculated_at
- `outbox` (Layer 2): id, aggregate_id, event_type, payload (jsonb), created_at, published_at
- `processed_events` (Layer 2): event_id (PK), processed_at, for idempotent consumers

## 7. Repo structure

```
freight-emissions-lab/
  apps/
    api/                 # Fastify REST (Layer 1), GraphQL added in Layer 4
    emissions-worker/    # Kafka consumer (Layer 2)
    calculator/          # gRPC service (Layer 3)
  packages/
    shared/              # types, Zod schemas, emissions formula
    proto/               # .proto files
  infra/
    docker-compose.yml   # Postgres, Kafka
    k8s/                 # Layer 5
  docs/
    adr/
    learning-log.md
  CLAUDE.md
```

## 8. Layers

Each layer: learning goals, what to build, break-it exercises, check-yourself questions, and an interview talking point.

### Layer 1: REST API and Postgres (about 3 hours, do first)

**Learning goals:** schema design, migrations, constraints, indexes, transactions, connection pools, integration tests against a real database.

**Build:**
- docker-compose with Postgres
- Migrations for `locations`, `shipments`, `legs`, `emission_factors`, `emission_results`, with foreign keys, CHECK constraints, and enums
- Endpoints: `POST /shipments` (with legs, in **one transaction**), `GET /shipments/:id`, `GET /shipments` (cursor pagination), `GET /shipments/:id/emissions`
- Emissions calculation as a pure function in `packages/shared`, with unit tests
- Integration tests with Testcontainers

**Break it:**
- Make the third leg insert fail inside `POST /shipments`. Check that no shipment row was left behind. Then remove the transaction and see the difference.
- Seed 100,000 shipments, run `EXPLAIN ANALYZE` on the list query, add an index, run it again.
- Set the pool size to 1 and fire 20 parallel requests. Watch what happens.

**Check yourself:**
- Why cursor pagination instead of OFFSET for large tables?
- What does a foreign key protect you from, and what does it cost?
- What's the difference between a unit test of the formula and an integration test of the endpoint, and why do you need both?

**Interview talking point:** "I wrote the schema and migrations by hand and used EXPLAIN to justify each index."

### Layer 2: Kafka, outbox, and the emissions worker (about 4–5 hours)

**Learning goals:** topics, partitions, keys and ordering, consumer groups, offsets, at-least-once delivery, idempotency, the transactional outbox pattern.

**Build:**
- Kafka in docker-compose
- `POST /shipments` writes the shipment **and** an `outbox` row in the same transaction
- An outbox relay that publishes unpublished rows to `shipment-events` (key = shipment_id) and marks them published
- `emissions-worker` consumes `shipment.created`, calculates emissions, writes `emission_results`, and records the event in `processed_events` so duplicates are ignored
- `GET /shipments/:id/emissions` now returns `pending` until the worker finishes
- Add `data_quality` to results

**Break it:**
- Kill the worker after it writes results but before it commits the offset. Restart it. Did it process the event twice? Did idempotency save you?
- Publish directly to Kafka **without** the outbox, then make the database commit fail. What's now inconsistent?
- Run two worker instances in the same consumer group. Which partitions does each get?

**Check yourself:**
- Why key messages by shipment_id?
- What does "at-least-once" mean for your consumer code?
- What problem does the outbox solve that "write to DB, then publish" doesn't?

**Interview talking point:** "I used the outbox pattern so a shipment write and its event can't get out of sync, and made the consumer idempotent because Kafka delivers at least once."

### Layer 3: gRPC calculator and compare-options (about 3–4 hours)

**Learning goals:** contract-first APIs with protobuf, generated types, deadlines and timeouts, sync vs. async communication.

**Build:**
- `.proto` file for `EmissionsCalculator` with `CalculateLeg` and `CompareOptions`
- `calculator` service implements them, using a distance function (great-circle distance plus a detour adjustment per mode)
- `POST /options/compare` in the API calls the calculator over gRPC and returns options with cost, transit time, and CO2e
- Set deadlines on gRPC calls and handle the timeout in the API

**Break it:**
- Make the calculator sleep longer than the deadline. What does the API return?
- Add a field to the proto. Does the old client still work? Remove a field. What breaks?

**Check yourself:**
- Why is compare-options sync (gRPC) but per-shipment calculation async (Kafka)?
- How does protobuf handle backward compatibility?

**Interview talking point:** "I'd use sync calls when the user is waiting for an answer and events when the work can happen in the background."

### Layer 4: GraphQL and reporting (about 3 hours, likely after the interview)

**Learning goals:** schema design, resolvers, the N+1 problem, DataLoader, SQL aggregation.

**Build:**
- GraphQL schema: `shipment(id)` → `legs` → `emissions`, and `shipments(first, after)`
- DataLoader for legs and emissions
- Reporting query: emissions per customer per month by Scope 3 category (inbound = Category 4, outbound = Category 9), as a SQL view

**Break it:**
- Query 50 shipments with legs, without DataLoader. Count the SQL queries in the logs. Add DataLoader and count again.

**Check yourself:**
- When is GraphQL a better choice than REST, and when is it worse?
- Where would this reporting query live at Flexport instead (hint: Snowflake), and why?

### Layer 5: Kubernetes (about 3 hours, after the interview)

**Learning goals:** Pods, Deployments, Services, ConfigMaps, Secrets, liveness and readiness probes, rolling updates.

**Build:**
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

| When | Layer |
|---|---|
| Today (Sun 15 Nov) | Layer 1 |
| Weekday evenings (1 hour each) | Finish Layer 1 break-it exercises, domain reading, learning log |
| Sat 21 – Sun 22 Nov | Layer 2 |
| Following weekend, or before the interview if time allows | Layer 3 |
| After the interview | Layers 4 and 5 |

Layers 1 and 2 cover the biggest gaps (Postgres and Kafka). If time runs short, stop there: understanding two layers well beats rushing through five.

## 10. Definition of done for each layer

- All tests pass locally
- Break-it exercises run, with results written in the learning log
- I can answer the check-yourself questions without notes
- One ADR for any real decision made in the layer
- Committed in small, readable commits
