import type { ErrorResponse } from "@freight-emissions-lab/shared"
import type { FastifyReply, FastifyRequest } from "fastify"
import { buildProblemCountMessage } from "../error/error-handler.js"
import type { ShipmentError } from "../error/shipment-error.js"

type ErrorBody = Omit<ErrorResponse, "request_id">

export function sendShipmentError(request: FastifyRequest, reply: FastifyReply, error: ShipmentError): FastifyReply {
  request.log.info({ shipmentError: error }, "shipment request refused")
  const { status, body } = buildShipmentErrorResponse(error)
  return reply.code(status).send({ ...body, request_id: request.id })
}

function buildShipmentErrorResponse(error: ShipmentError): { status: number; body: ErrorBody } {
  if (error.type === "customer_not_found") {
    return { status: 404, body: { code: "customer_not_found", message: "No customer with this id" } }
  } else if (error.type === "reference_duplicate") {
    return {
      status: 409,
      body: {
        code: "reference_duplicate",
        message: `This customer already has a shipment with reference ${error.reference}`,
      },
    }
  } else if (error.type === "location_invalid") {
    return {
      status: 422,
      body: { code: "location_invalid", message: buildProblemCountMessage(error.allFieldError), all_error: error.allFieldError },
    }
  } else {
    return {
      status: 422,
      body: {
        code: "emission_factor_missing",
        message: buildProblemCountMessage(error.allFieldError),
        all_error: error.allFieldError,
      },
    }
  }
}
