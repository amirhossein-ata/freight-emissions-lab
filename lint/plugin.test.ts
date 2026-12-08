import { describe, it } from "vitest"
import { RuleTester } from "oxlint/plugins-dev"
import plugin from "@lint/plugin.ts"

RuleTester.describe = describe
RuleTester.it = it

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })

function getRule(name: string) {
  const rule = plugin.rules[name]
  if (rule === undefined) {
    throw new Error(`No rule named ${name}`)
  } else {
    return rule
  }
}

ruleTester.run("if-has-else", getRule("if-has-else"), {
  valid: [
    "if (a) { b() } else { c() }",
    "if (a) { b() } else if (c) { d() } else { e() }",
  ],
  invalid: [
    { code: "if (a) { b() }", errors: [{ message: /has no else/ }] },
    { code: "if (a) { b() } else if (c) { d() }", errors: [{ message: /has no else/ }] },
  ],
})

ruleTester.run("nothing-after-if", getRule("nothing-after-if"), {
  valid: [
    "function f() { a(); if (b) { c() } else { d() } }",
    "for (const a of b) { if (a) { c() } else { d() } }",
    "switch (a) { case 1: if (b) { c() } else { d() } }",
  ],
  invalid: [
    {
      code: "function f() { if (b) { c() } else { d() } e() }",
      errors: [{ message: /Something follows this if\/else/ }],
    },
    {
      code: "if (b) { c() } else { d() }\nexport const e = 1",
      errors: [{ message: /Something follows this if\/else/ }],
    },
  ],
})

ruleTester.run("function-name-verb", getRule("function-name-verb"), {
  valid: [
    "function getShipment() {}",
    "const calculateEmission = () => 1",
    "class Repository { findLocationByCode() {} }",
    "function isAllowed() {}",
    "function ShipmentPage() {}",
    "function useShipment() {}",
    "const fetchLimit = 3",
  ],
  invalid: [
    { code: "function fetchShipment() {}", errors: [{ message: /"fetch", which is not in the verb list/ }] },
    { code: "const saveLeg = function () {}", errors: [{ message: /"save"/ }] },
    { code: "class Repository { loadAll() {} }", errors: [{ message: /"load"/ }] },
  ],
})

ruleTester.run("nullable-return-name", getRule("nullable-return-name"), {
  valid: [
    "function findShipmentOrNull(): Shipment | null { return null }",
    "function findShipmentOrUndefined(): Shipment | undefined { return undefined }",
    "function findShipmentOrNullOrUndefined(): Shipment | null | undefined { return null }",
    "async function findShipmentOrNull(): Promise<Shipment | null> { return null }",
    "function findShipmentOrNull(a) { if (a) { return a } else { return null } }",
    "const findLegOrUndefined = () => undefined",
    "function getShipment(): Shipment { return shipment }",
    "function handleRequest(): void { return }",
    "function getAllLeg() { return [1].map(function () { return null }) }",
    "class Repository { findLegOrNull(): Leg | null { return null } }",
  ],
  invalid: [
    {
      code: "function findShipment(): Shipment | null { return shipment }",
      errors: [{ message: /"findShipment" can return null, so its name ends in "OrNull"/ }],
    },
    {
      code: "async function findShipment(): Promise<Shipment | undefined> { return shipment }",
      errors: [{ message: /ends in "OrUndefined"/ }],
    },
    {
      code: "function findShipment(): Shipment | null | undefined { return shipment }",
      errors: [{ message: /ends in "OrNullOrUndefined"/ }],
    },
    {
      code: "function findShipment(a) { if (a) { return a } else { return null } }",
      errors: [{ message: /ends in "OrNull"/ }],
    },
    { code: "const findLeg = () => undefined", errors: [{ message: /ends in "OrUndefined"/ }] },
    {
      code: "class Repository { findLeg(): Leg | null { return leg } }",
      errors: [{ message: /ends in "OrNull"/ }],
    },
  ],
})

ruleTester.run("no-negation", getRule("no-negation"), {
  valid: [
    "if (a === b) { c() } else { d() }",
    "if (isReady) { c() } else { d() }",
    "if (a === true) { c() } else { d() }",
    "const value = a!.b",
  ],
  invalid: [
    { code: "if (!isReady) { c() } else { d() }", errors: [{ message: /Avoid `!`/ }] },
    { code: "if (a !== b) { c() } else { d() }", errors: [{ message: /Avoid `!==`/ }] },
    { code: "if (a != b) { c() } else { d() }", errors: [{ message: /Avoid `!=`/ }] },
    { code: "if (isReady === false) { c() } else { d() }", errors: [{ message: /comparing with `false`/ }] },
    { code: "const ok = false == isReady", errors: [{ message: /comparing with `false`/ }] },
  ],
})

ruleTester.run("type-name-suffix", getRule("type-name-suffix"), {
  valid: [
    "type ShipmentType = { id: string }",
    "interface LegType { id: string }",
    'declare module "vitest" { export interface ProvidedContext { a: string } }',
  ],
  invalid: [
    { code: "type Shipment = { id: string }", errors: [{ message: /ShipmentType/ }] },
    { code: "interface Leg { id: string }", errors: [{ message: /LegType/ }] },
  ],
})
