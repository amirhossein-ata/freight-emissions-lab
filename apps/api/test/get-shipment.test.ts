import { emissionsResponseSchema, errorResponseSchema, shipmentResponseSchema } from "@freight-emissions-lab/shared"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { buildDatabase } from "@/database/database.ts"
import { buildServer } from "@/server.ts"
import { buildShipmentRoute } from "@/shipment/shipment-route.ts"
import { deleteAllNonReferenceRow } from "@test/delete-all-non-reference-row.ts"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@test/test-database.ts"

let testDatabase: TestDatabaseType
let app: FastifyInstance
let customerId: string
let otherCustomerId: string

const shipmentIdUnknown = "00000000-0000-7000-8000-000000000000"

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  app = await buildServer(false, [buildShipmentRoute(buildDatabase(testDatabase.pool))])
  customerId = await createCustomer("Get shipment test customer")
  otherCustomerId = await createCustomer("Other get shipment test customer")
})

beforeEach(async () => {
  await deleteAllNonReferenceRow(testDatabase.pool)
})

afterAll(async () => {
  await app.close()
  await deleteTestDatabase(testDatabase)
})

async function createCustomer(name: string): Promise<string> {
  const result = await testDatabase.pool.query<{ id: string }>(`INSERT INTO customer (name) VALUES ($1) RETURNING id`, [
    name,
  ])
  return result.rows[0]!.id
}

async function createShipmentThroughApi(): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: `/customer/${customerId}/shipment`,
    payload: {
      reference: "PO-2001",
      direction: "inbound",
      weight_kilogram: 5000,
      shipment_date: "2026-11-20",
      all_leg: [
        { sequence: 1, mode: "sea", origin_code: "CNSHA", destination_code: "NLRTM" },
        { sequence: 2, mode: "road", origin_code: "NLRTM", destination_code: "DEDUI" },
      ],
    },
  })
  return shipmentResponseSchema.parse(response.json()).id
}

function sendGetRequest(url: string) {
  return app.inject({ method: "GET", url })
}

async function createEmissionResultNextVersion(
  shipmentId: string,
  legSequence: number,
  amount: { tankToWheel: string; wellToWheel: string },
): Promise<void> {
  await testDatabase.pool.query(
    `INSERT INTO emission_result (
       shipment_id, leg_id, version, factor_id, weight_kilogram, distance_kilometre,
       tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e
     )
     SELECT emission_result.shipment_id, emission_result.leg_id, emission_result.version + 1, emission_result.factor_id,
       emission_result.weight_kilogram, emission_result.distance_kilometre, $3, $4
     FROM emission_result
     JOIN leg ON leg.id = emission_result.leg_id
     WHERE emission_result.shipment_id = $1 AND leg.sequence = $2
     ORDER BY emission_result.version DESC
     LIMIT 1`,
    [shipmentId, legSequence, amount.tankToWheel, amount.wellToWheel],
  )
}

describe("GET /customer/:customer_id/shipment/:id", () => {
  it("return 200 with the shipment and its legs, the same as the create response", async () => {
    const created = await app.inject({
      method: "POST",
      url: `/customer/${customerId}/shipment`,
      payload: {
        reference: "PO-2002",
        direction: "outbound",
        weight_kilogram: 1200,
        shipment_date: "2026-11-21",
        all_leg: [{ sequence: 1, mode: "road", origin_code: "NLRTM", destination_code: "DEDUI" }],
      },
    })
    const shipmentCreated = shipmentResponseSchema.parse(created.json())

    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentCreated.id}`)

    expect(response.statusCode).toBe(200)
    expect(shipmentResponseSchema.parse(response.json())).toEqual(shipmentCreated)
  })

  it("return 404 shipment_not_found for an id that does not exist", async () => {
    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentIdUnknown}`)

    expect(response.statusCode).toBe(404)
    expect(errorResponseSchema.parse(response.json()).code).toBe("shipment_not_found")
  })

  it("return 404 for another customer's shipment, the same answer as for a missing one", async () => {
    const shipmentId = await createShipmentThroughApi()

    const response = await sendGetRequest(`/customer/${otherCustomerId}/shipment/${shipmentId}`)

    expect(response.statusCode).toBe(404)
    expect(errorResponseSchema.parse(response.json()).code).toBe("shipment_not_found")
  })

  it("return 404 not_found for an id that is not a uuid, instead of a database error", async () => {
    const response = await sendGetRequest(`/customer/${customerId}/shipment/not-a-uuid`)

    expect(response.statusCode).toBe(404)
    expect(errorResponseSchema.parse(response.json()).code).toBe("not_found")
  })
})

