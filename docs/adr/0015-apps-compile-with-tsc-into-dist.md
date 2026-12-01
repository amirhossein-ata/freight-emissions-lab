# ADR 0015: Apps compile with tsc into dist/, using project references

- **Status:** accepted
- **Date:** 2026-12-01

## Context

Node 24 runs the apps ([ADR 0007](0007-confluent-kafka-client.md), [ADR 0013](0013-bun-for-packages-and-scripts-node-runtime-and-oxlint.md)), and the code is TypeScript. Something has to turn the TypeScript into JavaScript Node can run. `apps/api` imports `packages/shared`, so the workspace also needs a build order.

## Options considered

- **Node's built-in type stripping.** `node src/main.ts` runs with no build step and no extra tool. But it can't handle TypeScript features that produce JavaScript (`enum`, `namespace`, constructor parameter properties), imports must end in `.ts`, and it is newer than what most teams run.
- **The tsx loader.** All TypeScript works, with a good watch mode, but it adds a tool between Node and the code, and production still needs a build or the loader.
- **Compile with `tsc` into `dist/`.** The setup most teams use: production runs plain JavaScript, all TypeScript works, and the build fails on a type error. It adds a build step, a `dist/` folder, and a build stage in the Dockerfiles (slice 4).

## Decision

Each app and package compiles with `tsc --build` from `src/` into its own `dist/`, and Node runs `dist/main.js`. The root `tsconfig.json` lists every app and package as a project reference, so one `bun run build` checks types and compiles everything in dependency order. Packages export their compiled `dist/` code. Repo tooling that other tools load as TypeScript (the Oxlint plugin, the Vitest config) is type-checked by the same build but never compiled (`tsconfig.tooling.json`).

## Consequences

- Production and local runs execute the same compiled JavaScript.
- Type errors stop the build, so there is no separate type-check step.
- Code that imports a package needs that package built first; `tsc --build` handles the order.
- The edit loop needs `tsc --build --watch` next to `node --watch`; set this up when `apps/api` gets its first server code.
- Revisit Node's type stripping once it is common in production setups.
