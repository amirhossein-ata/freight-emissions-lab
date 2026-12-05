import fastifySwagger from "@fastify/swagger"
import fastifySwaggerUi from "@fastify/swagger-ui"
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod"
import Fastify, { type FastifyServerOptions } from "fastify"
import { handleError } from "./error/error-handler.js"

export async function buildServer(logger: FastifyServerOptions["logger"], allRoute: FastifyPluginAsyncZod[]) {
  const app = Fastify({ logger, requestIdHeader: false, genReqId: generateRequestId })
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  app.setErrorHandler(handleError)
  await app.register(fastifySwagger, {
    openapi: { info: { title: "Freight Emissions Lab API", version: "0.1.0" } },
    transform: jsonSchemaTransform,
  })
  await app.register(fastifySwaggerUi, { routePrefix: "/documentation" })
  for (const route of allRoute) {
    await app.register(route)
  }
  return app
}

function generateRequestId(): string {
  return `request-${crypto.randomUUID()}`
}
