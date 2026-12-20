import { buildDatabase, watchPoolError } from "@freight-emissions-lab/database"
import pg from "pg"
import { pino } from "pino"
import { startRelay } from "@/relay.js"
import { waitForRelayLock } from "@/relay-lock.js"
import { startShipmentEventProducer } from "@/shipment-event-producer.js"

const outboxChannel = "outbox_row_created"
const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info" })
const connectionString = process.env["DATABASE_URL"]

const pool = new pg.Pool({ connectionString, max: 2 })
watchPoolError(pool, (error) => {
  logger.error({ err: error }, "database connection failed")
})
const database = buildDatabase(pool)

// One dedicated connection holds the advisory lock and listens. If it drops, the lock is gone and another
// relay may already be sending, so this process exits instead of carrying on unlocked.
const lockClient = new pg.Client({ connectionString })
lockClient.on("error", (error) => {
  logger.fatal({ err: error }, "lock connection lost; exiting so a restart can take the lock again")
  process.exit(1)
})
await lockClient.connect()
await waitForRelayLock(lockClient, 5_000, () => {
  logger.info("another relay holds the lock; waiting")
})
logger.info("relay lock acquired")

const producer = await startShipmentEventProducer(process.env["KAFKA_BOOTSTRAP_SERVER"] ?? "localhost:9092")
const relay = startRelay({
  database,
  publishAllMessage: producer.publishAllMessage,
  logger,
  batchSize: 100,
  safetyPollIntervalMillisecond: Number(process.env["RELAY_SAFETY_POLL_INTERVAL_MILLISECOND"] ?? 5_000),
  cleanupIntervalMillisecond: 60 * 60 * 1000,
})
lockClient.on("notification", relay.requestSend)
await lockClient.query(`LISTEN ${outboxChannel}`)

async function stopRelay(): Promise<void> {
  await relay.stop()
  await producer.stop()
  await lockClient.end()
  await database.destroy()
}

process.once("SIGTERM", stopRelay)
process.once("SIGINT", stopRelay)
