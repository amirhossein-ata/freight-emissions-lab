# ADR 0022: Path aliases instead of relative imports

- **Status:** accepted
- **Date:** 2026-12-08

## Context

Files imported each other with relative paths such as `../database/run-in-transaction.js` and `../src/server.ts`. In review (PR 56, issue #29) Amirhossein asked to stop using relative imports and to fix it structurally: the same file was imported with a different path from every folder, and moving a file broke the imports inside it.

Any fix has to work with the existing tools: `tsc --build` compiles into `dist/` and Node runs the compiled JavaScript (ADR 0015), Vitest runs the TypeScript directly, and Oxlint checks the rules.

## Options considered

- **Node subpath imports (`#api/...`):** each package maps `#api/*` to `dist/*` in its package.json, with a "source" condition that points tests and the type checker at `src/*`. Node, TypeScript and Vitest all understand it, so there is no extra tool; the `#` prefix is less familiar, and the package.json mapping needs conditions.
- **TypeScript paths (`@/...`):** each package maps `@/*` to `src/*` in its tsconfig.json. The most familiar style in TypeScript projects. `tsc` checks types with it but leaves `@/...` in the compiled JavaScript, which Node can't resolve, so a rewrite step runs after the build.
- **Import by package name (`@freight-emissions-lab/api/...`):** each package exports its internal files and imports itself by name. No extra tool, but long import paths, and every internal file becomes part of the package's public interface.

## Decision

Use TypeScript paths. Each package maps `@/*` to its own `src/*`; the database test helpers are imported by package name (`@freight-emissions-lab/database/test-support/test-database`) and the lint plugin is `@lint/*`. After `tsc --build`, `tsc-alias` rewrites the aliases in `dist/` into relative paths. Vitest resolves them with Vite's built-in `resolve.tsconfigPaths`. Oxlint's `no-restricted-imports` rule bans `./` and `../` imports.

## Consequences

- An import reads the same from every file, and moving the importing file doesn't break its imports.
- `bun run build` is now two steps (`tsc --build`, then `tsc-alias` once per package). Running `tsc --build` alone leaves `dist/` that Node can't run; a new package needs its own `tsc-alias` call in the root build script.
- Vite finds aliases in the tsconfig.json nearest to a file. Test folders that aren't in a package's tsconfig.json need their own (`packages/shared/test/tsconfig.json`) or a reference from the root one (`tsconfig.tooling.json`). As a side effect, the shared package's tests are now type-checked by the build.
- Every package uses `@/` for itself, so a tsconfig that includes the source of two packages can't map `@/` to both. Today only `tsconfig.tooling.json` includes source, and only the API's.
- Revisit Node subpath imports if `tsc-alias` stops being maintained or TypeScript starts rewriting paths itself.
