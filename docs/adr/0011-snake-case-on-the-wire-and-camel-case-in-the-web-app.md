# ADR 0011: Field names are snake_case on the wire, and the web app renames them to camelCase

- **Status:** accepted
- **Date:** 2026-12-01

## Context

Database columns are snake_case (`weight_kilogram`, `shipment_date`), and the error shape in [ADR 0004](0004-zod-type-provider-and-one-error-shape.md) already uses `request_id` and field paths like `weight_kilogram`. TypeScript code in the web app is normally camelCase. Somewhere, names either stay the same all the way through or something translates them, and every translation is a place where a rename can be missed. See [issue #27](https://github.com/amirhossein-ata/freight-emissions-lab/issues/27).

## Options considered

- **snake_case everywhere, including in the web app's code.** A SQL row maps to a response with no renaming, but React code reads `shipment.weight_kilogram`, which is unusual in TypeScript.
- **camelCase in the JSON, renamed in the API.** Idiomatic for JavaScript clients, but every query needs `AS "weightKg"` aliases or a mapping function, and request field names differ from the columns they are inserted into.
- **snake_case in the JSON, renamed to camelCase in the web data layer**, either:
  - with **one hand-written Zod `.transform` per schema**: explicit and fully typed, but every field name is written twice; or
  - with **one generic helper** that converts every key and a type that does the same: written once, but the type is tricky and nested lists such as `all_leg` are easy to get wrong.
- **camelCase through automatic conversion of every database row.** Least typing, but it hides the mapping, which is the thing this project is here to see.

## Decision

The API speaks snake_case. The shared schemas in `packages/shared` describe the wire format only and contain no renaming. The web data layer parses each response with the shared schema and then renames it to camelCase with one hand-written `.transform` per schema, so the rest of the web app only sees camelCase. Request bodies are renamed the other way in the same place (Zod 4's `z.codec` defines both directions at once).

## Consequences

- Renaming a field in a shared schema still breaks the web build ([ADR 0005](0005-web-app-uses-shared-zod-schemas-for-response-types.md)), because the transform reads the snake_case name.
- The transform must stay out of the shared schema: the Fastify type provider serialises responses through that schema, so a rename there would make the API send camelCase too. Check this against the installed version.
- Error `path`s stay snake_case (`weight_kilogram`, `all_leg.0.mode`), so the web form keeps one map from wire paths to its own field names to place each message.
- With about three response shapes in slice 1, writing each field twice is cheap. Revisit with the generic helper if the number of schemas makes it repetitive.
- GraphQL in slice 3 is conventionally camelCase, so a second naming decision will come up there.
