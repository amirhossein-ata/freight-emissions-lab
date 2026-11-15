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

## 2026-11-15: Fixed value lists (issue #4)

- **Learned:** three ways to store a fixed list in Postgres: an enum type, `text` with a `CHECK` constraint, or a lookup table. A domain (`CREATE DOMAIN ... AS text CHECK (...)`) is a `CHECK` with a name, reusable across tables like an enum but changed like a constraint.
- **Learned:** an enum value can never be dropped, even when no row uses it (old copies may still sit in index pages). Removing one means a new type and a table rewrite under a lock. A value added with `ALTER TYPE ... ADD VALUE` can't be used in the same transaction, which matters because `node-pg-migrate` wraps each migration in one.
- **Learned:** the question to ask of a list is "what does a value know about itself, and who changes the list?" Enum: closed and ordered. `CHECK`: a label the code branches on. Lookup table: values carry data. And `text` keeps the cheap path to a lookup table open.
- **Confusing:** whether "removal is hard" is enough reason to avoid enums when removals are rare. It isn't on its own. The realistic change is a split (`rail` into `rail_diesel` and `rail_electric`), and a split includes a removal.
- **Interview talking point:** "I keep fixed lists as text with named CHECK constraints, or a domain when shared, and mirror them in a Zod enum with a test that keeps both in step. Enums make adding cheap but splitting and removing expensive, and the changes you actually get are splits."
