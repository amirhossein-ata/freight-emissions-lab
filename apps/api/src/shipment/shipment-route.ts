import {
  createShipmentRequestSchema,
  emissionsResponseSchema,
  errorResponseSchema,
  shipmentResponseSchema,
} from "@freight-emissions-lab/shared"
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod"
import type { Kysely } from "kysely"
import { z } from "zod"
import type { DatabaseType } from "@freight-emissions-lab/database"
import { sendShipmentError } from "@/shipment/send-shipment-error.js"
import { createShipment } from "@/shipment/create-shipment.js"
import { getShipment, getShipmentEmissions } from "@/shipment/get-shipment.js"

const bigintMaximum = 9223372036854775807n

const customerPathSchema = z.object({
  customer_id: z
    .string()
    .regex(/^[1-9][0-9]{0,18}$/, { abort: true })
    .refine((value) => BigInt(value) <= bigintMaximum),
})

const shipmentPathSchema = customerPathSchema.extend({
  id: z.uuid(),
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

    app.get(
      "/customer/:customer_id/shipment/:id",
      {
        schema: {
          params: shipmentPathSchema,
          response: {
            200: shipmentResponseSchema,
            "4xx": errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await getShipment(database, request.params.customer_id, request.params.id)
        return result.match(
          (shipment) => reply.code(200).send(shipment),
          (error) => sendShipmentError(request, reply, error),
        )
      },
    )

    app.get(
      "/customer/:customer_id/shipment/:id/emissions",
      {
        schema: {
          params: shipmentPathSchema,
          response: {
            200: emissionsResponseSchema,
            "4xx": errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await getShipmentEmissions(database, request.params.customer_id, request.params.id)
        return result.match(
          (emissions) => reply.code(200).send(emissions),
          (error) => sendShipmentError(request, reply, error),
        )
      },
    )
  }
}
