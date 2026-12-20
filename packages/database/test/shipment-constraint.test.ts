import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { deleteAllNonReferenceRow } from "@freight-emissions-lab/database/test-support/delete-all-non-reference-row"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

type ShipmentRowType = {
  customer_id: string
  reference: string
  direction: string
  weight_kilogram: string
  shipment_date: string
}

type LegRowType = {
  shipment_id: string
  sequence: number
  mode: string
  origin_location_id: string
  destination_location_id: string
  distance_kilometre: string
}

type EmissionResultRowType = {
  shipment_id: string
  leg_id: string
  version: number
  data_quality: string
  factor_id: string
  weight_kilogram: string
  distance_kilometre: string
  tank_to_wheel_kilogram_co2e: string
  well_to_wheel_kilogram_co2e: string
}

let testDatabase: TestDatabaseType
let customerId: string
let otherCustomerId: string
let rotterdamId: string
let hamburgId: string
let seaFactorId: string

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  customerId = await createCustomer("Shipment test customer")
  otherCustomerId = await createCustomer("Other shipment test customer")
  rotterdamId = await getLocationId("Rotterdam")
  hamburgId = await getLocationId("Hamburg")
  const factor = await testDatabase.pool.query<{ id: string }>(
    `SELECT id FROM emission_factor WHERE mode = 'sea' AND valid_from = '2023-01-01'`,
  )
  seaFactorId = factor.rows[0]!.id
})

