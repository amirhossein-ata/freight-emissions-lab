import {
  emissionsResponseSchema,
  errorResponseSchema,
  shipmentResponseSchema,
  type EmissionsResponseType,
  type EmissionsStatusType,
} from "@freight-emissions-lab/shared"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { buildDatabase } from "@freight-emissions-lab/database"
import { buildServer } from "@/server.ts"
import { buildShipmentRoute } from "@/shipment/shipment-route.ts"
import { deleteAllNonReferenceRow } from "@freight-emissions-lab/database/test-support/delete-all-non-reference-row"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

type EmissionsCalculatedType = Extract<EmissionsResponseType, { status: "calculated" }>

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

// Stands in for the emissions worker: leg n gets n × 10 kilograms tank-to-wheel and n × 12 well-to-wheel.
async function createShipmentCalculated(): Promise<string> {
  const shipmentId = await createShipmentThroughApi()
  await testDatabase.pool.query(
    `INSERT INTO emission_result (
       shipment_id, leg_id, version, data_quality, factor_id, weight_kilogram, distance_kilometre,
       tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e
     )
     SELECT leg.shipment_id, leg.id, 1, 'default', factor.id, shipment.weight_kilogram, leg.distance_kilometre,
       leg.sequence * 10, leg.sequence * 12
     FROM leg
     JOIN shipment ON shipment.id = leg.shipment_id
     JOIN LATERAL (
       SELECT emission_factor.id FROM emission_factor
       WHERE emission_factor.mode = leg.mode
       ORDER BY emission_factor.valid_from DESC
       LIMIT 1
     ) AS factor ON true
     WHERE leg.shipment_id = $1`,
    [shipmentId],
  )
  await updateEmissionsStatus(shipmentId, "calculated")
  return shipmentId
}

async function updateEmissionsStatus(shipmentId: string, status: EmissionsStatusType): Promise<void> {
  await testDatabase.pool.query(`UPDATE shipment SET emissions_status = $2 WHERE id = $1`, [shipmentId, status])
}

async function getEmissionsCalculated(shipmentId: string): Promise<EmissionsCalculatedType> {
  const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentId}/emissions`)
  expect(response.statusCode).toBe(200)
  const emissions = emissionsResponseSchema.parse(response.json())
  if (emissions.status === "calculated") {
    return emissions
  } else {
    throw new Error(`Expected calculated emissions, got ${emissions.status}`)
  }
}

async function createEmissionResultNextVersion(
  shipmentId: string,
  legSequence: number,
  amount: { tankToWheel: string; wellToWheel: string },
): Promise<void> {
  await testDatabase.pool.query(
    `INSERT INTO emission_result (
       shipment_id, leg_id, version, data_quality, factor_id, weight_kilogram, distance_kilometre,
       tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e
     )
     SELECT emission_result.shipment_id, emission_result.leg_id, emission_result.version + 1,
       emission_result.data_quality, emission_result.factor_id,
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
  it("return 200 with only the pending status for a shipment the worker has not calculated yet", async () => {
    const shipmentId = await createShipmentThroughApi()

    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentId}/emissions`)

    expect(response.statusCode).toBe(200)
    expect(emissionsResponseSchema.parse(response.json())).toEqual({ status: "pending" })
  })

  it("return 200 with one result per leg in sequence order, and their total, once calculated", async () => {
    const shipmentId = await createShipmentCalculated()

    const emissions = await getEmissionsCalculated(shipmentId)

    expect(emissions.all_result.map((result) => result.leg_sequence)).toEqual([1, 2])
    expect(emissions.all_result.map((result) => result.tank_to_wheel_kilogram_co2e)).toEqual([10, 20])
    expect(emissions.total).toEqual({ tank_to_wheel_kilogram_co2e: 30, well_to_wheel_kilogram_co2e: 36 })
  })

  it("count only the highest version of a recalculated leg, so the total does not double-count", async () => {
    const shipmentId = await createShipmentCalculated()
    await createEmissionResultNextVersion(shipmentId, 1, { tankToWheel: "100.000000", wellToWheel: "120.000000" })
    await createEmissionResultNextVersion(shipmentId, 1, { tankToWheel: "5.000000", wellToWheel: "6.000000" })

    const emissions = await getEmissionsCalculated(shipmentId)

    expect(emissions.all_result.map((result) => result.tank_to_wheel_kilogram_co2e)).toEqual([5, 20])
    expect(emissions.total).toEqual({ tank_to_wheel_kilogram_co2e: 25, well_to_wheel_kilogram_co2e: 30 })
  })

  it("return 200 with only the failed status for a shipment the worker gave up on", async () => {
    const shipmentId = await createShipmentThroughApi()
    await updateEmissionsStatus(shipmentId, "failed")

    const response = await sendGetRequest(`/customer/${customerId}/shipment/${shipmentId}/emissions`)

    expect(response.statusCode).toBe(200)
    expect(emissionsResponseSchema.parse(response.json())).toEqual({ status: "failed" })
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
