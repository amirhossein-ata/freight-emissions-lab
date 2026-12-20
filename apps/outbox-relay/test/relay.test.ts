import { buildDatabase, type DatabaseType } from "@freight-emissions-lab/database"
import { deleteAllNonReferenceRow } from "@freight-emissions-lab/database/test-support/delete-all-non-reference-row"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"
import type { Kysely } from "kysely"
import pg from "pg"
import { pino } from "pino"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import {
  deleteAllOutboxRowPublishedBeforeRetention,
  sendOutboxBatch,
  startRelay,
  type OutboxMessageType,
} from "@/relay.ts"
import { isRelayLockAcquired } from "@/relay-lock.ts"
import { startShipmentEventProducer, type ShipmentEventProducerType } from "@/shipment-event-producer.ts"
import { consumeShipmentEvent, startKafkaContainer, type KafkaTestType } from "@test/kafka-container.ts"

let testDatabase: TestDatabaseType
let database: Kysely<DatabaseType>
let kafka: KafkaTestType
let producer: ShipmentEventProducerType
const logger = pino({ level: "silent" })

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  database = buildDatabase(testDatabase.pool)
  kafka = await startKafkaContainer()
  producer = await startShipmentEventProducer(kafka.bootstrapServer)
})

beforeEach(async () => {
  await deleteAllNonReferenceRow(testDatabase.pool)
})

afterAll(async () => {
  await producer.stop()
  await kafka.container.stop()
  await deleteTestDatabase(testDatabase)
})

async function createOutboxRow(shipmentId: string = crypto.randomUUID()): Promise<string> {
  const eventId = crypto.randomUUID()
  const payload = {
    event_id: eventId,
    event_type: "shipment.created",
    schema_version: 1,
    occurred_at: new Date().toISOString(),
    shipment_id: shipmentId,
  }
  await testDatabase.pool.query(
    `INSERT INTO outbox (event_id, aggregate_id, event_type, payload) VALUES ($1, $2, 'shipment.created', $3)`,
    [eventId, shipmentId, payload],
  )
  return eventId
}

async function findAllEventIdUnpublished(): Promise<string[]> {
  const result = await testDatabase.pool.query<{ event_id: string }>(
    `SELECT event_id FROM outbox WHERE published_at IS NULL ORDER BY id`,
  )
  return result.rows.map((row) => row.event_id)
}

async function waitUntilOutboxEmptyOfUnpublished(timeoutMillisecond: number): Promise<number> {
  const startedAt = Date.now()
  while ((await findAllEventIdUnpublished()).length > 0 && Date.now() - startedAt < timeoutMillisecond) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return Date.now() - startedAt
}

describe("sendOutboxBatch", () => {
  it("send every unpublished row to shipment-event keyed by shipment id, oldest first, then mark it published", async () => {
    const shipmentId = crypto.randomUUID()
    const eventIdFirst = await createOutboxRow(shipmentId)
    const eventIdSecond = await createOutboxRow(shipmentId)
    const eventIdOther = await createOutboxRow()

    const sentCount = await sendOutboxBatch(database, producer.publishAllMessage, 100)

    expect(sentCount).toBe(3)
    expect(await findAllEventIdUnpublished()).toEqual([])
    const allMessage = await consumeShipmentEvent(kafka.bootstrapServer, 3)
    const allMessageOfShipment = allMessage.filter((message) => message.key === shipmentId)
    expect(allMessageOfShipment.map((message) => message.eventId)).toEqual([eventIdFirst, eventIdSecond])
    expect(JSON.parse(allMessageOfShipment[0]!.value)).toMatchObject({ event_id: eventIdFirst, shipment_id: shipmentId })
    expect(allMessage.map((message) => message.eventId)).toContain(eventIdOther)
  })

  it("leave the rows unpublished when Kafka refuses them, so the next batch sends them again", async () => {
    const eventId = await createOutboxRow()
    const publishRefused = async (): Promise<void> => {
      throw new Error("Broker unavailable")
    }

    await expect(sendOutboxBatch(database, publishRefused, 100)).rejects.toThrow("Broker unavailable")

    expect(await findAllEventIdUnpublished()).toEqual([eventId])
  })

  it("send the same event id again after a crash between the send and the commit", async () => {
    const eventId = await createOutboxRow()
    const allMessageSent: OutboxMessageType[] = []
    const publishThenCrash = async (allMessage: OutboxMessageType[]): Promise<void> => {
      allMessageSent.push(...allMessage)
      throw new Error("Process killed after the send")
    }
    const publishRecording = async (allMessage: OutboxMessageType[]): Promise<void> => {
      allMessageSent.push(...allMessage)
    }

    await expect(sendOutboxBatch(database, publishThenCrash, 100)).rejects.toThrow()
    await sendOutboxBatch(database, publishRecording, 100)

    expect(allMessageSent.map((message) => message.headers.event_id)).toEqual([eventId, eventId])
    expect(await findAllEventIdUnpublished()).toEqual([])
  })

  it("take no row another transaction has locked, instead of waiting for it", async () => {
    const eventIdLocked = await createOutboxRow()
    const eventIdFree = await createOutboxRow()
    const client = await testDatabase.pool.connect()
    try {
      await client.query("BEGIN")
      await client.query(`SELECT id FROM outbox WHERE event_id = $1 FOR UPDATE`, [eventIdLocked])
      const allMessageSent: OutboxMessageType[] = []

      await sendOutboxBatch(database, async (allMessage) => void allMessageSent.push(...allMessage), 100)

      expect(allMessageSent.map((message) => message.headers.event_id)).toEqual([eventIdFree])
    } finally {
      await client.query("ROLLBACK")
      client.release()
    }
  })
})

