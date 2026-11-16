# ADR 0007: Use Confluent's JavaScript client for Kafka

- **Status:** accepted
- **Date:** 2026-11-16

## Context

The outbox relay (producer) and the emissions worker (consumer) both need a Kafka client library for Node. Whichever we pick is imported in two apps and shapes their error handling, configuration and test setup, so changing it later touches both. The brief asks for the choice to be checked against current status and recorded. See [issue #13](https://github.com/amirhossein-ata/freight-emissions-lab/issues/13) and the research in [issue #12](https://github.com/amirhossein-ata/freight-emissions-lab/issues/12).

## Options considered

- **KafkaJS.** Pure JavaScript, installs anywhere, simple. But its last release was February 2023, nothing has been merged since May 2024, and its maintainer has said he has no time for it. If a new broker version breaks it, nobody is responsible for the fix. Its idempotent producer is labelled experimental.
- **Confluent's `@confluentinc/kafka-javascript`.** Actively released (1.11.0, October 2026), maintained by a company whose business depends on it, offers a promise-based API shaped like KafkaJS, ships TypeScript types, and is the client used in Testcontainers' Kafka module. Costs: it wraps a native C library, so installs rely on ready-made binaries (Node 18 to 24 on Apple silicon), and the KafkaJS-shaped API differs in places.
- **`@platformatic/kafka`.** Pure JavaScript and actively developed since 2025. Not researched, so not considered further.

## Decision

Use `@confluentinc/kafka-javascript` through its promise-based, KafkaJS-shaped API (the `KafkaJS` export), not the older callback API. The deciding reason is ownership: when the client breaks against a newer Kafka, someone's job is to fix it.

## Consequences

- Pin Node 24 (for example in `.nvmrc`) so installs use the ready-made binary and never compile locally.
- Settings go inside a `kafkaJS: {}` block; librdkafka settings sit beside it. Custom partitioners and assigners are not supported, which we do not need.
- `acks`, `compression` and `timeout` are set once on the producer, and `fromBeginning` and `autoCommit` on the consumer, not on individual calls. Most KafkaJS tutorials still carry over.
- Since 1.11.0, `connect()` retries before failing; tests that expect a quick failure set `retry: { retries: 0 }`.
- Testcontainers and docker-compose both work with this client. The single-node broker needs its internal topics' replication factors set to 1.
- Revisit if the native binary becomes a problem (for example a Node version without one) or if KafkaJS gets an active maintainer.
