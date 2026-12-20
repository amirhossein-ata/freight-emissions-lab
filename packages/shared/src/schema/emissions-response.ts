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

const emissionsPendingSchema = z.object({ status: z.literal("pending") })

const emissionsFailedSchema = z.object({ status: z.literal("failed") })

export const emissionsResponseSchema = z.discriminatedUnion("status", [
  emissionsPendingSchema,
  emissionsCalculatedSchema,
  emissionsFailedSchema,
])
export type EmissionsResponseType = z.infer<typeof emissionsResponseSchema>
