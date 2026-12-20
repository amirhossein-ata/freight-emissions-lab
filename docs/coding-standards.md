# Coding standards

These rules apply everywhere a name or a branch appears: TypeScript, SQL, Zod schemas, JSON fields, URLs, Kafka topics, GraphQL, ADRs, issues and other docs. Where a tool can check a rule, Oxlint enforces it (ADR 0013); the rest is checked in review.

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

As in `CLAUDE.md`: `tank_to_wheel`, not `ttw`; `tonne_kilometre`, not `tkm`. Units are spelled out too: `weight_kilogram`, not `weight_kg`; `distance_kilometre`, not `distance_km`; `gram_per_tonne_kilometre`, not `g_per_tonne_km`. Keep only abbreviations that are the normal name of a thing (SQL, CO2e, gRPC, API).

### 4. Functions start with a verb, from this list when one fits

Every function name starts with a verb. Pick one from this list whenever one fits, using it in the meaning given here, so the same kind of function always gets the same verb. The list is not closed: when no verb fits, a new one is fine. Add it to this table with its one meaning in the same change, so it gets reused instead of reinvented. A custom rule in this repo's Oxlint plugin warns, without failing, when a name starts with a verb that isn't in the table.

| Verb | Meaning | Example |
|---|---|---|
| `get` | Return something that must exist; missing is an error | `getShipment` |
| `find` | Look for something that may not exist; returns it or nothing (so the name ends in `OrNull` or `OrUndefined`, rule 8) | `findLocationByCodeOrNull` |
| `filter` | Keep the part of a list that matches | `filterCurrentResult` |
| `calculate` | Compute a number with a formula, no side effects | `calculateEmission`, `calculateDistance` |
| `determine` | Choose one answer by rules | `determineEmissionFactor` |
| `generate` | Produce a new value, such as an id | `generateEventId` |
| `build` | Assemble an object from parts | `buildShipmentResponse` |
| `parse` | Turn unknown input into a checked, typed value | `parseShipmentRequest` |
| `format` | Turn a value into text for people | `formatKilogram` |
| `convert` | Turn a value into the same thing in another form or unit | `convertToCamelCase` |
| `validate` | Check a value and return its problems | `validateLegChain` |
| `create` | Write something new | `createShipment` |
| `update` | Change something that exists | `updateEmissionsStatus` |
| `delete` | Remove something | `deletePublishedOutboxRow` |
| `publish` | Send an event to Kafka | `publishShipmentEvent` |
| `send` | Write a response back to the caller | `sendShipmentError` |
| `handle` | Entry point for a request or an event | `handleShipmentCreated` |
| `run` | Execute a command or a query for its effect, returning nothing | `runAdministrationQuery` |
| `start` | Begin a process or service that keeps running until stopped | `startDatabaseContainer` |
| `stop` | End a process or service that `start` began | `stopDatabaseContainer` |
| `report` | Tell a tool about a problem it should show, such as a lint error | `reportIfNotLast` |
| `throw` | Raise an error and never return | `throwValueUnhandled` |
| `wait` | Pause until a condition holds, such as a lock becoming free | `waitForRelayLock` |
| `request` | Ask for work to run soon, without running it now | `requestSend` |
| `consume` | Read events from Kafka | `consumeShipmentEvent` |
| `watch` | Subscribe to a stream of events, such as a pool's errors | `watchPoolError` |
| `is`, `has` | Answer yes or no | `isAllowed`, `hasPrimaryCode` |

React components (`ShipmentPage`) and React hooks (`useShipment`) follow React's own naming and are exempt.

## Control flow

### 5. No ternaries

Use `if`/`else` instead of `condition ? a : b`. Enforced by Oxlint's `no-ternary`.

```ts
// Not allowed
const label = isPending ? "Calculating" : "Done"

// Allowed
function determineLabel(isPending: boolean): string {
  if (isPending) {
    return "Calculating"
  } else {
    return "Done"
  }
}
```

### 6. Every `if` has an `else`

An `if` without an `else` is not allowed, including guard clauses. An `else if` chain ends with a final `else`. Enforced by a small custom rule in this repo's Oxlint plugin.

### 7. Nothing follows an `if`/`else` in the same block

An `if`/`else` is the last statement of its block. Logic that would come after it goes inside the branches, or into its own function that each branch calls. Enforced by the same custom rule.

```ts
// Not allowed
if (isValid) {
  createShipment()
} else {
  handleRejection()
}
publishShipmentEvent()

// Allowed
function handleRequest(isValid: boolean) {
  if (isValid) {
    return createAndPublishShipment()
  } else {
    return handleRejection()
  }
}
```

## Return values

### 8. A function that can return `null` or `undefined` says so in its name

When a function can return `null`, its name ends in `OrNull`. When it can return `undefined`, its name ends in `OrUndefined`. When it can return both, it ends in `OrNullOrUndefined`. The caller sees from the name alone that it has to handle the missing case.

