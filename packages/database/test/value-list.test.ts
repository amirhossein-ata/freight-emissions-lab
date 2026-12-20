import { directionSchema, transportModeSchema } from "@freight-emissions-lab/shared"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

let testDatabase: TestDatabaseType
let customerId: string

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  const customer = await testDatabase.pool.query<{ id: string }>(
    `INSERT INTO customer (name) VALUES ('Value list test customer') RETURNING id`,
  )
  customerId = customer.rows[0]!.id
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

async function runTransportModeCast(mode: string): Promise<void> {
  await testDatabase.pool.query(`SELECT $1::transport_mode`, [mode])
}

async function runShipmentInsertWithDirection(direction: string): Promise<void> {
  const client = await testDatabase.pool.connect()
  try {
    await client.query("BEGIN")
    await client.query(
      `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram, shipment_date)
       VALUES ($1, 'PO-VALUE-LIST', $2, 1, '2026-11-30')`,
      [customerId, direction],
    )
  } finally {
    await client.query("ROLLBACK")
    client.release()
  }
}

describe("the Zod value lists and the SQL checks stay in step", () => {
  it.each(transportModeSchema.options)("accept transport mode %s in SQL", async (mode) => {
    await expect(runTransportModeCast(mode)).resolves.toBeUndefined()
  })

  it("reject a transport mode outside the list with the named constraint", async () => {
    await expect(runTransportModeCast("teleport")).rejects.toMatchObject({ constraint: "transport_mode_check" })
  })

  it.each(directionSchema.options)("accept direction %s in SQL", async (direction) => {
    await expect(runShipmentInsertWithDirection(direction)).resolves.toBeUndefined()
  })

  it("reject a direction outside the list with the named constraint", async () => {
    await expect(runShipmentInsertWithDirection("sideways")).rejects.toMatchObject({
      constraint: "shipment_direction_check",
    })
  })
})
