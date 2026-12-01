# ADR 0016: Lefthook runs lint and related tests before each commit

- **Status:** accepted
- **Date:** 2026-12-01

## Context

Lint errors and broken tests should be caught on the machine that made them, not later in a pipeline. Both the learner and Claude commit to this repo, and the learner writes most of the code. A check before each commit has to be fast, or people start skipping it.

## Options considered

- **A Git pre-commit hook, managed by Lefthook.** Runs on every commit, whoever makes it. Lefthook is a single binary, runs jobs in parallel, passes only the staged files, and installs itself from `bun install`. Husky with lint-staged does the same in two packages.
- **A Claude Code hook only.** A `.claude/settings.json` hook that runs when Claude calls `git commit`. The learner's own commits skip it, which is most commits.
- **Both.** The Git hook for everyone, plus a Claude hook that also lints a file right after Claude edits it. Earlier feedback for Claude, but two places to keep in step.

## Decision

Lefthook runs a `pre-commit` hook with two parallel jobs on the staged `.ts` and `.js` files: Oxlint, and `vitest related`, which runs only the tests that import a changed file. `bun install` installs the hook through the `prepare` script.

## Consequences

- Every commit, from the learner or from Claude, is linted and runs its related tests, usually in under a second.
- The full test suite and `bun run build` (type checking) still have to be run by hand or in a pipeline: the hook checks only what changed.
- `git commit --no-verify` skips the hook. Use it rarely, and say why.
- Once integration tests start Postgres in a container (ADR 0010), related tests get slower; revisit then.
