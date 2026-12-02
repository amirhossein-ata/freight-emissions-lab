# ADR 0004: One Zod schema per route through the Fastify type provider, and one error shape

- **Status:** accepted
- **Date:** 2026-11-16

## Context

Each route needs its request and response shape in three places: validation, handler types, and the Swagger document. Written by hand, these drift apart. Our rules also include ones that plain JSON schema cannot express, such as "each leg starts where the previous one ended". The web app also needs one predictable error body, with the field that is wrong, so a form can show the message next to the right input. See [issue #10](https://github.com/amirhossein-ata/freight-emissions-lab/issues/10) and the research in [issue #9](https://github.com/amirhossein-ata/freight-emissions-lab/issues/9).

## Options considered

- **Zod type provider** (`@fastify/type-provider-zod`, the official fork of `fastify-type-provider-zod`; same API). Zod validates, handler types are inferred, `jsonSchemaTransform` feeds `@fastify/swagger`. Keeps every refinement. Widely used.
- **`fastify-zod-openapi`.** The same idea with richer OpenAPI metadata through `.meta()`. Better documentation, but a smaller user base, a single maintainer, and a version pinned to its parent library. Our main reader is our own web app, so the richer documentation is not worth it.
- **Plain `z.toJSONSchema()`.** No extra package, but Ajv validates instead of Zod. Refinements are silently skipped, so a request with disconnected legs would pass validation. Handler types are written by hand.

For error bodies:

- **RFC 9457 problem details** (`type`, `title`, `status`, `detail`, `instance`, plus our own list of field errors). A standard, but only our own web app calls this API, so a shared format gains little and costs a URI as an error code.
- **Our own simple shape.** The same field-error list, with plain names.

## Decision

Every route defines its request and response once as Zod schemas, through `@fastify/type-provider-zod`. Zod is the only validator, and Swagger is generated from the same schemas.

Every error response, whatever the status, has this shape:

```json
{
  "code": "validation_failed",
  "message": "The request has 2 problems.",
  "request_id": "req-1a2b3c",
  "all_error": [
    { "path": "weight_kilogram", "code": "too_small", "message": "Must be greater than 0" },
    { "path": "all_leg.0.origin_code", "code": "unknown_location_code", "message": "No location with code NLXXX" }
  ]
}
```

- `code` is a stable string for the kind of failure; the status alone cannot tell two 422s apart. `message` is a sentence the web page can show on its own when it has no field to attach it to.
- `all_error` is present only for failures about fields. `path` uses dots and list positions, as Zod does (`all_leg.0.origin_code`). All problems are collected and returned together: Zod's own issues, plus the unknown location codes the handler gathers.
- Not found and server errors use the same shape without `all_error`. A server error returns only a generic `message`, never internals.
- `request_id` is the id Fastify already gives each request. It ties a response to its log line.

**What we return is deliberately smaller than what we log.** The log line for a failed request carries everything useful for monitoring: the request id, route, status, the full list of Zod issues, the database error code, the stack trace for server errors, and the identifiers involved. The response never trims what we log; it only chooses what the web app needs.

## Consequences

- One schema change updates validation, handler types and the documentation together.
- The web app writes one error parser and can place field errors by `path`.
- Rules that need the database, such as unknown location codes, run in the handler after validation and join the same `all_error` list.
- Server error details cannot leak to clients, and support can find the full detail from the `request_id` a user reports.
- A custom error shape gets no help from tools that understand RFC 9457. Revisit if the API gains outside consumers.
- Revisit if the official type provider stops tracking Zod or Fastify releases.
