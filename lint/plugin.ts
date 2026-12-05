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
        const allSibling = findAllSiblingStatementOrNull(node)
        if (allSibling === null) {
          return
        } else {
          return reportIfNotLast(context, node, allSibling)
        }
      },
    }
  },
})

// Rule 9: conditions are written positively. No `!`, `!==` or `!=`, and no
// comparison with `false`: turn the condition around and swap the branches.
const noNegation = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "No negations in conditions (coding standards, rule 9)." },
  },
  create(context) {
    return {
      UnaryExpression(node) {
        if (node.operator === "!") {
          context.report({ node, message: "Avoid `!`. Write the positive condition and swap the branches (coding standards, rule 9)." })
        } else {
          return
        }
      },
      BinaryExpression(node) {
        if (node.operator === "!==" || node.operator === "!=") {
          context.report({
            node,
            message: `Avoid \`${node.operator}\`. Compare with \`===\` and swap the branches (coding standards, rule 9).`,
          })
        } else if ((node.operator === "===" || node.operator === "==") && (isFalseLiteral(node.left) || isFalseLiteral(node.right))) {
          context.report({ node, message: "Avoid comparing with `false`. Use the positive condition (coding standards, rule 9)." })
        } else {
          return
        }
      },
    }
  },
})

function isFalseLiteral(node: Node): boolean {
  return node.type === "Literal" && node.raw === "false"
}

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

// Rule 8: a function that can return null or undefined says so in its name.
// Oxlint has no type information, so this reads the return type when there is
// one, and otherwise looks for `return null` and `return undefined`.
type NameNode = Node & { name: string }

type FunctionNode = ESTree.Function | ESTree.ArrowFunctionExpression

type MissingValue = {
  isNull: boolean
  isUndefined: boolean
}

const nullableReturnName = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "A function that can return null or undefined ends its name in OrNull or OrUndefined (coding standards, rule 8).",
    },
  },
  create(context) {
    // One entry per function we are inside, innermost last, collecting what its
    // own return statements give back (not those of functions nested in it).
    const allOpenFunction: MissingValue[] = []
    function handleFunctionStart(): void {
      allOpenFunction.push({ isNull: false, isUndefined: false })
    }
    function handleFunctionEnd(node: FunctionNode): void {
      const fromReturnStatement = allOpenFunction.pop() ?? { isNull: false, isUndefined: false }
      const nameNode = findNameNodeOrNull(node)
      if (nameNode === null) {
        return
      } else {
        return reportIfNameHidesMissingValue(context, nameNode, determineMissingValue(node, fromReturnStatement))
      }
    }
    return {
      FunctionDeclaration: handleFunctionStart,
      FunctionExpression: handleFunctionStart,
      ArrowFunctionExpression: handleFunctionStart,
      "FunctionDeclaration:exit": handleFunctionEnd,
      "FunctionExpression:exit": handleFunctionEnd,
      "ArrowFunctionExpression:exit": handleFunctionEnd,
      ReturnStatement(node) {
        const current = allOpenFunction.at(-1)
        if (current === undefined) {
          return
        } else {
          current.isNull = current.isNull || isNullExpression(node.argument)
          current.isUndefined = current.isUndefined || isUndefinedExpression(node.argument)
        }
      },
    }
  },
})

function findAllSiblingStatementOrNull(node: ESTree.IfStatement): readonly Node[] | null {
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

// The identifier that names a function: its own name, the variable it is
// assigned to, or the class method it is. Returns null for unnamed functions.
function findNameNodeOrNull(node: FunctionNode): NameNode | null {
  if (node.type === "FunctionDeclaration") {
    return node.id ?? findAssignedNameNodeOrNull(node)
  } else {
    return findAssignedNameNodeOrNull(node)
  }
}

function findAssignedNameNodeOrNull(node: FunctionNode): NameNode | null {
  const parent = node.parent
  if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier") {
    return parent.id
  } else if (parent.type === "MethodDefinition" && parent.kind === "method" && parent.key.type === "Identifier") {
    return parent.key
  } else {
    return null
  }
}

function determineMissingValue(node: FunctionNode, fromReturnStatement: MissingValue): MissingValue {
  const returnType = node.returnType ?? null
  if (returnType === null) {
    return determineMissingValueWithoutType(node, fromReturnStatement)
  } else {
    return determineMissingValueInType(returnType.typeAnnotation)
  }
}

function determineMissingValueWithoutType(node: FunctionNode, fromReturnStatement: MissingValue): MissingValue {
  if (node.type === "ArrowFunctionExpression" && node.expression) {
    return {
      isNull: isNullExpression(node.body),
      isUndefined: isUndefinedExpression(node.body),
    }
  } else {
    return fromReturnStatement
  }
}

function determineMissingValueInType(type: ESTree.TSType): MissingValue {
  if (type.type === "TSUnionType") {
    return {
      isNull: type.types.some((member) => member.type === "TSNullKeyword"),
      isUndefined: type.types.some((member) => member.type === "TSUndefinedKeyword"),
    }
  } else if (isPromiseType(type)) {
    return determineMissingValueInType(type.typeArguments.params[0])
  } else {
    return { isNull: false, isUndefined: false }
  }
}

function isPromiseType(
  type: ESTree.TSType,
): type is ESTree.TSTypeReference & { typeArguments: { params: [ESTree.TSType] } } {
  if (type.type === "TSTypeReference" && type.typeName.type === "Identifier") {
    return type.typeName.name === "Promise" && type.typeArguments?.params.length === 1
  } else {
    return false
  }
}

function isNullExpression(node: Node | null): boolean {
  if (node === null) {
    return false
  } else {
    return node.type === "Literal" && node.raw === "null"
  }
}

function isUndefinedExpression(node: Node | null): boolean {
  if (node === null) {
    return false
  } else {
    return node.type === "Identifier" && node.name === "undefined"
  }
}

function determineRequiredSuffix(missingValue: MissingValue): string {
  if (missingValue.isNull && missingValue.isUndefined) {
    return "OrNullOrUndefined"
  } else if (missingValue.isNull) {
    return "OrNull"
  } else if (missingValue.isUndefined) {
    return "OrUndefined"
  } else {
    return ""
  }
}

function reportIfNameHidesMissingValue(context: Context, node: NameNode, missingValue: MissingValue): void {
  const suffix = determineRequiredSuffix(missingValue)
  if (node.name.endsWith(suffix)) {
    return
  } else {
    context.report({
      node,
      message:
        `"${node.name}" can return ${formatMissingValue(missingValue)}, so its name ends in "${suffix}" ` +
        `(coding standards, rule 8).`,
    })
  }
}

function formatMissingValue(missingValue: MissingValue): string {
  if (missingValue.isNull && missingValue.isUndefined) {
    return "null or undefined"
  } else if (missingValue.isNull) {
    return "null"
  } else {
    return "undefined"
  }
}

function reportIfVerbNotListed(context: Context, node: Node, name: string): void {
  const verb = determineFirstWordOrNull(name)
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
function determineFirstWordOrNull(name: string): string | null {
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
    "nullable-return-name": nullableReturnName,
    "no-negation": noNegation,
  },
})