```ts
// Not allowed
function findShipment(id: string): Shipment | null { ... }

// Allowed
function findShipmentOrNull(id: string): Shipment | null { ... }
async function findLocationByCodeOrUndefined(code: string): Promise<Location | undefined> { ... }
```

Enforced by a custom rule in this repo's Oxlint plugin. The linter has no type information, so it checks what it can see: a return type that includes `null` or `undefined` (also inside `Promise<...>`), or, without a return type, a `return null` or `return undefined`. A function that returns nothing (`void`) is not affected.

## Conditions, names and types, added Dec 5 2026

### 9. No negations

Write every condition positively: no `!`, no `!==` or `!=`, and no comparison with `false`. Turn the condition around and swap the branches, or name a helper after the positive case. Enforced by the custom rule `freight/no-negation`. Applies to TypeScript; migrations that already ran keep their SQL.

```ts
// Not allowed
if (location !== undefined) { ... } else { ... }
if (!isValid) { ... } else { ... }
if (isReady === false) { ... } else { ... }

// Allowed
if (location === undefined) { ... } else { ... }
if (isValid) { ... } else { ... }
allInput.every(isValidQuantity)
```

A TypeScript non-null assertion (`value!`) is not a negation and is not affected.

### 10. Names go from big to small

A name starts with the main thing and then adds its modifiers: `userActive`, not `activeUser`. This holds for variables, constants, types and error codes. Function names still start with their verb (rule 4), followed by the thing, big to small.

| Write | Not |
|---|---|
| `legPrevious` | `previousLeg` |
| `weightKilogramMaximum` | `maximumWeightKilogram` |
| `findAllEmissionFactorCurrent` | `findAllCurrentEmissionFactor` |
| `LegLocated` | `LocatedLeg` |
| `"reference_duplicate"` | `"duplicate_reference"` |

Checked in review; a linter can't tell a modifier from a noun.

### 11. Type names end in `Type`

Every `type` and `interface` name ends in `Type`, so a reader can tell a type from a value at a glance: `ShipmentResponseType`, `CoordinateType`, `ReferenceDuplicateErrorType`. Classes keep plain names (`Weight`), because a class is also a value. An interface inside `declare module` extends a library's own type and keeps the library's name. Enforced by the custom rule `freight/type-name-suffix`.

## Domain steps, added Dec 8 2026

### 12. A domain step's name says what it decides or writes, and from what

The steps of a domain flow (the functions a flow such as `createShipment` chains) are read more than any other code, so their names are verbose and literal, never clever. Reading the chain alone should tell a newcomer what the flow does. Name what the step decides or writes, and from which input: `validateCustomerExists`, `determineAllLegLocationFromCode`, `validateAllLegEmissionFactorOnShipmentDate`, `createShipmentWithLegAndOutboxEvent`, `getShipmentCreated`. A step that can refuse with a named error is a `validate` or a `determine`, not a `find`.

## Imports, added Dec 8 2026

### 13. No relative imports

Import a file in the same package through its path alias, never with `./` or `../`: `@/database/run-in-transaction.js` in `src`, `@lint/plugin.ts` for the lint plugin. Another package is imported by its name (`@freight-emissions-lab/shared`, `@freight-emissions-lab/database/test-support/test-database`). An import then reads the same from every file, and moving the importing file doesn't break it. Enforced by Oxlint's `no-restricted-imports` rule; see [ADR 0022](adr/0022-path-aliases-instead-of-relative-imports.md).

## Value lists, added Dec 20 2026

### 14. A branch on a value list handles every value, checked by the compiler

When code branches on a value list (a Zod enum, a union of literals such as an emissions status, or a union of objects told apart by one field, such as `ShipmentErrorType` by `type`), it uses a `switch` with one `case` per value and a `default` that calls `throwValueUnhandled(value)` from `packages/shared`. The `default` receives the type `never`, so adding a value to the list makes the build fail at every branch that doesn't handle it yet; if a value from outside the list still arrives at run time, the function throws instead of quietly picking a branch. An `if` on one value with an `else` for "everything else" is not allowed for value lists.

```ts
// Not allowed: a new status would silently take the else branch
if (status === "calculated") {
  return buildEmissionsCalculatedResponse(allRow)
} else {
  return { status }
}

// Allowed
switch (status) {
  case "pending":
    return { status: "pending" }
  case "calculated":
    return buildEmissionsCalculatedResponse(allRow)
  case "failed":
    return { status: "failed" }
  default:
    return throwValueUnhandled(status)
}
```

Checked in review; the linter has no type information to see that a `switch` is on a value list.

## Applying these rules

- New code and docs follow these rules from the start.
- When a rule changes, update the docs and issues that use the old form in the same change.
- The learning log is history and keeps the names used at the time.
