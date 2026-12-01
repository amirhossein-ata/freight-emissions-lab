import { describe, it } from "vitest"
import { RuleTester } from "oxlint/plugins-dev"
import plugin from "./plugin.ts"

RuleTester.describe = describe
RuleTester.it = it

const ruleTester = new RuleTester()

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
