import { errorResponseSchema } from "@freight-emissions-lab/shared"
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"
import { buildServer } from "../src/server.ts"

// A route that exists only in this test, to drive every path through the error handler.
const handleProbeRoute: FastifyPluginAsyncZod = async (app) => {
  app.post(
    "/probe/:probe_id",
    {
      schema: {
        params: z.object({ probe_id: z.string().regex(/^[0-9]+$/) }),
        body: z.object({ weight_kilogram: z.number().positive(), label: z.string().min(1) }),
      },
    },
    async (request) => {
      if (request.body.label === "explode") {
        throw new Error("The probe exploded")
      } else {
        return { probe_id: request.params.probe_id }
      }
    },
  )
}

let app: FastifyInstance

beforeAll(async () => {
  app = await buildServer(false, [handleProbeRoute])
})

afterAll(async () => {
  await app.close()
})

async function sendProbeRequest(url: string, payload: string) {
  return app.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload })
}

describe("the error handler", () => {
  it("let a valid request through", async () => {
    const response = await sendProbeRequest("/probe/7", JSON.stringify({ weight_kilogram: 1, label: "ok" }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ probe_id: "7" })
  })

  it("return 400 for a body that is not JSON", async () => {
    const response = await sendProbeRequest("/probe/7", "{ not json")

    expect(response.statusCode).toBe(400)
    expect(errorResponseSchema.parse(response.json()).code).toBe("request_invalid")
  })

  it("return 404 for a URL parameter that fails its schema", async () => {
    const response = await sendProbeRequest("/probe/abc", JSON.stringify({ weight_kilogram: 1, label: "ok" }))

    expect(response.statusCode).toBe(404)
    expect(errorResponseSchema.parse(response.json()).code).toBe("not_found")
  })

  it("return 422 with every Zod problem and its path", async () => {
    const response = await sendProbeRequest("/probe/7", JSON.stringify({ weight_kilogram: 0, label: "" }))

    expect(response.statusCode).toBe(422)
    const body = errorResponseSchema.parse(response.json())
    expect(body.code).toBe("validation_failed")
    expect(body.all_error?.map((error) => error.path).sort()).toEqual(["label", "weight_kilogram"])
  })

  it("return 500 with the request id and no internal detail for anything thrown", async () => {
    const response = await sendProbeRequest("/probe/7", JSON.stringify({ weight_kilogram: 1, label: "explode" }))

    expect(response.statusCode).toBe(500)
    const body = errorResponseSchema.parse(response.json())
    expect(body.code).toBe("error_internal")
    expect(body.request_id).toMatch(/^request-/)
    expect(response.body).not.toContain("exploded")
  })

  it("publish the routes in the Swagger document", async () => {
    const response = await app.inject({ method: "GET", url: "/documentation/json" })

    expect(Object.keys(response.json().paths)).toEqual(["/probe/{probe_id}"])
  })
})
