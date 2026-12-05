import type { FieldErrorType } from "@freight-emissions-lab/shared"
import { hasZodFastifySchemaValidationErrors } from "@fastify/type-provider-zod"
import type { FastifyError, FastifyReply, FastifyRequest } from "fastify"

export function buildProblemCountMessage(allFieldError: FieldErrorType[]): string {
  if (allFieldError.length === 1) {
    return "The request has 1 problem."
  } else {
    return `The request has ${allFieldError.length} problems.`
  }
}

// Every failure that reaches Fastify (validation, broken JSON, thrown errors) leaves through here.
export function handleError(error: FastifyError, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  const status = error.statusCode ?? 500
  if (hasZodFastifySchemaValidationErrors(error)) {
    return handleValidationError(error, request, reply)
  } else if (status < 500) {
    request.log.info({ err: error }, "request refused by Fastify")
    return reply.code(status).send({ code: "request_invalid", message: error.message, request_id: request.id })
  } else {
    request.log.error({ err: error }, "request failed")
    return reply.code(500).send({
      code: "error_internal",
      message: "An internal error occurred. Quote the request id when asking for help.",
      request_id: request.id,
    })
  }
}

function handleValidationError(
  error: FastifyError & { validation: { instancePath: string; keyword: string; message?: string }[] },
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  request.log.info({ allIssue: error.validation, context: error.validationContext }, "request failed validation")
  if (error.validationContext === "params") {
    return reply.code(404).send({ code: "not_found", message: "Nothing exists at this address", request_id: request.id })
  } else {
    const allFieldError = error.validation.map((issue) => ({
      path: issue.instancePath.replace(/^\//, "").replaceAll("/", "."),
      code: issue.keyword,
      message: issue.message ?? "Invalid value",
    }))
    return reply.code(422).send({
      code: "validation_failed",
      message: buildProblemCountMessage(allFieldError),
      request_id: request.id,
      all_error: allFieldError,
    })
  }
}
