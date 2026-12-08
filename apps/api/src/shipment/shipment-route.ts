import { createShipmentRequestSchema, errorResponseSchema, shipmentResponseSchema } from "@freight-emissions-lab/shared"
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod"
import type { Kysely } from "kysely"
import { z } from "zod"
import type { DatabaseType } from "@/database/database.js"
import { sendShipmentError } from "@/shipment/send-shipment-error.js"
import { createShipment } from "@/shipment/create-shipment.js"

const bigintMaximum = 9223372036854775807n

const customerPathSchema = z.object({
  customer_id: z
    .string()
    .regex(/^[1-9][0-9]{0,18}$/, { abort: true })
    .refine((value) => BigInt(value) <= bigintMaximum),
})

export function buildShipmentRoute(database: Kysely<DatabaseType>): FastifyPluginAsyncZod {
  return async function handleShipmentRoute(app) {
    app.post(
      "/customer/:customer_id/shipment",
      {
        schema: {
          params: customerPathSchema,
          body: createShipmentRequestSchema,
          response: {
            201: shipmentResponseSchema,
            "4xx": errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const customerId = request.params.customer_id
        const result = await createShipment(database, customerId, request.body)
        return result.match(
          (shipment) =>
            reply.code(201).header("location", `/customer/${customerId}/shipment/${shipment.id}`).send(shipment),
          (error) => sendShipmentError(request, reply, error),
        )
      },
    )
  }
}