beforeEach(async () => {
  await deleteAllNonReferenceRow(testDatabase.pool)
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

async function createCustomer(name: string): Promise<string> {
  const result = await testDatabase.pool.query<{ id: string }>(
    `INSERT INTO customer (name) VALUES ($1) RETURNING id`,
    [name],
  )
  return result.rows[0]!.id
}

async function getLocationId(name: string): Promise<string> {
  const result = await testDatabase.pool.query<{ id: string }>(`SELECT id FROM location WHERE name = $1`, [name])
  return result.rows[0]!.id
}

async function createShipment(change: Partial<ShipmentRowType> = {}): Promise<string> {
  const row: ShipmentRowType = {
    customer_id: customerId,
    reference: "PO-1001",
    direction: "outbound",
    weight_kilogram: "1250.500",
    shipment_date: "2026-11-30",
    ...change,
  }
  const result = await testDatabase.pool.query<{ id: string }>(
    `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram, shipment_date)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [row.customer_id, row.reference, row.direction, row.weight_kilogram, row.shipment_date],
  )
  return result.rows[0]!.id
}

async function createLeg(shipmentId: string, change: Partial<LegRowType> = {}): Promise<string> {
  const row: LegRowType = {
    shipment_id: shipmentId,
    sequence: 1,
    mode: "sea",
    origin_location_id: rotterdamId,
    destination_location_id: hamburgId,
    distance_kilometre: "411.3",
    ...change,
  }
  const result = await testDatabase.pool.query<{ id: string }>(
    `INSERT INTO leg (shipment_id, sequence, mode, origin_location_id, destination_location_id, distance_kilometre)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      row.shipment_id,
      row.sequence,
      row.mode,
      row.origin_location_id,
      row.destination_location_id,
      row.distance_kilometre,
    ],
  )
  return result.rows[0]!.id
}

async function createEmissionResult(
  shipmentId: string,
  legId: string,
  change: Partial<EmissionResultRowType> = {},
): Promise<string> {
  const row: EmissionResultRowType = {
    shipment_id: shipmentId,
    leg_id: legId,
    version: 1,
    data_quality: "default",
    factor_id: seaFactorId,
    weight_kilogram: "1250.500",
    distance_kilometre: "411.3",
    tank_to_wheel_kilogram_co2e: "3.960444",
    well_to_wheel_kilogram_co2e: "4.577643",
    ...change,
  }
  const result = await testDatabase.pool.query<{ id: string }>(
    `INSERT INTO emission_result (
       shipment_id, leg_id, version, data_quality, factor_id, weight_kilogram, distance_kilometre,
       tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      row.shipment_id,
      row.leg_id,
      row.version,
      row.data_quality,
      row.factor_id,
      row.weight_kilogram,
      row.distance_kilometre,
      row.tank_to_wheel_kilogram_co2e,
      row.well_to_wheel_kilogram_co2e,
    ],
  )
  return result.rows[0]!.id
}

describe("a valid shipment", () => {
  it("is stored with its legs and emission results", async () => {
    const shipmentId = await createShipment()
    const firstLegId = await createLeg(shipmentId)
    const secondLegId = await createLeg(shipmentId, {
      sequence: 2,
      mode: "road",
      origin_location_id: hamburgId,
      destination_location_id: rotterdamId,
    })
    await createEmissionResult(shipmentId, firstLegId)
    await createEmissionResult(shipmentId, secondLegId)

    const result = await testDatabase.pool.query<{ leg_count: number; emission_result_count: number }>(
      `SELECT
         (SELECT count(*)::integer FROM leg WHERE shipment_id = $1) AS leg_count,
         (SELECT count(*)::integer FROM emission_result WHERE shipment_id = $1) AS emission_result_count`,
      [shipmentId],
    )
    expect(result.rows[0]).toEqual({ leg_count: 2, emission_result_count: 2 })
  })

  it("gets time-ordered version 7 uuids", async () => {
    const firstId = await createShipment({ reference: "PO-1" })
    const secondId = await createShipment({ reference: "PO-2" })

    expect(firstId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/)
    expect(firstId < secondId).toBe(true)
  })

  it("keeps a second result for the same leg as the next version, so a recalculation never overwrites", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await createEmissionResult(shipmentId, legId)

    await expect(createEmissionResult(shipmentId, legId, { version: 2 })).resolves.toBeTypeOf("string")
  })
})

describe("shipment constraints", () => {
  it("reject a customer that does not exist", async () => {
    await expect(createShipment({ customer_id: "999999" })).rejects.toMatchObject({
      constraint: "shipment_customer_id_foreign_key",
    })
  })

  it("reject a reference the customer already used", async () => {
    await createShipment()
    await expect(createShipment()).rejects.toMatchObject({ constraint: "shipment_customer_id_lower_reference_unique" })
  })

  it("reject a reference the customer already used in another case", async () => {
    await createShipment({ reference: "PO-1" })
    await expect(createShipment({ reference: "po-1" })).rejects.toMatchObject({
      constraint: "shipment_customer_id_lower_reference_unique",
    })
  })

  it("keep the reference in the case the customer typed", async () => {
    const shipmentId = await createShipment({ reference: "Po-1" })
    const result = await testDatabase.pool.query(`SELECT reference FROM shipment WHERE id = $1`, [shipmentId])
    expect(result.rows[0].reference).toBe("Po-1")
  })

  it("allow the same reference for a different customer", async () => {
    await createShipment()
    await expect(createShipment({ customer_id: otherCustomerId })).resolves.toBeTypeOf("string")
  })

  it("reject a blank reference", async () => {
    await expect(createShipment({ reference: "  " })).rejects.toMatchObject({
      constraint: "shipment_reference_check",
    })
  })

  it("reject a reference with spaces around it", async () => {
    await expect(createShipment({ reference: " PO-1 " })).rejects.toMatchObject({
      constraint: "shipment_reference_trimmed_check",
    })
  })

  it("reject a direction outside inbound and outbound", async () => {
    await expect(createShipment({ direction: "sideways" })).rejects.toMatchObject({
      constraint: "shipment_direction_check",
    })
  })

  it("reject a weight of zero", async () => {
    await expect(createShipment({ weight_kilogram: "0" })).rejects.toMatchObject({
      constraint: "shipment_weight_kilogram_check",
    })
  })

  it("reject a missing shipment date", async () => {
    await expect(
      testDatabase.pool.query(
        `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram) VALUES ($1, 'PO-1', 'inbound', 1)`,
        [customerId],
      ),
    ).rejects.toMatchObject({ code: "23502", column: "shipment_date" })
  })

  it("refuse to delete a customer that has shipments", async () => {
    await createShipment()
    await expect(testDatabase.pool.query(`DELETE FROM customer WHERE id = $1`, [customerId])).rejects.toMatchObject({
      constraint: "shipment_customer_id_foreign_key",
    })
  })

  it("move updated_at forward on every update, and leave created_at alone", async () => {
    const shipmentId = await createShipment()
    await testDatabase.pool.query(
      `UPDATE shipment SET created_at = created_at - interval '1 hour', updated_at = updated_at - interval '1 hour'
       WHERE id = $1`,
      [shipmentId],
    )

    await testDatabase.pool.query(`UPDATE shipment SET weight_kilogram = 2000 WHERE id = $1`, [shipmentId])

    const result = await testDatabase.pool.query<{ is_updated_at_recent: boolean; is_created_at_kept: boolean }>(
      `SELECT
         updated_at > now() - interval '1 minute' AS is_updated_at_recent,
         created_at < now() - interval '59 minute' AS is_created_at_kept
       FROM shipment WHERE id = $1`,
      [shipmentId],
    )
    expect(result.rows[0]).toEqual({ is_updated_at_recent: true, is_created_at_kept: true })
  })
})

describe("leg constraints", () => {
  it("reject a shipment that does not exist", async () => {
    await expect(createLeg("00000000-0000-7000-8000-000000000000")).rejects.toMatchObject({
      constraint: "leg_shipment_id_foreign_key",
    })
  })

  it("reject a second leg with the same sequence on one shipment", async () => {
    const shipmentId = await createShipment()
    await createLeg(shipmentId)
    await expect(createLeg(shipmentId)).rejects.toMatchObject({ constraint: "leg_shipment_id_sequence_unique" })
  })

  it("reject a sequence below one", async () => {
    const shipmentId = await createShipment()
    await expect(createLeg(shipmentId, { sequence: 0 })).rejects.toMatchObject({ constraint: "leg_sequence_check" })
  })

  it("reject a transport mode outside the list", async () => {
    const shipmentId = await createShipment()
    await expect(createLeg(shipmentId, { mode: "bicycle" })).rejects.toMatchObject({
      constraint: "transport_mode_check",
    })
  })

  it("reject an origin that does not exist", async () => {
    const shipmentId = await createShipment()
    await expect(createLeg(shipmentId, { origin_location_id: "999999" })).rejects.toMatchObject({
      constraint: "leg_origin_location_id_foreign_key",
    })
  })

  it("reject a destination that does not exist", async () => {
    const shipmentId = await createShipment()
    await expect(createLeg(shipmentId, { destination_location_id: "999999" })).rejects.toMatchObject({
      constraint: "leg_destination_location_id_foreign_key",
    })
  })

  it("reject a leg that starts and ends at the same location", async () => {
    const shipmentId = await createShipment()
    await expect(createLeg(shipmentId, { destination_location_id: rotterdamId })).rejects.toMatchObject({
      constraint: "leg_origin_destination_check",
    })
  })

  it("reject a distance of zero", async () => {
    const shipmentId = await createShipment()
    await expect(createLeg(shipmentId, { distance_kilometre: "0" })).rejects.toMatchObject({
      constraint: "leg_distance_kilometre_check",
    })
  })

  it("keep a 30 metre distance to the metre", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId, { distance_kilometre: "0.03" })
    const result = await testDatabase.pool.query(`SELECT distance_kilometre FROM leg WHERE id = $1`, [legId])
    expect(result.rows[0].distance_kilometre).toBe("0.030")
  })

  it("refuse to delete a location that a leg uses", async () => {
    const shipmentId = await createShipment()
    await createLeg(shipmentId)
    await expect(testDatabase.pool.query(`DELETE FROM location WHERE id = $1`, [hamburgId])).rejects.toMatchObject({
      constraint: "leg_destination_location_id_foreign_key",
    })
  })

  it("are deleted with their shipment while it has no emission result", async () => {
    const shipmentId = await createShipment()
    await createLeg(shipmentId)

    await testDatabase.pool.query(`DELETE FROM shipment WHERE id = $1`, [shipmentId])

    const result = await testDatabase.pool.query(`SELECT id FROM leg WHERE shipment_id = $1`, [shipmentId])
    expect(result.rowCount).toBe(0)
  })
})

describe("emission result constraints", () => {
  it("reject a second result with the same version for one leg, so two racing recalculations cannot both win", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await createEmissionResult(shipmentId, legId)

    await expect(createEmissionResult(shipmentId, legId)).rejects.toMatchObject({
      constraint: "emission_result_leg_id_version_unique",
    })
  })

  it("allow the same version on different legs", async () => {
    const shipmentId = await createShipment()
    const firstLegId = await createLeg(shipmentId)
    const secondLegId = await createLeg(shipmentId, { sequence: 2 })
    await createEmissionResult(shipmentId, firstLegId)

    await expect(createEmissionResult(shipmentId, secondLegId)).resolves.toBeTypeOf("string")
  })

  it("reject a version below one", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await expect(createEmissionResult(shipmentId, legId, { version: 0 })).rejects.toMatchObject({
      constraint: "emission_result_version_check",
    })
  })

  it("reject a leg that belongs to a different shipment", async () => {
    const shipmentId = await createShipment({ reference: "PO-1" })
    const otherShipmentId = await createShipment({ reference: "PO-2" })
    const otherLegId = await createLeg(otherShipmentId)

    await expect(createEmissionResult(shipmentId, otherLegId)).rejects.toMatchObject({
      constraint: "emission_result_leg_id_shipment_id_foreign_key",
    })
  })

  it("reject a factor that does not exist", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await expect(createEmissionResult(shipmentId, legId, { factor_id: "999999" })).rejects.toMatchObject({
      constraint: "emission_result_factor_id_foreign_key",
    })
  })

  it("reject a weight of zero", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await expect(createEmissionResult(shipmentId, legId, { weight_kilogram: "0" })).rejects.toMatchObject({
      constraint: "emission_result_weight_kilogram_check",
    })
  })

  it("reject a distance of zero", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await expect(createEmissionResult(shipmentId, legId, { distance_kilometre: "0" })).rejects.toMatchObject({
      constraint: "emission_result_distance_kilometre_check",
    })
  })

  it("reject negative tank-to-wheel emissions", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await expect(
      createEmissionResult(shipmentId, legId, { tank_to_wheel_kilogram_co2e: "-0.000001" }),
    ).rejects.toMatchObject({ constraint: "emission_result_tank_to_wheel_check" })
  })

  it("reject well-to-wheel emissions below tank-to-wheel emissions", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await expect(
      createEmissionResult(shipmentId, legId, {
        tank_to_wheel_kilogram_co2e: "5.000000",
        well_to_wheel_kilogram_co2e: "4.999999",
      }),
    ).rejects.toMatchObject({ constraint: "emission_result_well_to_wheel_check" })
  })

  it("refuse to delete a shipment that has emission results", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await createEmissionResult(shipmentId, legId)

    await expect(testDatabase.pool.query(`DELETE FROM shipment WHERE id = $1`, [shipmentId])).rejects.toMatchObject({
      constraint: "emission_result_shipment_id_foreign_key",
    })
  })

  it("refuse to delete an emission factor that a result used", async () => {
    const shipmentId = await createShipment()
    const legId = await createLeg(shipmentId)
    await createEmissionResult(shipmentId, legId)

    await expect(
      testDatabase.pool.query(`DELETE FROM emission_factor WHERE id = $1`, [seaFactorId]),
    ).rejects.toMatchObject({ constraint: "emission_result_factor_id_foreign_key" })
  })
})
