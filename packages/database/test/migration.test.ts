import { readdir } from "node:fs/promises"
import { runner } from "node-pg-migrate"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"
import { migrationDirectory, migrationTable } from "@freight-emissions-lab/database/test-support/template-database"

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

// Rolls back the named migration and every migration after it, and returns how many were rolled back.
async function runMigrationDownThrough(fileNameEnd: string): Promise<number> {
  const allFileName = await getAllMigrationFileName()
  const index = allFileName.findIndex((fileName) => fileName.endsWith(fileNameEnd))
  if (index === -1) {
    throw new Error(`No migration file ends with ${fileNameEnd}`)
  } else {
    const count = allFileName.length - index
    await runMigration("down", count)
    return count
  }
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
      "outbox",
      "shipment",
    ])
  })

  it("roll all the way down and back up again", async () => {
    await runMigration("down")
    expect(await getAllPublicTableName()).toEqual([migrationTable])

    await runMigration("up")
    expect(await getAllPublicTableName()).toHaveLength(9)
  })

  it("number the results that already exist per leg by calculated_at when the version column is added", async () => {
    await runMigrationDownThrough("_add-emission-result-version.sql")
    const legId = await createShipmentWithTwoLegAndThreeResult("PO-VERSION-BACKFILL", false)

    await runMigration("up")

    const result = await testDatabase.pool.query<{ leg_id: string; version: number; calculated_at: Date }>(
      `SELECT leg_id, version, calculated_at FROM emission_result ORDER BY leg_id, version`,
    )
    const allRowRecalculated = result.rows.filter((row) => row.leg_id === legId.recalculated)
    const allRowOnce = result.rows.filter((row) => row.leg_id === legId.once)
    expect(allRowRecalculated.map((row) => row.version)).toEqual([1, 2])
    expect(allRowRecalculated[0]!.calculated_at < allRowRecalculated[1]!.calculated_at).toBe(true)
    expect(allRowOnce.map((row) => row.version)).toEqual([1])
  })

  it("mark shipments that existed before the status column as calculated, and new shipments as pending", async () => {
    await runMigrationDownThrough("_add-shipment-emissions-status.sql")
    await createShipmentWithTwoLegAndThreeResult("PO-STATUS-BACKFILL")

    await runMigration("up")

    const shipmentNewId = await createRowReturningId(
      `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram, shipment_date)
       SELECT customer_id, 'PO-STATUS-NEW', 'outbound', 1000, '2026-12-20' FROM shipment LIMIT 1 RETURNING id`,
    )
    const result = await testDatabase.pool.query<{ id: string; reference: string; emissions_status: string }>(
      `SELECT id, reference, emissions_status FROM shipment WHERE reference LIKE 'PO-STATUS-%' ORDER BY reference`,
    )
    expect(result.rows.map((row) => [row.reference, row.emissions_status])).toEqual([
      ["PO-STATUS-BACKFILL", "calculated"],
      ["PO-STATUS-NEW", "pending"],
    ])
    expect(result.rows[1]!.id).toBe(shipmentNewId)
  })

  it("mark results that existed before the data quality column as default, and make new results state it", async () => {
    await runMigrationDownThrough("_add-emission-result-data-quality.sql")
    const legId = await createShipmentWithTwoLegAndThreeResult("PO-QUALITY-BACKFILL")

    await runMigration("up")

    const result = await testDatabase.pool.query<{ data_quality: string }>(
      `SELECT data_quality FROM emission_result WHERE leg_id = ANY($1)`,
      [[legId.recalculated, legId.once]],
    )
    expect(result.rows.map((row) => row.data_quality)).toEqual(["default", "default", "default"])
    await expect(
      testDatabase.pool.query(
        `INSERT INTO emission_result (
           shipment_id, leg_id, version, factor_id, weight_kilogram, distance_kilometre,
           tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e
         )
         SELECT shipment_id, leg_id, version + 1, factor_id, weight_kilogram, distance_kilometre, 1, 2
         FROM emission_result WHERE leg_id = $1 ORDER BY version DESC LIMIT 1`,
        [legId.once],
      ),
    ).rejects.toMatchObject({ code: "23502", column: "data_quality" })
  })
})

// Before the version migration the result rows have no version column; after it, each row states its version.
async function createShipmentWithTwoLegAndThreeResult(
  reference: string,
  isVersionColumnPresent: boolean = true,
): Promise<{ recalculated: string; once: string }> {
  const customerId = await createRowReturningId(`INSERT INTO customer (name) VALUES ($1) RETURNING id`, [
    `Backfill customer for ${reference}`,
  ])
  const shipmentId = await createRowReturningId(
    `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram, shipment_date)
     VALUES ($1, $2, 'outbound', 1000, '2026-11-30') RETURNING id`,
    [customerId, reference],
  )
  const rotterdamId = await getRowId(`SELECT id FROM location WHERE name = 'Rotterdam'`)
  const hamburgId = await getRowId(`SELECT id FROM location WHERE name = 'Hamburg'`)
  const legInsert = `INSERT INTO leg (shipment_id, sequence, mode, origin_location_id, destination_location_id, distance_kilometre)
     VALUES ($1, $2, 'sea', $3, $4, 411.3) RETURNING id`
  const legRecalculatedId = await createRowReturningId(legInsert, [shipmentId, 1, rotterdamId, hamburgId])
  const legOnceId = await createRowReturningId(legInsert, [shipmentId, 2, hamburgId, rotterdamId])
  const factorId = await getRowId(`SELECT id FROM emission_factor WHERE mode = 'sea' ORDER BY valid_from DESC LIMIT 1`)
  const allResult = [
    { legId: legRecalculatedId, age: "1 hour", version: 2 },
    { legId: legRecalculatedId, age: "2 hour", version: 1 },
    { legId: legOnceId, age: "0 hour", version: 1 },
  ]
  for (const result of allResult) {
    await createResultRow(shipmentId, factorId, result, isVersionColumnPresent)
  }
  return { recalculated: legRecalculatedId, once: legOnceId }
}

async function createResultRow(
  shipmentId: string,
  factorId: string,
  result: { legId: string; age: string; version: number },
  isVersionColumnPresent: boolean,
): Promise<void> {
  if (isVersionColumnPresent) {
    await testDatabase.pool.query(
      `INSERT INTO emission_result (
         shipment_id, leg_id, version, factor_id, weight_kilogram, distance_kilometre,
         tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e, calculated_at
       ) VALUES ($1, $2, $5, $3, 1000, 411.3, 3, 4, now() - $4::interval)`,
      [shipmentId, result.legId, factorId, result.age, result.version],
    )
  } else {
    await testDatabase.pool.query(
      `INSERT INTO emission_result (
         shipment_id, leg_id, factor_id, weight_kilogram, distance_kilometre,
         tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e, calculated_at
       ) VALUES ($1, $2, $3, 1000, 411.3, 3, 4, now() - $4::interval)`,
      [shipmentId, result.legId, factorId, result.age],
    )
  }
}

async function createRowReturningId(sql: string, allParameter: unknown[] = []): Promise<string> {
  return getRowId(sql, allParameter)
}

async function getRowId(sql: string, allParameter: unknown[] = []): Promise<string> {
  const result = await testDatabase.pool.query<{ id: string }>(sql, allParameter)
  return result.rows[0]!.id
}
