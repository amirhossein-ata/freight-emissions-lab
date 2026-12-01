# ADR 0017: GitHub Actions runs the check pipeline

- **Status:** proposed
- **Date:** 2026-12-01

## Context

Every pull request now ends with "the pipeline is green" in its checklist (`.github/pull_request_template.md`), so something has to run lint, build and tests on each pull request. The repo lives on GitHub, `main` and `develop` are protected, and changes arrive only through pull requests.

## Options considered

- GitHub Actions: built into GitHub, free for this repo's size, results show on the pull request, and it can later be a required check for merging. Ties the pipeline to GitHub.
- An external service (CircleCI, Buildkite): more features for large builds, but one more account and integration for a one-person learning project.
- No pipeline, run checks locally: nothing to set up, but nothing stops a red change from being merged.

## Decision

One GitHub Actions workflow, `.github/workflows/check.yml`, runs `bun install --frozen-lockfile`, `bun run lint`, `bun run build` and `bun run test` on every pull request and on pushes to `main` and `develop`.

## Consequences

- Each pull request shows a pass or fail result, and the checklist line has something real behind it.
- Once it has run once, the check can be made required in the branch protection for `main` and `develop`.
- Integration tests that use Testcontainers (ADR 0010) will need Docker, which GitHub's Ubuntu runners have. Kubernetes checks (slice 4) would be added as a separate job later.
- The Lefthook pre-commit hook (ADR 0016) catches problems early on the developer's machine but can be skipped with `--no-verify`. The pipeline runs the full set on every pull request, so it is the check that counts.
