# KafkaJS vs. Confluent's JavaScript client (November 2026)

Research for issue #12. It gathers facts only; the choice itself is issue #13 and belongs in an ADR (architecture decision record).

## Summary

- **KafkaJS** (`kafkajs`) is written in pure JavaScript. Its last release, 2.2.4, came out on 27 February 2023. The last commit to its main branch is from May 2024. In 2023 the maintainer opened an issue saying he no longer has time for the project. It still installs anywhere, and it still talks to current Kafka brokers. Idempotent producing (the broker drops duplicate retries) is labelled *experimental* in its docs.
- **Confluent's client** (`@confluentinc/kafka-javascript`) is a JavaScript wrapper around librdkafka, Confluent's Kafka library written in C. It is actively released: 1.10.0 in July 2026, 1.10.1 in September 2026, and 1.11.0 on 7 October 2026. It offers a promise-based API that copies KafkaJS's shape, so KafkaJS tutorials mostly carry over. Configuration moves into a `kafkaJS: { ... }` block, and a few options move from individual calls to the client's setup.
- **On an Apple silicon Mac**, Confluent's client installs from a ready-made binary for macOS arm64 on Node 18 to 24, so no C or C++ compiler is needed. Node versions newer than 24 have no ready-made binary yet, and npm then tries to compile the code locally.
- **Testcontainers' Kafka module for Node** (`@testcontainers/kafka` 12.2.1) uses Confluent's client in its own tests and documentation examples. It starts `confluentinc/cp-kafka` images, which run in KRaft mode (Kafka without ZooKeeper) by default from version 8.0.0. Either client works against it, since both only need a broker address.

## Comparison

| | KafkaJS | Confluent `@confluentinc/kafka-javascript` |
|---|---|---|
| Latest release | 2.2.4 (27 Feb 2023) | 1.11.0 (7 Oct 2026) |
| Repository activity | Last commit May 2024. Issues and pull requests are still opened, with nobody merging them. "Looking for maintainers" issue open since Aug 2023. | Commits in Nov 2026. Releases every 1–2 months. Commercial support from Confluent. |
| How it works | Pure JavaScript, which speaks the Kafka network protocol itself | A wrapper around librdkafka (a native library written in C) |
| API style | Promise-based (`async`/`await`): `kafka.producer()`, `producer.send()`, `consumer.run({ eachMessage })` | Two APIs: (1) a promise-based API shaped like KafkaJS, under the `KafkaJS` export (the one recommended for new code); (2) an older callback-based API inherited from node-rdkafka |
| Differences in the KafkaJS-shaped API | — | Settings go inside `kafkaJS: { ... }`. `acks`, `compression` and `timeout` are set once on the producer, not on each `send()`. `fromBeginning` and `autoCommit` are set on the consumer, not on `subscribe()` or `run()`. Errors are checked with `error.code`. Custom partitioners and assigners are not supported. |
| TypeScript | Hand-written type definitions ship in the package (`types/index.d.ts`) | Type definitions ship in the package (`index.d.ts`, `types/kafkajs.d.ts`). Several type fixes landed in 2026, including one where the `types` path was broken (1.9.1). |
| Installation | `npm install kafkajs`. No native code. Works on any Node 14 or newer. | `npm install @confluentinc/kafka-javascript`. Downloads a ready-made native binary for Linux (x64, arm64), macOS arm64, and Windows x64 on Node 18–24. Otherwise it compiles from source, which needs Python, a C++20 compiler, and librdkafka. |
| Apple silicon | Nothing to do | Ready-made `darwin-arm64` binaries are published for Node 18, 20, 21, 22, 23 and 24. Intel Macs are "best effort". |
| Idempotent producer | `idempotent: true`, marked *Experimental* in the docs | `idempotent: true` (handled by librdkafka). Setting `transactionalId` turns it on automatically. |
| Transactions | `producer.transaction()`, then `send`, `sendOffsets`, `commit` or `abort` | Same calls. A transactional producer cannot send outside a transaction. `sendOffsets` takes the consumer object instead of a consumer group id. |
| Batch consuming (`eachBatch`) | Batches follow what the broker returns | Batches are assembled on the client, with a default of 32 messages (`js.consumer.max.batch.size`). The migration guide contradicts itself on this (see Caveats). |
| Single-node KRaft broker in docker-compose | Works. Kafka 4.0 removed old protocol versions, and the Kafka proposal that did this (KIP-896) lists KafkaJS's versions as unaffected. | Works. librdkafka is kept current with Kafka releases. |
| Testcontainers (`@testcontainers/kafka`) | Works (point it at `getHost()` and `getMappedPort(9093)`), but the module's docs do not use it | It is the client used in the module's own tests and docs |

## Minimal examples

Both examples assume a broker on `localhost:9092` and a topic called `shipments`. They use TypeScript in ECMAScript module form.

### KafkaJS

```ts
import { Kafka } from "kafkajs";

const kafka = new Kafka({ clientId: "api", brokers: ["localhost:9092"] });

// Producer
const producer = kafka.producer({ idempotent: true }); // experimental in KafkaJS
await producer.connect();
await producer.send({
  topic: "shipments",
  messages: [{ key: "shp_1", value: JSON.stringify({ id: "shp_1" }) }],
});
await producer.disconnect();

// Consumer
const consumer = kafka.consumer({ groupId: "emissions-worker" });
await consumer.connect();
await consumer.subscribe({ topic: "shipments", fromBeginning: true });
await consumer.run({
  eachMessage: async ({ partition, message }) => {
    console.log(partition, message.offset, message.value?.toString());
  },
});
```

### Confluent client (KafkaJS-shaped API)

