import { describe, expect, it } from "vitest"
import { createShipmentRequestSchema } from "../src/schema/create-shipment-request.ts"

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

function findAllIssuePath(input: unknown): string[] {
  const result = createShipmentRequestSchema.safeParse(input)
  if (result.success) {
    return []
  } else {
    return result.error.issues.map((issue) => issue.path.join("."))
  }
}

describe("createShipmentRequestSchema", () => {
  it("accept a valid request with two connected legs", () => {
    expect(createShipmentRequestSchema.safeParse(buildRequest()).success).toBe(true)
  })

  it("trim the reference before checking it", () => {
    const parsed = createShipmentRequestSchema.parse(buildRequest({ reference: "  PO-1042  " }))

    expect(parsed.reference).toBe("PO-1042")
    expect(findAllIssuePath(buildRequest({ reference: "   " }))).toEqual(["reference"])
  })

  it("reject a weight of zero, a negative weight, and one too large for the column", () => {
    expect(findAllIssuePath(buildRequest({ weight_kilogram: 0 }))).toEqual(["weight_kilogram"])
    expect(findAllIssuePath(buildRequest({ weight_kilogram: -1 }))).toEqual(["weight_kilogram"])
    expect(findAllIssuePath(buildRequest({ weight_kilogram: 1e12 }))).toEqual(["weight_kilogram"])
  })

  it("reject a date that does not exist", () => {
    expect(findAllIssuePath(buildRequest({ shipment_date: "2026-02-30" }))).toEqual(["shipment_date"])
  })

  it("reject a mode or direction outside the list", () => {
    expect(findAllIssuePath(buildRequest({ direction: "sideways" }))).toEqual(["direction"])
    const allLeg = [{ sequence: 1, mode: "teleport", origin_code: "CNSHA", destination_code: "NLRTM" }]
    expect(findAllIssuePath(buildRequest({ all_leg: allLeg }))).toEqual(["all_leg.0.mode"])
  })

  it("require at least one leg", () => {
    expect(findAllIssuePath(buildRequest({ all_leg: [] }))).toEqual(["all_leg"])
  })

  it("reject a code that is not a UN/LOCODE", () => {
    const allLeg = [{ sequence: 1, mode: "sea", origin_code: "cnsha", destination_code: "NLRTM" }]

    expect(findAllIssuePath(buildRequest({ all_leg: allLeg }))).toEqual(["all_leg.0.origin_code"])
  })

  it("reject a leg that ends where it starts", () => {
    const allLeg = [{ sequence: 1, mode: "sea", origin_code: "NLRTM", destination_code: "NLRTM" }]

    expect(findAllIssuePath(buildRequest({ all_leg: allLeg }))).toEqual(["all_leg.0.destination_code"])
  })

  it("reject sequences with a gap or out of order", () => {
    const allLeg = [
      { sequence: 1, mode: "sea", origin_code: "CNSHA", destination_code: "NLRTM" },
      { sequence: 3, mode: "road", origin_code: "NLRTM", destination_code: "DEDUI" },
    ]

    expect(findAllIssuePath(buildRequest({ all_leg: allLeg }))).toEqual(["all_leg.1.sequence"])
  })

  it("reject a leg that does not start where the previous one ended", () => {
    const allLeg = [
      { sequence: 1, mode: "sea", origin_code: "CNSHA", destination_code: "NLRTM" },
      { sequence: 2, mode: "road", origin_code: "BEANR", destination_code: "DEDUI" },
    ]

    expect(findAllIssuePath(buildRequest({ all_leg: allLeg }))).toEqual(["all_leg.1.origin_code"])
  })

  it("report every problem at once", () => {
    const allIssuePath = findAllIssuePath(buildRequest({ weight_kilogram: 0, direction: "sideways" }))

    expect(allIssuePath).toEqual(expect.arrayContaining(["weight_kilogram", "direction"]))
  })
})
