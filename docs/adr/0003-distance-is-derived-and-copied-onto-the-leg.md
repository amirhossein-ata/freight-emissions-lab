# ADR 0003: A leg's distance is derived by the API and copied onto the leg

- **Status:** accepted
- **Date:** 2026-11-15

## Context

The emissions formula needs a distance in kilometres for every leg. Whoever supplies it decides how far the result can be trusted, and distances change over time: methods get better, routes shift with the season, and a third-party source may update. Reported emissions must stay reproducible. See [issue #6](https://github.com/amirhossein-ata/freight-emissions-lab/issues/6).

## Options considered

- **The client sends `distance_kilometre`.** The simplest option, but a typo (`1200` instead of `19000`) silently understates emissions, and the API cannot notice.
- **The API derives it from the two locations' coordinates, through one swappable function.** Callers cannot send a wrong distance, and the method can be replaced (slice 2 adds per-mode detour adjustments) without touching callers.
- **A table of precomputed distances between location pairs, refreshed periodically.** Pointless for a straight-line formula, which takes microseconds, and the table grows with the square of the number of locations. It makes sense when distances come from a slow or external source.

## Decision

The API derives a leg's distance with one swappable function, `calculateDistance(origin, destination)`. Slice 1 uses a plain straight-line (great-circle) formula. The result is copied onto the leg (`leg.distance_kilometre`) when the leg is created and is never recalculated. Clients cannot send a distance.

## Consequences

- A shipment keeps the distance it was calculated with, whatever the source or the season, so reported emissions never change after the fact. This holds for any future source, not just ours.
- Changing the method changes only new legs. Recalculating old ones would be a deliberate, separate act.
- A customer holding a measured route distance from a carrier cannot enter it. That belongs to later work on primary data.
- Revisit in slice 2: stored route distances between location pairs, with a source and a "valid from" date (like emission factors), if distances come from a routing service.
