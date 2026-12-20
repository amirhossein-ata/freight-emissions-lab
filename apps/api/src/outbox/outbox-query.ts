import type { ShipmentCreatedEventType } from "@freight-emissions-lab/shared"
import type { Kysely } from "kysely"
import type { DatabaseType } from "@freight-emissions-lab/database"

export async function createOutboxRow(database: Kysely<DatabaseType>, event: ShipmentCreatedEventType): Promise<void> {
  await database
    .insertInto("outbox")
    .values({
      event_id: event.event_id,
      aggregate_id: event.shipment_id,
      event_type: event.event_type,
      payload: JSON.stringify(event),
    })
    .execute()
}
