import { readdir } from "node:fs/promises"
import { runner } from "node-pg-migrate"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@test/test-database.ts"
import { migrationDirectory, migrationTable } from "@test/template-database.ts"

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

async function getAllMigrationFileName(): Promise<string[]> {
  const allFileName = await readdir(migrationDirectory)
  return allFileName.filter((fileName) => fileName.endsWith(".sql")).sort()
}

async function getAllPublicTableName(): Promise<string[]> {
  const result = await testDatabase.pool.query<{ table_name: string }>(
    `SELECT tablename AS table_name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  )
  return result.rows.map((row) => row.table_name)
}

function runMigration(direction: "up" | "down"): Promise<unknown> {
  return runner({
    databaseUrl: testDatabase.connection,
    dir: migrationDirectory,
    migrationsTable: migrationTable,
    direction,
    count: Infinity,
    log: () => {},
  })
}

describe("migrations", () => {
  it("apply every migration file to an empty database, in order", async () => {
    const result = await testDatabase.pool.query<{ name: string }>(
      `SELECT name FROM ${migrationTable} ORDER BY run_on, id`,
    )
    const allAppliedName = result.rows.map((row) => `${row.name}.sql`)

    expect(allAppliedName).toEqual(await getAllMigrationFileName())
  })

  it("create the slice 1 tables", async () => {
    expect(await getAllPublicTableName()).toEqual([
      migrationTable,
      "customer",
      "emission_factor",
      "emission_result",
      "leg",
      "location",
      "location_code",
      "shipment",
    ])
  })

  it("roll all the way down and back up again", async () => {
    await runMigration("down")
    expect(await getAllPublicTableName()).toEqual([migrationTable])

    await runMigration("up")
    expect(await getAllPublicTableName()).toHaveLength(8)
  })
})
