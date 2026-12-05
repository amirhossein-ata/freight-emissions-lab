import { z } from "zod"
import { directionSchema, transportModeSchema } from "../value-list.js"

// The largest values the numeric columns hold: shipment.weight_kilogram is numeric(12, 3).
const maximumWeightKilogram = 999_999_999.999

// UN/LOCODE: two letters for the country, then three letters or digits 2 to 9.
const locationCodeSchema = z.string().regex(/^[A-Z]{2}[A-Z2-9]{3}$/, "Must be a 5-character UN/LOCODE, such as NLRTM")

const legRequestSchema = z
  .object({
    sequence: z.int().min(1),
    mode: transportModeSchema,
    origin_code: locationCodeSchema,
    destination_code: locationCodeSchema,
  })
  .refine((leg) => leg.origin_code !== leg.destination_code, {
    message: "A leg must end somewhere other than where it starts",
    path: ["destination_code"],
  })
export type LegRequest = z.infer<typeof legRequestSchema>

function validateLegChain(allLeg: LegRequest[], context: z.RefinementCtx): void {
  allLeg.forEach((leg, index) => {
    validateLegSequence(leg, index, context)
    validateLegConnection(allLeg, index, context)
  })
}

function validateLegSequence(leg: LegRequest, index: number, context: z.RefinementCtx): void {
  if (leg.sequence === index + 1) {
    return
  } else {
    context.addIssue({
      code: "custom",
      path: [index, "sequence"],
      message: `Legs must be numbered 1, 2, 3 in order without gaps; expected ${index + 1}`,
    })
  }
}

function validateLegConnection(allLeg: LegRequest[], index: number, context: z.RefinementCtx): void {
  const previousLeg = allLeg[index - 1]
  if (previousLeg === undefined || previousLeg.destination_code === allLeg[index]!.origin_code) {
    return
  } else {
    context.addIssue({
      code: "custom",
      path: [index, "origin_code"],
      message: `Must start where leg ${index} ended (${previousLeg.destination_code})`,
    })
  }
}

export const createShipmentRequestSchema = z.object({
  reference: z.string().trim().min(1).max(100),
  direction: directionSchema,
  weight_kilogram: z.number().positive().max(maximumWeightKilogram),
  shipment_date: z.iso.date(),
  all_leg: z.array(legRequestSchema).min(1).max(20).superRefine(validateLegChain),
})
export type CreateShipmentRequest = z.infer<typeof createShipmentRequestSchema>
