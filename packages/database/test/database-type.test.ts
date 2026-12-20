import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

const runFile = promisify(execFile)
const databaseDirectory = fileURLToPath(new URL("..", import.meta.url))

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

// Run with DATABASE_TYPE_WRITE=1 (bun run database:type) to write the file instead of checking it.
function buildCodegenArgument(url: string): string[] {
  const allArgument = [
    "--dialect=postgres",
    `--url=${url}`,
    "--out-file=src/generated/database.ts",
    "--exclude-pattern=public.applied_migration",
    `--overrides=${JSON.stringify({
      columns: {
        "emission_factor.mode": 'import("@freight-emissions-lab/shared").TransportModeType',
        "leg.mode": 'import("@freight-emissions-lab/shared").TransportModeType',
        "shipment.direction": 'import("@freight-emissions-lab/shared").DirectionType',
        "shipment.emissions_status": 'Generated<import("@freight-emissions-lab/shared").EmissionsStatusType>',
      },
    })}`,
  ]
  if (process.env["DATABASE_TYPE_WRITE"] === "1") {
    return allArgument
  } else {
    return [...allArgument, "--verify"]
  }
}

describe("generated database types", () => {
  it("match the migrated database", async () => {
    const { user, password, host, port, database } = testDatabase.connection
    const url = `postgres://${user}:${password}@${host}:${port}/${database}`

    const run = runFile("node_modules/.bin/kysely-codegen", buildCodegenArgument(url), { cwd: databaseDirectory })

    await expect(run).resolves.toBeDefined()
  }, 60_000)
})
