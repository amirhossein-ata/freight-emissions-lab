import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

let testDatabase: TestDatabaseType
let rotterdamId: string

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  const result = await testDatabase.pool.query<{ id: string }>(`SELECT id FROM location WHERE name = 'Rotterdam'`)
  rotterdamId = result.rows[0]!.id
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

function createEmissionFactor(
  mode: string,
  tankToWheel: number,
  wellToWheel: number,
  source: string,
  validFrom: string,
): Promise<unknown> {
  return testDatabase.pool.query(
    `INSERT INTO emission_factor (
       mode, tank_to_wheel_gram_per_tonne_kilometre, well_to_wheel_gram_per_tonne_kilometre, source, valid_from
     ) VALUES ($1, $2, $3, $4, $5)`,
    [mode, tankToWheel, wellToWheel, source, validFrom],
  )
}

describe("customer constraints", () => {
  it("reject a blank name", async () => {
    await expect(testDatabase.pool.query(`INSERT INTO customer (name) VALUES ('   ')`)).rejects.toMatchObject({
      constraint: "customer_name_check",
    })
  })
})

describe("location constraints", () => {
  it("reject a blank name", async () => {
    await expect(
      testDatabase.pool.query(`INSERT INTO location (name, latitude, longitude) VALUES ('', 0, 0)`),
    ).rejects.toMatchObject({ constraint: "location_name_check" })
  })

  it("reject a latitude beyond the poles", async () => {
    await expect(
      testDatabase.pool.query(`INSERT INTO location (name, latitude, longitude) VALUES ('Nowhere', 90.5, 0)`),
    ).rejects.toMatchObject({ constraint: "location_latitude_check" })
  })

  it("reject a longitude beyond 180 degrees", async () => {
    await expect(
      testDatabase.pool.query(`INSERT INTO location (name, latitude, longitude) VALUES ('Nowhere', 0, -180.5)`),
    ).rejects.toMatchObject({ constraint: "location_longitude_check" })
  })
})

describe("location code constraints", () => {
  it("reject a code that is not two country letters and three location characters", async () => {
    await expect(
      testDatabase.pool.query(`INSERT INTO location_code (location_id, code) VALUES ($1, 'nlrtm')`, [rotterdamId]),
    ).rejects.toMatchObject({ constraint: "location_code_code_check" })
  })

  it("reject a code that is already taken", async () => {
    await expect(
      testDatabase.pool.query(`INSERT INTO location_code (location_id, code) VALUES ($1, 'NLRTM')`, [rotterdamId]),
    ).rejects.toMatchObject({ constraint: "location_code_code_unique" })
  })

  it("reject a code for a location that does not exist", async () => {
    await expect(
      testDatabase.pool.query(`INSERT INTO location_code (location_id, code) VALUES (999999, 'XXAAA')`),
    ).rejects.toMatchObject({ constraint: "location_code_location_id_foreign_key" })
  })

  it("reject a second primary code for the same location", async () => {
    await expect(
      testDatabase.pool.query(
        `INSERT INTO location_code (location_id, code, is_primary) VALUES ($1, 'NLRT2', true)`,
        [rotterdamId],
      ),
    ).rejects.toMatchObject({ constraint: "location_code_one_primary_per_location" })
  })
})

describe("emission factor constraints", () => {
  it("reject a transport mode outside the list", async () => {
    await expect(createEmissionFactor("bicycle", 1, 2, "Test source", "2030-01-01")).rejects.toMatchObject({
      constraint: "transport_mode_check",
    })
  })

  it("reject a negative tank-to-wheel factor", async () => {
    await expect(createEmissionFactor("sea", -1, 2, "Test source", "2030-01-01")).rejects.toMatchObject({
      constraint: "emission_factor_tank_to_wheel_check",
    })
  })

  it("reject a well-to-wheel factor below the tank-to-wheel factor", async () => {
    await expect(createEmissionFactor("sea", 9, 8, "Test source", "2030-01-01")).rejects.toMatchObject({
      constraint: "emission_factor_well_to_wheel_check",
    })
  })

  it("reject a blank source", async () => {
    await expect(createEmissionFactor("sea", 1, 2, " ", "2030-01-01")).rejects.toMatchObject({
      constraint: "emission_factor_source_check",
    })
  })

  it("reject a second factor for the same mode and date", async () => {
    await expect(createEmissionFactor("sea", 1, 2, "Test source", "2023-01-01")).rejects.toMatchObject({
      constraint: "emission_factor_mode_valid_from_unique",
    })
  })
})
