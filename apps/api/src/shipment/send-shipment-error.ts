import { throwValueUnhandled, type ErrorResponseType } from "@freight-emissions-lab/shared"
import type { FastifyReply, FastifyRequest } from "fastify"
import { buildProblemCountMessage } from "@/error/error-handler.js"
import type { ShipmentErrorType } from "@/error/shipment-error.js"

type ErrorBodyType = Omit<ErrorResponseType, "request_id">

export function sendShipmentError(request: FastifyRequest, reply: FastifyReply, error: ShipmentErrorType): FastifyReply {
  request.log.info({ shipmentError: error }, "shipment request refused")
  const { status, body } = buildShipmentErrorResponse(error)
  return reply.code(status).send({ ...body, request_id: request.id })
}

function buildShipmentErrorResponse(error: ShipmentErrorType): { status: number; body: ErrorBodyType } {
  switch (error.type) {
    case "customer_not_found":
      return { status: 404, body: { code: "customer_not_found", message: "No customer with this id" } }
    case "shipment_not_found":
      return { status: 404, body: { code: "shipment_not_found", message: "No shipment with this id for this customer" } }
    case "reference_duplicate":
      return {
        status: 409,
        body: {
          code: "reference_duplicate",
          message: `This customer already has a shipment with reference ${error.reference}`,
        },
      }
    case "location_invalid":
      return {
        status: 422,
        body: { code: "location_invalid", message: buildProblemCountMessage(error.allFieldError), all_error: error.allFieldError },
      }
    case "emission_factor_missing":
      return {
        status: 422,
        body: {
          code: "emission_factor_missing",
          message: buildProblemCountMessage(error.allFieldError),
          all_error: error.allFieldError,
        },
      }
    default:
      return throwValueUnhandled(error)
  }
}
