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

function runMigration(direction: "up" | "down", count: number = Infinity): Promise<unknown> {
  return runner({
    databaseUrl: testDatabase.connection,
    dir: migrationDirectory,
    migrationsTable: migrationTable,
    direction,
    count,
    log: () => {},
  })
}

async function findLastMigrationFileNameOrUndefined(): Promise<string | undefined> {
  const allFileName = await getAllMigrationFileName()
  return allFileName.at(-1)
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

  it("number the results that already exist per leg by calculated_at when the version column is added", async () => {
    expect(await findLastMigrationFileNameOrUndefined()).toMatch(/_add-emission-result-version\.sql$/)
    await runMigration("down", 1)
    const legId = await createShipmentWithTwoLegAndThreeResult()

    await runMigration("up", 1)

    const result = await testDatabase.pool.query<{ leg_id: string; version: number; calculated_at: Date }>(
      `SELECT leg_id, version, calculated_at FROM emission_result ORDER BY leg_id, version`,
    )
    const allRowRecalculated = result.rows.filter((row) => row.leg_id === legId.recalculated)
    const allRowOnce = result.rows.filter((row) => row.leg_id === legId.once)
    expect(allRowRecalculated.map((row) => row.version)).toEqual([1, 2])
    expect(allRowRecalculated[0]!.calculated_at < allRowRecalculated[1]!.calculated_at).toBe(true)
    expect(allRowOnce.map((row) => row.version)).toEqual([1])
  })
})

async function createShipmentWithTwoLegAndThreeResult(): Promise<{ recalculated: string; once: string }> {
  const customerId = await createRowReturningId(`INSERT INTO customer (name) VALUES ('Version backfill customer') RETURNING id`)
  const shipmentId = await createRowReturningId(
    `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram, shipment_date)
     VALUES ($1, 'PO-BACKFILL', 'outbound', 1000, '2026-11-30') RETURNING id`,
    [customerId],
  )
  const rotterdamId = await getRowId(`SELECT id FROM location WHERE name = 'Rotterdam'`)
  const hamburgId = await getRowId(`SELECT id FROM location WHERE name = 'Hamburg'`)
  const legInsert = `INSERT INTO leg (shipment_id, sequence, mode, origin_location_id, destination_location_id, distance_kilometre)
     VALUES ($1, $2, 'sea', $3, $4, 411.3) RETURNING id`
  const legRecalculatedId = await createRowReturningId(legInsert, [shipmentId, 1, rotterdamId, hamburgId])
  const legOnceId = await createRowReturningId(legInsert, [shipmentId, 2, hamburgId, rotterdamId])
  const factorId = await getRowId(`SELECT id FROM emission_factor WHERE mode = 'sea' ORDER BY valid_from DESC LIMIT 1`)
  const resultInsert = `INSERT INTO emission_result (
       shipment_id, leg_id, factor_id, weight_kilogram, distance_kilometre,
       tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e, calculated_at
     ) VALUES ($1, $2, $3, 1000, 411.3, 3, 4, now() - $4::interval) RETURNING id`
  await createRowReturningId(resultInsert, [shipmentId, legRecalculatedId, factorId, "1 hour"])
  await createRowReturningId(resultInsert, [shipmentId, legRecalculatedId, factorId, "2 hour"])
  await createRowReturningId(resultInsert, [shipmentId, legOnceId, factorId, "0 hour"])
  return { recalculated: legRecalculatedId, once: legOnceId }
}

async function createRowReturningId(sql: string, allParameter: unknown[] = []): Promise<string> {
  return getRowId(sql, allParameter)
}

async function getRowId(sql: string, allParameter: unknown[] = []): Promise<string> {
  const result = await testDatabase.pool.query<{ id: string }>(sql, allParameter)
  return result.rows[0]!.id
}
