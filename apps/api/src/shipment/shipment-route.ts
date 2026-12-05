import { createShipmentRequestSchema, errorResponseSchema, shipmentResponseSchema } from "@freight-emissions-lab/shared"
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod"
import type pg from "pg"
import { z } from "zod"
import { sendShipmentError } from "./send-shipment-error.js"
import { createShipment } from "./create-shipment.js"

const customerPathSchema = z.object({
  customer_id: z.string().regex(/^[1-9][0-9]*$/),
})

export function buildShipmentRoute(pool: pg.Pool): FastifyPluginAsyncZod {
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
        const result = await createShipment(pool, customerId, request.body)
        return result.match(
          (shipment) =>
            reply.code(201).header("location", `/customer/${customerId}/shipment/${shipment.id}`).send(shipment),
          (error) => sendShipmentError(request, reply, error),
        )
      },
    )
  }
}
