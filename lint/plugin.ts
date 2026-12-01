// This repo's own Oxlint rules, from docs/coding-standards.md (ADR 0013).
// Oxlint loads this file directly; Node strips the types, so there is no build step.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { definePlugin, defineRule } from "@oxlint/plugins"
import type { Context, ESTree } from "@oxlint/plugins"

type Node = ESTree.Node

// Rule 6: every `if` has an `else`. An `else if` is itself an `if`, so a chain
// has to end with a final `else` too.
const ifHasElse = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Every if has an else (coding standards, rule 6)." },
  },
  create(context) {
    return {
      IfStatement(node) {
        if (node.alternate === null) {
          context.report({
            node,
            message: "This if has no else. Add an else branch (coding standards, rule 6).",
          })
        } else {
          return
        }
      },
    }
  },
})

// Rule 7: an `if`/`else` is the last statement of its block.
const nothingAfterIf = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Nothing follows an if/else in the same block (coding standards, rule 7)." },
  },
  create(context) {
    return {
      IfStatement(node) {
        const allSibling = findAllSiblingStatement(node)
        if (allSibling === null) {
          return
        } else {
          return reportIfNotLast(context, node, allSibling)
        }
      },
    }
  },
})

// Rule 4: functions start with a verb from the list. A verb not on the list
// only warns, because the list is open: add the verb to the table instead.
const allListedVerb = findAllListedVerb()

const functionNameVerb = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Function names start with a listed verb (coding standards, rule 4)." },
  },
  create(context) {
    return {
      FunctionDeclaration(node) {
        if (node.id === null) {
          return
        } else {
          return reportIfVerbNotListed(context, node.id, node.id.name)
        }
      },
      VariableDeclarator(node) {
        if (node.id.type === "Identifier" && isFunctionExpression(node.init)) {
          return reportIfVerbNotListed(context, node.id, node.id.name)
        } else {
          return
        }
      },
      MethodDefinition(node) {
        if (node.kind === "method" && node.key.type === "Identifier") {
          return reportIfVerbNotListed(context, node.key, node.key.name)
        } else {
          return
        }
      },
    }
  },
})

function findAllSiblingStatement(node: ESTree.IfStatement): readonly Node[] | null {
  const parent = node.parent
  if (parent.type === "BlockStatement" || parent.type === "Program" || parent.type === "StaticBlock") {
    return parent.body
  } else if (parent.type === "SwitchCase") {
    return parent.consequent
  } else {
    // The if is an `else if`, or the single body of a loop or label.
    return null
  }
}

function reportIfNotLast(context: Context, node: ESTree.IfStatement, allSibling: readonly Node[]): void {
  if (allSibling.at(-1) === node) {
    return
  } else {
    context.report({
      node,
      message:
        "Something follows this if/else in the same block. Move it into the branches, " +
        "or into a function each branch calls (coding standards, rule 7).",
    })
  }
}

function isFunctionExpression(node: Node | null): boolean {
  if (node === null) {
    return false
  } else {
    return node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression"
  }
}

function reportIfVerbNotListed(context: Context, node: Node, name: string): void {
  const verb = determineFirstWord(name)
  if (verb === null || allListedVerb.has(verb)) {
    return
  } else {
    context.report({
      node,
      message:
        `"${name}" starts with "${verb}", which is not in the verb list. Use a listed verb, ` +
        "or add this one with its meaning to docs/coding-standards.md (coding standards, rule 4).",
    })
  }
}

// The first lowercase word of a camelCase name. Returns null for names the rule
// skips: PascalCase React components and React hooks (`useShipment`).
function determineFirstWord(name: string): string | null {
  const firstWord = /^[a-z]+/.exec(name)
  if (firstWord === null) {
    return null
  } else if (/^use[A-Z]/.test(name)) {
    return null
  } else {
    return firstWord[0]
  }
}

// The verb table in docs/coding-standards.md is the single list: adding a row
// there is all it takes to teach this rule a new verb.
function findAllListedVerb(): Set<string> {
  const standard = readFileSync(join(import.meta.dirname, "..", "docs", "coding-standards.md"), "utf8")
  const allVerb = new Set<string>()
  for (const line of standard.split("\n")) {
    const firstCell = /^\| (`[a-z]+`(?:, `[a-z]+`)*) \|/.exec(line)
    if (firstCell === null) {
      continue
    } else {
      for (const verb of firstCell[1]?.matchAll(/`([a-z]+)`/g) ?? []) {
        allVerb.add(verb[1] ?? "")
      }
    }
  }
  return allVerb
}

export default definePlugin({
  meta: { name: "freight" },
  rules: {
    "if-has-else": ifHasElse,
    "nothing-after-if": nothingAfterIf,
    "function-name-verb": functionNameVerb,
  },
})
