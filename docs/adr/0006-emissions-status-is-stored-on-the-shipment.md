# ADR 0006: Emissions status is stored on the shipment, and the endpoint answers 200 with it

- **Status:** accepted
- **Date:** 2026-11-16

## Context

From step 5, `POST /shipments` returns before the worker has calculated anything, so for a while a shipment exists without a result. `GET /shipments/:id/emissions` has to say honestly whether the result is not ready, ready, or never going to be ready, and the page has to tell these apart. See [issue #17](https://github.com/amirhossein-ata/freight-emissions-lab/issues/17).

## Options considered

- **Inferred from "no result row yet".** No extra column, but a shipment the worker gave up on looks identical to one still waiting, so the page would poll forever. During a recalculation, which adds a result and never replaces one, the old result would make a shipment look calculated.
- **A stored `emissions_status` on `shipments`** (`pending`, `calculated`, `failed`). One more value to keep consistent with the results, but every situation is explicit.
- **`202 Accepted` while pending.** Meaningful to generic HTTP software, but we have one client, the status code would duplicate the status in the body, and `202` on a `GET` is unusual.

## Decision

`shipments.emissions_status` is `text` with a named `CHECK` for `pending`, `calculated` and `failed`, defaulting to `pending`. The worker writes the result and updates the status in the same transaction, so they cannot disagree.

`GET /shipments/:id/emissions` always answers `200`, with the status in the body as one response schema (a union on `status`):

```json
{ "status": "pending" }
{ "status": "calculated", "results": [ ... ] }
{ "status": "failed" }
```

The worker retries a failing message 3 times, then sets `failed` and logs the error. The page polls while `pending`, and on `failed` stops and shows a plain message with no button. How attempts are counted and what happens to the message afterwards is decided in issue #16.

## Consequences

- The page can always tell "still calculating" from "gave up", so it never polls forever.
- One response schema fits the shared-schema approach of ADR 0005, with a single place to branch.
- The status and the results must change together; the worker's transaction is what guarantees it.
- A retry button is not part of slice 1. It waits for the decision about who can trigger a recalculation.
- Revisit whether a recalculation should put a shipment back to `pending` when the recalculation work is specified.
