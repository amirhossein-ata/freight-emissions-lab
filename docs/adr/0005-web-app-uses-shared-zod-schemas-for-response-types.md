# ADR 0005: The web app gets response types from shared Zod schemas and checks responses at runtime

- **Status:** accepted
- **Date:** 2026-11-16

## Context

The web page calls the REST API. TypeScript types vanish at runtime, so they are a promise about a response, not a check. We needed to decide where the page gets that promise, and what it does when the promise is broken (for example an old web bundle in a browser meets a newer API). See [issue #20](https://github.com/amirhossein-ata/freight-emissions-lab/issues/20) and [ADR 0004](0004-zod-type-provider-and-one-error-shape.md).

## Options considered

- **Shared Zod schemas from `packages/shared`.** The API and the page import the same schemas. Renaming a field breaks the page's build immediately. The page can also parse responses at runtime with the same schema. Cost: the web bundle includes Zod, and the schema package becomes a contract both apps depend on.
- **Types generated from the OpenAPI document** (for example `openapi-typescript`). The build fails only after someone regenerates the types, which is an easy step to forget, and a runtime check needs a second tool.
- **Hand-written types in the web app.** Nothing fails when the API changes: `response.emissions_kilogram` is silently `undefined` and a user finds out first.

## Decision

Response schemas live in `packages/shared` as Zod schemas. Both apps infer their types from them, and the API serialises responses through the same schemas.

The web data layer runs `safeParse` on every response. A failure is reported to monitoring and never thrown at the user. The page renders what it can, and a field that fails to parse shows as "unknown", never as a raw or default value, because in a reporting product a wrong-looking number is worse than a missing one. If a root-level field fails, the data layer returns nothing for that part and the page handles the empty case.

## Consequences

- A renamed or removed field fails the web build, so most breakage never ships.
- Version skew between a deployed web bundle and a newer API is caught at runtime and shows up in monitoring.
- A garbled emissions figure can never be mistaken for a real one, and never shows as `0`.
- The shared package is a contract: a change to it is a change to both apps.
- Revisit if the API gains outside consumers who need generated clients; the OpenAPI document is still published, so that stays possible.
