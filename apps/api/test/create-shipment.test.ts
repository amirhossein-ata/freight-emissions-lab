import { errorResponseSchema, shipmentResponseSchema } from "@freight-emissions-lab/shared"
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

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  app = await buildServer(false, [buildShipmentRoute(buildDatabase(testDatabase.pool))])
  const customer = await testDatabase.pool.query<{ id: string }>(
    `INSERT INTO customer (name) VALUES ('Create shipment test customer') RETURNING id`,
  )
  customerId = customer.rows[0]!.id
})

beforeEach(async () => {
  await deleteAllNonReferenceRow(testDatabase.pool)
})

afterAll(async () => {
  await app.close()
  await deleteTestDatabase(testDatabase)
})

function buildRequest(override: Record<string, unknown> = {}) {
  return {
    reference: "PO-1042",
    direction: "inbound",
    weight_kilogram: 5000,
    shipment_date: "2026-11-20",
    all_leg: [
      { sequence: 1, mode: "sea", origin_code: "CNSHA", destination_code: "NLRTM" },
      { sequence: 2, mode: "road", origin_code: "NLRTM", destination_code: "DEDUI" },
    ],
    ...override,
  }
}

async function sendShipmentRequest(body: unknown, targetCustomerId: string = customerId) {
  return app.inject({ method: "POST", url: `/customer/${targetCustomerId}/shipment`, payload: body as object })
}

async function calculateRowCount(table: "shipment" | "leg" | "emission_result"): Promise<number> {
  const result = await testDatabase.pool.query<{ count: string }>(`SELECT count(*) FROM ${table}`)
  return Number(result.rows[0]!.count)
}

