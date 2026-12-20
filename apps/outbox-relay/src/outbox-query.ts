import type { DatabaseType } from "@freight-emissions-lab/database"
import { sql, type Kysely, type Transaction } from "kysely"

export type OutboxRowType = {
  id: string
  event_id: string
  event_type: string
  aggregate_id: string
  payload: unknown
}

export async function findAllOutboxRowUnpublishedOldestFirst(
  transaction: Transaction<DatabaseType>,
  limit: number,
): Promise<OutboxRowType[]> {
  return transaction
    .selectFrom("outbox")
    .select(["id", "event_id", "event_type", "aggregate_id", "payload"])
    .where("published_at", "is", null)
    .orderBy("id")
    .limit(limit)
    .forUpdate()
    .skipLocked()
    .execute()
}

export async function updateAllOutboxRowPublished(transaction: Transaction<DatabaseType>, allId: string[]): Promise<void> {
  await transaction.updateTable("outbox").set({ published_at: sql`now()` }).where("id", "in", allId).execute()
}

// Deletes in small batches so a large backlog never holds one long lock; returns how many rows went.
export async function deleteOutboxRowPublishedBefore(
  database: Kysely<DatabaseType>,
  publishedBefore: Date,
  limit: number,
): Promise<number> {
  const result = await database
    .deleteFrom("outbox")
    .where("id", "in", (queryCreator) =>
      queryCreator
        .selectFrom("outbox")
        .select("id")
        .where("published_at", "<", publishedBefore)
        .orderBy("id")
        .limit(limit),
    )
    .executeTakeFirst()
  return Number(result.numDeletedRows)
}
