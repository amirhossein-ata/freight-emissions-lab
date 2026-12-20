import pg from "pg"
import { buildDatabase, watchPoolError } from "@freight-emissions-lab/database"
import { buildServer } from "@/server.js"
import { buildShipmentRoute } from "@/shipment/shipment-route.js"

const pool = new pg.Pool({
  connectionString: process.env["DATABASE_URL"],
  max: Number(process.env["DATABASE_POOL_SIZE"] ?? 10),
})
const database = buildDatabase(pool)
const app = await buildServer({ level: process.env["LOG_LEVEL"] ?? "info" }, [buildShipmentRoute(database)])
watchPoolError(pool, (error) => {
  app.log.error({ err: error }, "database connection failed")
})

async function stopServer(): Promise<void> {
  await app.close()
  await database.destroy()
}

process.once("SIGTERM", stopServer)
process.once("SIGINT", stopServer)

await app.listen({ host: "0.0.0.0", port: Number(process.env["PORT"] ?? 3000) })