describe("POST /customer/:customer_id/shipment", () => {
  it("create the shipment, its legs and their results, and return 201 with the full shipment", async () => {
    const response = await sendShipmentRequest(buildRequest())

    expect(response.statusCode).toBe(201)
    const shipment = shipmentResponseSchema.parse(response.json())
    expect(response.headers["location"]).toBe(`/customer/${customerId}/shipment/${shipment.id}`)
    expect(shipment).toMatchObject({ customer_id: customerId, reference: "PO-1042", weight_kilogram: 5000 })
    expect(shipment.all_leg.map((leg) => [leg.sequence, leg.origin.code, leg.destination.code])).toEqual([
      [1, "CNSHA", "NLRTM"],
      [2, "NLRTM", "DEDUI"],
    ])
    expect(shipment.all_leg[0]!.origin.name).toBe("Shanghai")
    expect(await calculateRowCount("leg")).toBe(2)
    expect(await calculateRowCount("emission_result")).toBe(2)
  })

  it("store each result against its own leg, calculated from the stored distance", async () => {
    const response = await sendShipmentRequest(buildRequest())
    const shipment = shipmentResponseSchema.parse(response.json())

    const result = await testDatabase.pool.query<{
      sequence: number
      leg_distance: string
      result_distance: string
      tank_to_wheel_kilogram_co2e: string
    }>(
      `SELECT leg.sequence, leg.distance_kilometre AS leg_distance,
           emission_result.distance_kilometre AS result_distance, emission_result.tank_to_wheel_kilogram_co2e
       FROM emission_result JOIN leg ON leg.id = emission_result.leg_id
       WHERE leg.shipment_id = $1 ORDER BY leg.sequence`,
      [shipment.id],
    )
    const legRoad = result.rows[1]!
    expect(legRoad.result_distance).toBe(legRoad.leg_distance)
    // 5 tonnes × road 64 grams per tonne-kilometre
    expect(Number(legRoad.tank_to_wheel_kilogram_co2e)).toBeCloseTo((Number(legRoad.leg_distance) * 5 * 64) / 1000, 5)
  })

  it("store every first result as version 1", async () => {
    const response = await sendShipmentRequest(buildRequest())
    const shipment = shipmentResponseSchema.parse(response.json())

    const result = await testDatabase.pool.query<{ version: number }>(
      `SELECT version FROM emission_result WHERE shipment_id = $1`,
      [shipment.id],
    )
    expect(result.rows.map((row) => row.version)).toEqual([1, 1])
  })

  it("pick the emission factor with the latest valid_from on or before the shipment date", async () => {
    await testDatabase.pool.query(
      `INSERT INTO emission_factor (mode, tank_to_wheel_gram_per_tonne_kilometre, well_to_wheel_gram_per_tonne_kilometre, source, valid_from)
       VALUES ('road', 50, 70, 'Newer road factor for the test', '2026-11-20'),
              ('road', 10, 20, 'Future road factor for the test', '2026-11-21')`,
    )
    try {
      await sendShipmentRequest(buildRequest())
      const result = await testDatabase.pool.query<{ source: string }>(
        `SELECT emission_factor.source FROM emission_result
         JOIN emission_factor ON emission_factor.id = emission_result.factor_id
         WHERE emission_factor.mode = 'road'`,
      )
      expect(result.rows.map((row) => row.source)).toEqual(["Newer road factor for the test"])
    } finally {
      await deleteAllNonReferenceRow(testDatabase.pool)
      await testDatabase.pool.query(`DELETE FROM emission_factor WHERE source LIKE '% road factor for the test'`)
    }
  })

  it("return 422 with every unknown location code, and write nothing", async () => {
    const allLeg = [
      { sequence: 1, mode: "sea", origin_code: "CNXXX", destination_code: "NLRTM" },
      { sequence: 2, mode: "road", origin_code: "NLRTM", destination_code: "DEZZZ" },
    ]

    const response = await sendShipmentRequest(buildRequest({ all_leg: allLeg }))

    expect(response.statusCode).toBe(422)
    const body = errorResponseSchema.parse(response.json())
    expect(body.code).toBe("location_invalid")
    expect(body.all_error?.map((error) => error.path)).toEqual(["all_leg.0.origin_code", "all_leg.1.destination_code"])
    expect(await calculateRowCount("shipment")).toBe(0)
  })

  it("return 422 when no factor is valid on the shipment date, and write nothing", async () => {
    const response = await sendShipmentRequest(buildRequest({ shipment_date: "2022-12-31" }))

    expect(response.statusCode).toBe(422)
    const body = errorResponseSchema.parse(response.json())
    expect(body.code).toBe("emission_factor_missing")
    expect(body.all_error?.map((error) => error.path)).toEqual(["all_leg.0.mode", "all_leg.1.mode"])
    expect(await calculateRowCount("shipment")).toBe(0)
  })

  it("return 409 for a reference the customer already used, ignoring case", async () => {
    await sendShipmentRequest(buildRequest({ reference: "PO-1042" }))

    const response = await sendShipmentRequest(buildRequest({ reference: "po-1042" }))

    expect(response.statusCode).toBe(409)
    expect(errorResponseSchema.parse(response.json()).code).toBe("reference_duplicate")
    expect(await calculateRowCount("shipment")).toBe(1)
  })

  it("let exactly one of two simultaneous requests with the same reference win", async () => {
    const allResponse = await Promise.all([sendShipmentRequest(buildRequest()), sendShipmentRequest(buildRequest())])

    expect(allResponse.map((response) => response.statusCode).sort()).toEqual([201, 409])
    expect(await calculateRowCount("shipment")).toBe(1)
    expect(await calculateRowCount("leg")).toBe(2)
  })

  it("return 404 for a customer that does not exist, or an id that is not a number", async () => {
    expect((await sendShipmentRequest(buildRequest(), "999999")).statusCode).toBe(404)
    expect((await sendShipmentRequest(buildRequest(), "abc")).statusCode).toBe(404)
    expect((await sendShipmentRequest(buildRequest(), "9223372036854775808")).statusCode).toBe(404)
    expect((await sendShipmentRequest(buildRequest(), "99999999999999999999")).statusCode).toBe(404)
  })

  it("return 422 with every Zod problem and its path", async () => {
    const response = await sendShipmentRequest(buildRequest({ weight_kilogram: 0, direction: "sideways" }))

    expect(response.statusCode).toBe(422)
    const body = errorResponseSchema.parse(response.json())
    expect(body.code).toBe("validation_failed")
    expect(body.all_error?.map((error) => error.path).sort()).toEqual(["direction", "weight_kilogram"])
    expect(body.request_id).toBe(response.json().request_id)
  })

  it("return 400 for a body that is not JSON", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/customer/${customerId}/shipment`,
      headers: { "content-type": "application/json" },
      payload: "{ not json",
    })

    expect(response.statusCode).toBe(400)
    expect(errorResponseSchema.parse(response.json()).code).toBe("request_invalid")
  })
})