describe("startRelay", () => {
  it("send a row within a second of its commit when woken by the notification, long before the safety poll", async () => {
    const listenClient = new pg.Client(testDatabase.connection)
    await listenClient.connect()
    const relay = startRelay({
      database,
      publishAllMessage: producer.publishAllMessage,
      logger,
      batchSize: 100,
      safetyPollIntervalMillisecond: 60_000,
      cleanupIntervalMillisecond: 60_000,
    })
    try {
      listenClient.on("notification", relay.requestSend)
      await listenClient.query("LISTEN outbox_row_created")
      await new Promise((resolve) => setTimeout(resolve, 200))

      await createOutboxRow()
      const waitedMillisecond = await waitUntilOutboxEmptyOfUnpublished(5_000)

      expect(await findAllEventIdUnpublished()).toEqual([])
      expect(waitedMillisecond).toBeLessThan(1_000)
    } finally {
      await relay.stop()
      await listenClient.end()
    }
  })

  it("send rows committed while nobody was listening on the next safety poll", async () => {
    const relay = startRelay({
      database,
      publishAllMessage: producer.publishAllMessage,
      logger,
      batchSize: 100,
      safetyPollIntervalMillisecond: 300,
      cleanupIntervalMillisecond: 60_000,
    })
    try {
      await new Promise((resolve) => setTimeout(resolve, 100))

      await createOutboxRow()
      await waitUntilOutboxEmptyOfUnpublished(5_000)

      expect(await findAllEventIdUnpublished()).toEqual([])
    } finally {
      await relay.stop()
    }
  })

  it("keep sending batch after batch until the backlog is empty", async () => {
    for (let index = 0; index < 25; index++) {
      await createOutboxRow()
    }
    const allBatchSize: number[] = []
    const relay = startRelay({
      database,
      publishAllMessage: async (allMessage) => void allBatchSize.push(allMessage.length),
      logger,
      batchSize: 10,
      safetyPollIntervalMillisecond: 60_000,
      cleanupIntervalMillisecond: 60_000,
    })
    try {
      await waitUntilOutboxEmptyOfUnpublished(5_000)

      expect(allBatchSize).toEqual([10, 10, 5])
    } finally {
      await relay.stop()
    }
  })
})

describe("relay lock", () => {
  it("let only one relay hold the lock, and free it when that relay's connection closes", async () => {
    const clientFirst = new pg.Client(testDatabase.connection)
    const clientSecond = new pg.Client(testDatabase.connection)
    await clientFirst.connect()
    await clientSecond.connect()
    try {
      expect(await isRelayLockAcquired(clientFirst)).toBe(true)
      expect(await isRelayLockAcquired(clientSecond)).toBe(false)

      await clientFirst.end()

      expect(await isRelayLockAcquired(clientSecond)).toBe(true)
    } finally {
      await clientSecond.end()
    }
  })
})

describe("deleteAllOutboxRowPublishedBeforeRetention", () => {
  it("delete rows published more than 30 days ago, and keep newer and unpublished rows", async () => {
    const eventIdOld = await createOutboxRow()
    const eventIdRecent = await createOutboxRow()
    const eventIdUnpublished = await createOutboxRow()
    await testDatabase.pool.query(`UPDATE outbox SET published_at = now() - interval '31 days' WHERE event_id = $1`, [
      eventIdOld,
    ])
    await testDatabase.pool.query(`UPDATE outbox SET published_at = now() - interval '29 days' WHERE event_id = $1`, [
      eventIdRecent,
    ])

    const deletedCount = await deleteAllOutboxRowPublishedBeforeRetention(database, new Date())

    expect(deletedCount).toBe(1)
    const result = await testDatabase.pool.query<{ event_id: string }>(`SELECT event_id FROM outbox ORDER BY id`)
    expect(result.rows.map((row) => row.event_id)).toEqual([eventIdRecent, eventIdUnpublished])
  })
})
