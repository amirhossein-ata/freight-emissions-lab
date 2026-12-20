import { readFile } from "node:fs/promises"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

const developmentSeedPath = path.join(import.meta.dirname, "..", "seed", "development-customer.sql")

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

async function getAllCustomerName(): Promise<string[]> {
  const result = await testDatabase.pool.query<{ name: string }>(`SELECT name FROM customer ORDER BY name`)
  return result.rows.map((row) => row.name)
}

describe("development seed", () => {
  it("inserts the demo customers, and running it again adds nothing", async () => {
    const developmentSeed = await readFile(developmentSeedPath, "utf8")

    await testDatabase.pool.query(developmentSeed)
    await testDatabase.pool.query(developmentSeed)

    expect(await getAllCustomerName()).toEqual(["Blue Harbour Furniture", "Northwind Coffee Importers"])
  })
})
