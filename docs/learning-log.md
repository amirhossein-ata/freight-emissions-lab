# Learning log

At the end of each session, add 3–5 bullets: what I learned, what confused me, and one interview talking point.

## 2026-11-15: Setup

- Set up the repo, `CLAUDE.md`, and the docs structure. Layer 1 is next.

## 2026-11-15: Planning and the shipment model

- **Learned:** build in vertical slices: one flow end to end (create a shipment, see its emissions) before widening. Each technology arrives on the slice whose flow needs it.
- **Learned:** where a rule lives. Declarative rules (`NOT NULL`, `CHECK`, foreign keys, `UNIQUE`) go in the database and are mirrored in Zod for friendly errors; rules across rows live in code. Triggers are for mechanical work on every write, or invariants with several writers.
- **Learned:** allocation. A default factor in grams per tonne-km already shares a vehicle's emissions across its cargo, which is why "my weight × distance × factor" is legitimate on a shared ship.
- **Confusing:** when a trigger is the right tool versus hidden logic. The question to ask: how many doors are there into this data?
- **Interview talking point:** "Constraints for invariants, Zod for the user, triggers only when there's more than one door. And I'd evolve the schema later with an expand-and-contract migration rather than over-model up front."