describe("GET /customer/:customer_id/shipment/:id/emissions", () => {
  it("return 200 with one result per leg in sequence order, and their total", async () => {
    const shipmentId = await createShipmentThroughApi()

    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentId}/emissions`)

    expect(response.statusCode).toBe(200)
    const emissions = emissionsResponseSchema.parse(response.json())
    expect(emissions.status).toBe("calculated")
    expect(emissions.all_result.map((result) => result.leg_sequence)).toEqual([1, 2])
    const tankToWheelSum = emissions.all_result.reduce((sum, result) => sum + result.tank_to_wheel_kilogram_co2e, 0)
    expect(emissions.total.tank_to_wheel_kilogram_co2e).toBeCloseTo(tankToWheelSum, 6)
  })

  it("count only the highest version of a recalculated leg, so the total does not double-count", async () => {
    const shipmentId = await createShipmentThroughApi()
    await createEmissionResultNextVersion(shipmentId, 1, { tankToWheel: "100.000000", wellToWheel: "120.000000" })
    await createEmissionResultNextVersion(shipmentId, 1, { tankToWheel: "10.000000", wellToWheel: "12.000000" })

    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentId}/emissions`)

    const emissions = emissionsResponseSchema.parse(response.json())
    expect(emissions.all_result).toHaveLength(2)
    const legFirst = emissions.all_result[0]!
    const legSecond = emissions.all_result[1]!
    expect(legFirst.tank_to_wheel_kilogram_co2e).toBe(10)
    expect(emissions.total.tank_to_wheel_kilogram_co2e).toBeCloseTo(10 + legSecond.tank_to_wheel_kilogram_co2e, 6)
    expect(emissions.total.well_to_wheel_kilogram_co2e).toBeCloseTo(12 + legSecond.well_to_wheel_kilogram_co2e, 6)
  })

  it("return a zero total and no results for a shipment that has no results yet", async () => {
    const shipment = await testDatabase.pool.query<{ id: string }>(
      `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram, shipment_date)
       VALUES ($1, 'PO-NO-RESULT', 'inbound', 1000, '2026-11-20') RETURNING id`,
      [customerId],
    )

    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipment.rows[0]!.id}/emissions`)

    expect(response.statusCode).toBe(200)
    expect(emissionsResponseSchema.parse(response.json())).toEqual({
      status: "calculated",
      total: { tank_to_wheel_kilogram_co2e: 0, well_to_wheel_kilogram_co2e: 0 },
      all_result: [],
    })
  })

  it("return 404 for another customer's shipment", async () => {
    const shipmentId = await createShipmentThroughApi()

    const response = await sendGetRequest(`/customer/${otherCustomerId}/shipment/${shipmentId}/emissions`)

    expect(response.statusCode).toBe(404)
    expect(errorResponseSchema.parse(response.json()).code).toBe("shipment_not_found")
  })

  it("return 404 shipment_not_found for an id that does not exist", async () => {
    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentIdUnknown}/emissions`)

    expect(response.statusCode).toBe(404)
    expect(errorResponseSchema.parse(response.json()).code).toBe("shipment_not_found")
  })
})