```ts
import { KafkaJS } from "@confluentinc/kafka-javascript";

const kafka = new KafkaJS.Kafka({
  kafkaJS: { clientId: "api", brokers: ["localhost:9092"] },
});

// Producer: per-producer settings live in the kafkaJS block
const producer = kafka.producer({ kafkaJS: { idempotent: true } });
await producer.connect();
await producer.send({
  topic: "shipments",
  messages: [{ key: "shp_1", value: JSON.stringify({ id: "shp_1" }) }],
});
await producer.disconnect();

// Consumer: fromBeginning moves from subscribe() to the consumer's setup
const consumer = kafka.consumer({
  kafkaJS: { groupId: "emissions-worker", fromBeginning: true },
});
await consumer.connect();
await consumer.subscribe({ topic: "shipments" });
await consumer.run({
  eachMessage: async ({ partition, message }) => {
    console.log(partition, message.offset, message.value?.toString());
  },
});
```

Settings that librdkafka understands directly (for example `'linger.ms': 0`) go **outside** the `kafkaJS` block, next to it.

## Caveats

- **Single broker and Kafka's internal topics.** Kafka keeps consumer offsets and transaction state in internal topics, and by default it wants 3 copies of each. On one broker, set the offsets topic and transaction state log replication factors to 1, and the transaction state log's minimum in-sync replicas to 1. For the `apache/kafka` image these are `KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR`, `KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR` and `KAFKA_TRANSACTION_STATE_LOG_MIN_ISR`. Without them, transactions (and sometimes consumer groups) hang or fail with either client. This is a broker setting, not a client one.
- **Advertised listeners.** The address the broker tells clients to use (`KAFKA_ADVERTISED_LISTENERS`) must be reachable from where the client runs: `localhost:9092` from the Mac, the service name from inside docker-compose. This is the most common "connects, then hangs" problem with either client.
- **Images on Apple silicon.** `apache/kafka` (4.3.x, 4.4.0) and `confluentinc/cp-kafka` (8.3.2, the module's default) both publish arm64 images, so neither runs under emulation.
- **Testcontainers image choice.** `KafkaContainer` is built around `confluentinc/cp-kafka`. It turns on KRaft automatically for tag 8.0.0 or newer, and `withKraft()` needs 7.0.0 or newer. The internal port is 9093. If docker-compose uses `apache/kafka`, the tests would run a different image from the local stack. That is harmless for learning, but worth knowing.
- **Node version for Confluent's client.** Ready-made binaries cover Node 18–24 (24 is the current long-term support line). On a newer Node, `npm install` falls back to compiling, which needs Xcode command-line tools and Python. Pin Node 24 in `.nvmrc` to avoid this.
- **Docs disagree on `eachBatch`.** In the Confluent migration guide, the quick-start list says "`eachBatch`'s batch size never exceeds 1". The detailed consumer section says batches default to 32 and can be changed with `js.consumer.max.batch.size`. The detailed section matches later changelogs. Treat the quick-start line as stale.
- **Connect behaviour changed in 1.11.0.** `connect()` now retries temporary connection errors up to `retry.retries` times (default 5) before failing. With a broker that is down, a test now takes longer to fail. Use `retry: { retries: 0 }` in tests that expect a quick failure.
- **Unmerged KafkaJS work.** Pull request #1772 (March 2026) proposes Kafka 4.2 protocol support and a v3.0.0, but nothing has been merged or released. Do not count on it.
- **Third option, out of scope.** `@platformatic/kafka` (pure JavaScript, actively developed since 2025) is mentioned in KafkaJS issue #1753 as another replacement. It was not researched here.
- **Not verified by running code.** These findings come from documentation, source code, release assets and registry metadata. Nothing here was run against a broker on this machine.

## Sources

- KafkaJS repository: https://github.com/tulios/kafkajs (on npm: https://www.npmjs.com/package/kafkajs)
- KafkaJS "Looking for maintainers" issue: https://github.com/tulios/kafkajs/issues/1603
- KafkaJS "KafkaJS status" issue: https://github.com/tulios/kafkajs/issues/1753
- KafkaJS Kafka 4.2 pull request (unmerged): https://github.com/tulios/kafkajs/issues/1772
- KafkaJS producer docs (idempotent marked experimental): https://github.com/tulios/kafkajs/blob/master/docs/Producing.md
- KafkaJS transactions docs: https://github.com/tulios/kafkajs/blob/master/docs/Transactions.md
- Confluent client repository and README (platform support): https://github.com/confluentinc/confluent-kafka-javascript
- Confluent client 1.11.0 release notes and binaries: https://github.com/confluentinc/confluent-kafka-javascript/releases/tag/v1.11.0
- Confluent KafkaJS migration guide: https://github.com/confluentinc/confluent-kafka-javascript/blob/master/MIGRATION.md
- Confluent transactions example: https://github.com/confluentinc/confluent-kafka-javascript/blob/master/examples/kafkajs/eos.js
- Confluent install-from-source instructions: https://github.com/confluentinc/confluent-kafka-javascript/blob/master/INTRODUCTION.md#installation-instructions
- Confluent changelog: https://github.com/confluentinc/confluent-kafka-javascript/blob/master/CHANGELOG.md
- Testcontainers Kafka module docs: https://node.testcontainers.org/modules/kafka/
- Testcontainers Kafka module source (KRaft logic, default image): https://github.com/testcontainers/testcontainers-node/tree/main/packages/modules/kafka
- KIP-896, which removed old protocol versions in Kafka 4.0: https://cwiki.apache.org/confluence/display/KAFKA/KIP-896:+Remove+old+client+protocol+API+versions+in+Kafka+4.0
- Apache Kafka Docker examples: https://github.com/apache/kafka/blob/trunk/docker/examples/README.md
