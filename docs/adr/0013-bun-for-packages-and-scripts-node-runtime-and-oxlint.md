# ADR 0013: Bun manages packages and runs scripts, Node runs the apps, and Oxlint lints

- **Status:** accepted
- **Date:** 2026-12-01

## Context

The workspace was set up for npm and Node, with ESLint assumed for linting. We want faster, more current tools wherever they add no real risk. Some of our libraries are sensitive to the runtime: the Kafka client wraps a native library and is pinned to Node 24 ([ADR 0007](0007-confluent-kafka-client.md)), and the test setup relies on Testcontainers ([ADR 0010](0010-integration-tests-use-one-container-and-a-database-per-file.md)). The coding standards ([`docs/coding-standards.md`](../coding-standards.md)) also need a linter that can run custom rules.

## Options considered

How far to use Bun:
- **Package manager and script runner only.** `bun install`, Bun workspaces and `bun run` are much faster than npm, and the apps still run on Node, so no library has to work on a new runtime.
- **Bun as the runtime too.** Faster start-up and built-in TypeScript, but the native Kafka client, Testcontainers and `@grpc/grpc-js` would each need to be proven on Bun first.
- **Everything, including `bun test` instead of Vitest.** One tool for all of it, but the test-database setup would need reworking, and Bun's test runner has fewer of the features we rely on.

Which linter:
- **ESLint.** The long-standing standard with the largest plugin ecosystem, but slow, with a heavy configuration.
- **Biome.** Rust, very fast, formats and lints in one tool. Custom rules are GritQL patterns.
- **Oxlint.** Rust, very fast, reimplements ESLint's rules. Custom rules are JavaScript plugins with an ESLint-style API.

## Decision

Bun is the package manager and script runner: `bun install`, Bun workspaces, `bun run` for scripts, and a `bun.lock` in the repo. Node 24 runs every app and Vitest runs the tests, as before. Oxlint is the linter, with the repo's own rules from the coding standards written as an Oxlint JavaScript plugin. Prefer Bun for any further tool where it adds no risk.

## Consequences

- Installs and scripts get faster with no change to how the apps behave at runtime.
- Two tools are involved in running things: Bun starts scripts, Node runs the code. A script that needs Node explicitly must say so.
- Oxlint's JavaScript plugins are newer than ESLint's ecosystem; check their status when the lint setup is built, and fall back to Biome or ESLint for a rule Oxlint can't express.
- Issue #23 (workspace scaffold) uses Bun instead of npm.
- Revisit Bun as the runtime once the Kafka client, Testcontainers and gRPC are known to work on it.
