# Freight Emissions Lab

A learning project: a freight emissions backend (Postgres, Kafka, gRPC, GraphQL, Kubernetes), built to prepare for a Senior Software Engineer (Climate) interview at Flexport. **Learning comes first and the working app is a by-product.** The full brief is in `docs/brief.md`. Read the relevant layer section before starting work on that layer.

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
4. **Break it on purpose.** Each layer has "break it" exercises. Have the learner run them and observe what happens before you explain.
5. **Quiz at the end of each layer** using the "check yourself" questions. A layer isn't done until the learner can answer them without notes.
6. **Stay in scope.** Don't add technologies or features that belong to a later layer. Keep commits small, one concept per commit.
7. **Learning log.** At the end of each session, help add 3–5 bullets to `docs/learning-log.md`: what was learned, what was confusing, and one interview talking point.
8. **Record decisions.** Every real choice (a library or a pattern) gets a short ADR in `docs/adr/` (see `docs/adr/0000-template.md`).

## Stack

Node.js + TypeScript (npm workspaces), Fastify, `pg` with raw SQL, `node-pg-migrate`, Zod, Vitest + Testcontainers, Kafka (KRaft, client choice goes in an ADR), `@grpc/grpc-js`, GraphQL Yoga + DataLoader, pino, and kind for Kubernetes. No ORM.

## Layout

```
apps/api               Fastify REST (Layer 1), GraphQL (Layer 4)
apps/emissions-worker  Kafka consumer (Layer 2)
apps/calculator        gRPC service (Layer 3)
packages/shared        types, Zod schemas, emissions formula
packages/proto         .proto files (Layer 3)
infra/                 docker-compose, k8s manifests (Layer 5)
docs/                  brief, ADRs, learning log
```

Create an app or package folder only when its layer starts.

## Progress

- [ ] Layer 1: REST API and Postgres
- [ ] Layer 2: Kafka, outbox, emissions worker
- [ ] Layer 3: gRPC calculator and compare-options
- [ ] Layer 4: GraphQL and reporting
- [ ] Layer 5: Kubernetes
