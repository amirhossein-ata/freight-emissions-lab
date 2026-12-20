import { createServer } from "node:net"
import { KafkaJS } from "@confluentinc/kafka-javascript"
import { shipmentEventTopic } from "@freight-emissions-lab/shared"
import { GenericContainer, Wait, type StartedTestContainer } from "testcontainers"

export type KafkaTestType = {
  bootstrapServer: string
  container: StartedTestContainer
}

// Kafka tells clients which address to reconnect to, so the host port must be known before the broker starts.
async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once("error", reject)
    server.listen(0, () => {
      const address = server.address()
      server.close(() => {
        if (address === null || typeof address === "string") {
          reject(new Error("No port was assigned"))
        } else {
          resolve(address.port)
        }
      })
    })
  })
}

export async function startKafkaContainer(): Promise<KafkaTestType> {
  const port = await findFreePort()
  const container = await new GenericContainer("apache/kafka:4.4.0")
    .withExposedPorts({ container: 9092, host: port })
    .withEnvironment({
      KAFKA_NODE_ID: "1",
      KAFKA_PROCESS_ROLES: "broker,controller",
      KAFKA_CONTROLLER_QUORUM_VOTERS: "1@localhost:9093",
      KAFKA_CONTROLLER_LISTENER_NAMES: "CONTROLLER",
      KAFKA_LISTENERS: "HOST://:9092,CONTROLLER://:9093",
      KAFKA_ADVERTISED_LISTENERS: `HOST://localhost:${port}`,
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: "HOST:PLAINTEXT,CONTROLLER:PLAINTEXT",
      KAFKA_INTER_BROKER_LISTENER_NAME: "HOST",
      KAFKA_AUTO_CREATE_TOPICS_ENABLE: "false",
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: "1",
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: "1",
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: "1",
      KAFKA_SHARE_COORDINATOR_STATE_TOPIC_REPLICATION_FACTOR: "1",
      KAFKA_SHARE_COORDINATOR_STATE_TOPIC_MIN_ISR: "1",
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: "0",
    })
    .withWaitStrategy(Wait.forLogMessage(/Kafka Server started/))
    .withStartupTimeout(120_000)
    .start()
  const bootstrapServer = `localhost:${port}`
  await createShipmentEventTopic(bootstrapServer)
  return { bootstrapServer, container }
}

async function createShipmentEventTopic(bootstrapServer: string): Promise<void> {
  const admin = new KafkaJS.Kafka({ kafkaJS: { brokers: [bootstrapServer] } }).admin()
  await admin.connect()
  try {
    await admin.createTopics({ topics: [{ topic: shipmentEventTopic, numPartitions: 3, replicationFactor: 1 }] })
  } finally {
    await admin.disconnect()
  }
}

export type ConsumedMessageType = {
  key: string
  value: string
  partition: number
  eventId: string
}

// Reads every message on the topic from the beginning, in a fresh consumer group, until `count` have arrived.
export async function consumeShipmentEvent(bootstrapServer: string, count: number): Promise<ConsumedMessageType[]> {
  const consumer = new KafkaJS.Kafka({ kafkaJS: { brokers: [bootstrapServer] } }).consumer({
    kafkaJS: { groupId: `test-${crypto.randomUUID()}`, fromBeginning: true },
  })
  await consumer.connect()
  await consumer.subscribe({ topics: [shipmentEventTopic] })
  const allMessage: ConsumedMessageType[] = []
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Only ${allMessage.length} of ${count} messages arrived`)), 30_000)
      void consumer.run({
        eachMessage: async ({ message, partition }) => {
          allMessage.push({
            key: String(message.key),
            value: String(message.value),
            partition,
            eventId: String(message.headers?.["event_id"]),
          })
          if (allMessage.length >= count) {
            clearTimeout(timeout)
            resolve()
          } else {
            return
          }
        },
      })
    })
    return allMessage
  } finally {
    await consumer.disconnect()
  }
}
