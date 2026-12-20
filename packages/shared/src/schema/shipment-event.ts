import { z } from "zod"

export const shipmentCreatedEventSchema = z.object({
  event_id: z.uuid(),
  event_type: z.literal("shipment.created"),
  schema_version: z.literal(1),
  occurred_at: z.iso.datetime({ offset: true }),
  shipment_id: z.uuid(),
})
export type ShipmentCreatedEventType = z.infer<typeof shipmentCreatedEventSchema>
