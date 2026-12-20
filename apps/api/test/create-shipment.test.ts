import { errorResponseSchema, shipmentCreatedEventSchema, shipmentResponseSchema } from "@freight-emissions-lab/shared"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { buildDatabase } from "@freight-emissions-lab/database"
import { buildServer } from "@/server.ts"
import { buildShipmentRoute } from "@/shipment/shipment-route.ts"
import { deleteAllNonReferenceRow } from "@freight-emissions-lab/database/test-support/delete-all-non-reference-row"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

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

async function calculateRowCount(table: "shipment" | "leg" | "emission_result" | "outbox"): Promise<number> {
  const result = await testDatabase.pool.query<{ count: string }>(`SELECT count(*) FROM ${table}`)
  return Number(result.rows[0]!.count)
}

describe("POST /customer/:customer_id/shipment", () => {
  it("create the shipment and its legs, pending and with no results, and return 201 with the full shipment", async () => {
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
    expect(await calculateRowCount("emission_result")).toBe(0)
    const status = await testDatabase.pool.query<{ emissions_status: string }>(
      `SELECT emissions_status FROM shipment WHERE id = $1`,
      [shipment.id],
    )
    expect(status.rows[0]!.emissions_status).toBe("pending")
  })

  it("write exactly one unpublished outbox row whose payload is a valid shipment.created event", async () => {
    const response = await sendShipmentRequest(buildRequest())
    const shipment = shipmentResponseSchema.parse(response.json())

    const result = await testDatabase.pool.query<{
      event_id: string
      aggregate_id: string
      event_type: string
      payload: unknown
      published_at: Date | null
    }>(`SELECT event_id, aggregate_id, event_type, payload, published_at FROM outbox`)

    expect(result.rows).toHaveLength(1)
    const row = result.rows[0]!
    const event = shipmentCreatedEventSchema.parse(row.payload)
    expect(event).toMatchObject({ event_id: row.event_id, shipment_id: shipment.id, schema_version: 1 })
    expect(row).toMatchObject({ aggregate_id: shipment.id, event_type: "shipment.created", published_at: null })
  })

  it("give each event its own id", async () => {
    await sendShipmentRequest(buildRequest({ reference: "PO-1" }))
    await sendShipmentRequest(buildRequest({ reference: "PO-2" }))

    const result = await testDatabase.pool.query<{ count: string }>(`SELECT count(DISTINCT event_id) FROM outbox`)
    expect(Number(result.rows[0]!.count)).toBe(2)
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
    expect(await calculateRowCount("outbox")).toBe(0)
  })

  it("return 422 when no factor is valid on the shipment date, and write nothing", async () => {
    const response = await sendShipmentRequest(buildRequest({ shipment_date: "2022-12-31" }))

    expect(response.statusCode).toBe(422)
    const body = errorResponseSchema.parse(response.json())
    expect(body.code).toBe("emission_factor_missing")
    expect(body.all_error?.map((error) => error.path)).toEqual(["all_leg.0.mode", "all_leg.1.mode"])
    expect(await calculateRowCount("shipment")).toBe(0)
    expect(await calculateRowCount("outbox")).toBe(0)
  })

  it("return 409 for a reference the customer already used, ignoring case", async () => {
    await sendShipmentRequest(buildRequest({ reference: "PO-1042" }))

    const response = await sendShipmentRequest(buildRequest({ reference: "po-1042" }))

    expect(response.statusCode).toBe(409)
    expect(errorResponseSchema.parse(response.json()).code).toBe("reference_duplicate")
    expect(await calculateRowCount("shipment")).toBe(1)
    expect(await calculateRowCount("outbox")).toBe(1)
  })

  it("let exactly one of two simultaneous requests with the same reference win", async () => {
    const allResponse = await Promise.all([sendShipmentRequest(buildRequest()), sendShipmentRequest(buildRequest())])

    expect(allResponse.map((response) => response.statusCode).sort()).toEqual([201, 409])
    expect(await calculateRowCount("shipment")).toBe(1)
    expect(await calculateRowCount("leg")).toBe(2)
    expect(await calculateRowCount("outbox")).toBe(1)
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
