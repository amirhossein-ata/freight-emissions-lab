import { z } from "zod"
import { directionSchema, transportModeSchema } from "../value-list.js"

// The largest values the numeric columns hold: shipment.weight_kilogram is numeric(12, 3).
const weightKilogramMaximum = 999_999_999.999

// UN/LOCODE: two letters for the country, then three letters or digits 2 to 9.
const locationCodeSchema = z.string().regex(/^[A-Z]{2}[A-Z2-9]{3}$/, "Must be a 5-character UN/LOCODE, such as NLRTM")

function validateLegEnd(leg: { origin_code: string; destination_code: string }, context: z.RefinementCtx): void {
  if (leg.origin_code === leg.destination_code) {
    context.addIssue({
      code: "custom",
      path: ["destination_code"],
      message: "A leg must end somewhere other than where it starts",
    })
  } else {
    return
  }
}

const legRequestSchema = z
  .object({
    sequence: z.int().min(1),
    mode: transportModeSchema,
    origin_code: locationCodeSchema,
    destination_code: locationCodeSchema,
  })
  .superRefine(validateLegEnd)
export type LegRequestType = z.infer<typeof legRequestSchema>

function validateLegChain(allLeg: LegRequestType[], context: z.RefinementCtx): void {
  allLeg.forEach((leg, index) => {
    validateLegSequence(leg, index, context)
    validateLegConnection(allLeg, index, context)
  })
}

function validateLegSequence(leg: LegRequestType, index: number, context: z.RefinementCtx): void {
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

function validateLegConnection(allLeg: LegRequestType[], index: number, context: z.RefinementCtx): void {
  const legPrevious = allLeg[index - 1]
  if (legPrevious === undefined || legPrevious.destination_code === allLeg[index]!.origin_code) {
    return
  } else {
    context.addIssue({
      code: "custom",
      path: [index, "origin_code"],
      message: `Must start where leg ${index} ended (${legPrevious.destination_code})`,
    })
  }
}

export const createShipmentRequestSchema = z.object({
  reference: z.string().trim().min(1).max(100),
  direction: directionSchema,
  weight_kilogram: z.number().positive().max(weightKilogramMaximum),
  shipment_date: z.iso.date(),
  all_leg: z.array(legRequestSchema).min(1).max(20).superRefine(validateLegChain),
})
export type CreateShipmentRequestType = z.infer<typeof createShipmentRequestSchema>
