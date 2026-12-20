import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

describe("reference data migration", () => {
  it("inserts the 11 slice 1 locations", async () => {
    const result = await testDatabase.pool.query(`SELECT name FROM location`)

    expect(result.rowCount).toBe(11)
  })

  it("gives every location exactly one primary code", async () => {
    const result = await testDatabase.pool.query<{ name: string; primary_code_count: string }>(
      `SELECT location.name, count(location_code.id) FILTER (WHERE location_code.is_primary) AS primary_code_count
       FROM location
       LEFT JOIN location_code ON location_code.location_id = location.id
       GROUP BY location.name`,
    )

    expect(result.rows).toEqual(result.rows.map((row) => ({ ...row, primary_code_count: "1" })))
  })

  it("inserts one emission factor per transport mode", async () => {
    const result = await testDatabase.pool.query<{ mode: string }>(
      `SELECT mode FROM emission_factor ORDER BY mode`,
    )

    expect(result.rows.map((row) => row.mode)).toEqual(["air", "rail", "road", "sea"])
  })

  it("leaves customers to the development seed", async () => {
    const result = await testDatabase.pool.query(`SELECT id FROM customer`)

    expect(result.rowCount).toBe(0)
  })
})
