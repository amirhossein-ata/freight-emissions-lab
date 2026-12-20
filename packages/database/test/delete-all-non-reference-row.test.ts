import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { deleteAllNonReferenceRow } from "@freight-emissions-lab/database/test-support/delete-all-non-reference-row"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  await testDatabase.pool.query(
    `CREATE TABLE example_shipment (
       id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
       customer_id bigint NOT NULL REFERENCES customer (id)
     )`,
  )
  await testDatabase.pool.query(`INSERT INTO customer (name) VALUES ('Example customer')`)
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

async function createExampleShipment(): Promise<string> {
  const result = await testDatabase.pool.query<{ id: string }>(
    `INSERT INTO example_shipment (customer_id) SELECT id FROM customer LIMIT 1 RETURNING id`,
  )
  return result.rows[0]!.id
}

async function getTableRowCount(tableName: string): Promise<number> {
  const result = await testDatabase.pool.query<{ row_count: number }>(
    `SELECT count(*)::integer AS row_count FROM ${tableName}`,
  )
  return result.rows[0]!.row_count
}

describe("deleteAllNonReferenceRow", () => {
  it("empties the shipment-side tables and restarts their identity", async () => {
    await createExampleShipment()
    await createExampleShipment()

    await deleteAllNonReferenceRow(testDatabase.pool)

    expect(await getTableRowCount("example_shipment")).toBe(0)
    expect(await createExampleShipment()).toBe("1")
  })

  it("leaves the reference data alone", async () => {
    await deleteAllNonReferenceRow(testDatabase.pool)

    expect(await getTableRowCount("customer")).toBe(1)
    expect(await getTableRowCount("location")).toBe(11)
    expect(await getTableRowCount("location_code")).toBe(11)
    expect(await getTableRowCount("emission_factor")).toBe(4)
  })
})
