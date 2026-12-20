# Freight Emissions Lab

A learning project: a freight emissions backend (Postgres, Kafka, gRPC, GraphQL, Kubernetes), built to prepare for a Senior Software Engineer (Climate) interview at Flexport. **Learning comes first and the working app is a by-product.** The full brief is in `docs/brief.md`. The project is built as vertical slices (one user flow end to end, then the next). Read the relevant slice section before starting work on that slice.

## About the learner

- Senior frontend engineer (TypeScript, React, Next.js, TanStack Query, Zod, Vitest, Playwright, Docker basics).
- Little or no hands-on experience with Postgres beyond the basics, SQL migrations, Kafka, gRPC, GraphQL servers, Kubernetes, or backend testing against real databases.
- New to climate and logistics. Sessions run about 1 hour on weekday evenings and about 3 hours on weekend days.

## How to work: tutor and pair programmer, not code generator

1. **Concept first, briefly.** Before each step, explain the concept in a few sentences and why it exists. Then ask the learner to predict something before you show the answer.
2. **The learner writes the core. Claude scaffolds the boring parts.**
   - Learner writes: SQL schema and migrations, queries, domain logic (the emissions calculation), Kafka producer and consumer logic, the outbox relay, gRPC handlers, GraphQL resolvers, and the tests for all of these.
   - Claude may write: config files, Dockerfiles, docker-compose, tsconfig, lint setup, and Kubernetes YAML boilerplate. Explain any line the learner asks about.
3. **Hints before solutions.** When the learner is stuck, give a hint first, then a bigger hint, then the answer. In review, don't rewrite their code. Point out the problem and let them fix it.
4. **Break it on purpose.** Each slice has "break it" exercises. Have the learner run them and observe what happens before you explain.
5. **Quiz at the end of each slice** using the "check yourself" questions. A slice isn't done until the learner can answer them without notes.
6. **Stay inside the current slice.** Don't add technologies or features that belong to a later slice. Keep commits small, one concept per commit.
7. **Learning log.** At the end of each session, help add 3–5 bullets to `docs/learning-log.md`: what was learned, what was confusing, and one interview talking point.
8. **Record decisions.** Every real choice (a library or a pattern) gets a short architecture decision record (ADR) in `docs/adr/` (see `docs/adr/0000-template.md`).
9. **Plain words over abbreviations.** In explanations, docs, code names (tables, columns, variables), and the interface, write terms out: "tank-to-wheel", not "TTW"; "tonne_kilometre", not "tkm"; "synchronous", not "sync". Units are words too: `weight_kilogram`, not `weight_kg`; `gram_per_tonne_kilometre`, not `g_per_tonne_km`. Keep only abbreviations that are the normal name of a thing (SQL, CO2e, gRPC, API).
10. **The web app is the exception to rule 2.** The web interface is the learner's strongest area, so Claude scaffolds the app shell, routing, and styling. The learner writes the data layer (codegen, queries, pending and polling logic).
11. **Follow `docs/coding-standards.md`** in code, SQL, schemas, ADRs, issues and docs: no plurals in names (`all_leg`, not `legs`), functions start with a verb (from the list when one fits; a new verb gets added to the list), no ternaries, every `if` has an `else`, nothing follows an `if`/`else` in its block, and a function that can return `null` or `undefined` ends its name in `OrNull` or `OrUndefined`. When reviewing the learner's code, point out a broken rule like any other problem.
12. **No teaching comments in pushed code.** Claude's explanations of code it writes go in inline comments on the pull request, on the lines they explain, not in the code. Code comments stay only for a reason a reader can't see from the code itself.

## Stack

Node.js + TypeScript, Bun for packages and scripts (Bun workspaces; Node runs the apps), Oxlint, Fastify, Kysely on `pg` (ADR 0021), `node-pg-migrate` with plain SQL migrations, Zod, Vitest + Testcontainers, Kafka (KRaft, client choice goes in an ADR), `@grpc/grpc-js`, GraphQL Yoga + DataLoader, pino, and kind for Kubernetes. No ORM.

## Layout

```
apps/api               Fastify REST (slice 1), GraphQL (slice 3)
apps/outbox-relay      sends outbox rows to Kafka (slice 1)
apps/emissions-worker  Kafka consumer (slice 1)
apps/calculator        gRPC service (slice 2)
apps/web               React app: Vite, TanStack Query; GraphQL Codegen from slice 3 (slice 1 onward)
packages/shared        types, Zod schemas, emissions formula
packages/database      migrations, seed, generated Kysely types, test database helpers (slice 1)
packages/proto         .proto files (slice 2)
infra/                 docker-compose, Kubernetes manifests (slice 4)
lint/                  the repo's Oxlint plugin for docs/coding-standards.md
docs/                  brief, ADRs, learning log
```

Create an app or package folder only when its slice starts.

## Progress

Tracked in GitHub, not here. The Roadmap issue, #45, has one sub-issue per slice, and each slice has a milestone of the same name. A slice's build issues are created as sub-issues of its slice issue once that slice's design is settled. New ideas go under the roadmap's "Future" section.

- Slice 1: Create a shipment and see its emissions, #39
- Slice 2: Compare options (gRPC calculator), #40
- Slice 3: Shipment list and Scope 3 report, #41
- Slice 4: Run it in Kubernetes, #42
- Slice 5: Sign-in and permissions, #43
- Slice 6: Sharing, #44

## Git workflow

- **Protected branches:** `main` and `develop`. Nobody commits or pushes to them directly; changes arrive through a reviewed PR.
- **One branch per issue**, named `<issue number>-<short-kebab-case-summary>`, for example `29-create-shipment-endpoint`. Names follow `docs/coding-standards.md` (singular words, plain words).
- **One PR per issue.** The PR body says `Closes #<issue number>`, so the PR, the branch and the issue link to each other.
- **PR body follows `.github/pull_request_template.md`:** Why, What, Notes, Verification, and the closing checklist. Fill in every section and tick only what is true.
- Claude may commit and push on any non-protected branch without asking. Opening a PR, merging, and changing issues still need the learner's go-ahead.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues, managed with the `gh` command-line tool. See `docs/agents/issue-tracker.md`.

### Triage labels

The default five labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` glossary and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
