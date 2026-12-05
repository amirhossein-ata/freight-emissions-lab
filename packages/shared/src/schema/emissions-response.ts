import { z } from "zod"

const emissionAmountSchema = z.object({
  tank_to_wheel_kilogram_co2e: z.number(),
  well_to_wheel_kilogram_co2e: z.number(),
})

const legResultSchema = emissionAmountSchema.extend({
  leg_id: z.string(),
  leg_sequence: z.int(),
  calculated_at: z.iso.datetime({ offset: true }),
})

const emissionsCalculatedSchema = z.object({
  status: z.literal("calculated"),
  total: emissionAmountSchema,
  all_result: z.array(legResultSchema),
})

// The pending and failed members arrive with the outbox (ADR 0006).
export const emissionsResponseSchema = z.discriminatedUnion("status", [emissionsCalculatedSchema])
export type EmissionsResponseType = z.infer<typeof emissionsResponseSchema>
