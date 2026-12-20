import { KafkaJS } from "@confluentinc/kafka-javascript"
import { shipmentEventTopic } from "@freight-emissions-lab/shared"
import type { PublishAllMessageType } from "@/relay.js"

export type ShipmentEventProducerType = {
  publishAllMessage: PublishAllMessageType
  stop: () => Promise<void>
}

export async function startShipmentEventProducer(bootstrapServer: string): Promise<ShipmentEventProducerType> {
  const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: [bootstrapServer] } })
  const producer = kafka.producer({ kafkaJS: { acks: -1, idempotent: true } })
  await producer.connect()
  return {
    publishAllMessage: async (allMessage) => {
      await producer.send({ topic: shipmentEventTopic, messages: allMessage })
    },
    stop: () => producer.disconnect(),
  }
}
