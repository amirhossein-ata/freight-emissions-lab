# Coding standards

These rules apply everywhere a name or a branch appears: TypeScript, SQL, Zod schemas, JSON fields, URLs, Kafka topics, GraphQL, ADRs, issues and other docs. Where a tool can check a rule, lint enforces it; the rest is checked in review.

## Naming

### 1. No plurals in names

Every name is singular. A collection is named `all_<thing>` in snake_case and `allThing` in camelCase. A count is `<thing>_count`.

| Kind | Write | Not |
|---|---|---|
| Table | `shipment`, `leg`, `emission_result` | `shipments`, `legs`, `emission_results` |
| JSON list | `"all_leg": [...]`, `"all_error": [...]` | `"legs"`, `"errors"` |
| TypeScript list | `const allLeg = ...` | `const legs = ...` |
| Count | `attempt_count` | `attempts` |
| URL | `/customer/:customer_id/shipment/:id` | `/customers/:customer_id/shipments/:id` |
| Kafka topic | `shipment-event` | `shipment-events` |
| Permission | `shipment.create` | `shipments.create` |

Exceptions, where the name isn't ours to choose:
- Names set by a library, a protocol or a tool, such as a library's `retries` option or an HTTP header.
- The standard workspace folders `apps/`, `packages/` and `docs/`.
- **"emissions"** is the domain's word for an amount, like "data", not a plural of something countable, so `emissions_status` and `/emissions` keep it.

Ordinary English sentences in docs stay ordinary English ("a shipment has one or more legs"). The rule is about names.

### 2. Case

- snake_case for SQL, JSON fields, and everything else on the wire.
- camelCase for TypeScript variables and functions; PascalCase for TypeScript types.
- The web data layer renames wire names to camelCase in one place ([ADR 0011](adr/0011-snake-case-on-the-wire-and-camel-case-in-the-web-app.md)).

### 3. Plain words over abbreviations

As in `CLAUDE.md`: `tank_to_wheel`, not `ttw`; `tonne_km`, not `tkm`.

## Control flow

### 4. No ternaries

Use `if`/`else` instead of `condition ? a : b`. Enforced by ESLint's `no-ternary`.

```ts
// Not allowed
const label = isPending ? "Calculating" : "Done"

// Allowed
function labelFor(isPending: boolean): string {
  if (isPending) {
    return "Calculating"
  } else {
    return "Done"
  }
}
```

### 5. Every `if` has an `else`

An `if` without an `else` is not allowed, including guard clauses. An `else if` chain ends with a final `else`. Enforced by a small custom ESLint rule in this repo.

### 6. Nothing follows an `if`/`else` in the same block

An `if`/`else` is the last statement of its block. Logic that would come after it goes inside the branches, or into its own function that each branch calls. Enforced by the same custom ESLint rule.

```ts
// Not allowed
if (isValid) {
  save()
} else {
  report()
}
notify()

// Allowed
function handle(isValid: boolean) {
  if (isValid) {
    return saveAndNotify()
  } else {
    return reportAndNotify()
  }
}
```

## Applying these rules

- New code and docs follow these rules from the start.
- When a rule changes, update the docs and issues that use the old form in the same change.
- The learning log is history and keeps the names used at the time.
