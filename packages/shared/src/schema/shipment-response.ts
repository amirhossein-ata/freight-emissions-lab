import { z } from "zod"
import { directionSchema, transportModeSchema } from "../value-list.js"

const locationResponseSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
})

const legResponseSchema = z.object({
  id: z.string(),
  sequence: z.int(),
  mode: transportModeSchema,
  origin: locationResponseSchema,
  destination: locationResponseSchema,
  distance_kilometre: z.number(),
})

export const shipmentResponseSchema = z.object({
  id: z.string(),
  customer_id: z.string(),
  reference: z.string(),
  direction: directionSchema,
  weight_kilogram: z.number(),
  shipment_date: z.iso.date(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
  all_leg: z.array(legResponseSchema),
})
export type ShipmentResponseType = z.infer<typeof shipmentResponseSchema>
