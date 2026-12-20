import type { DatabaseType } from "@freight-emissions-lab/database"
import type { Kysely } from "kysely"
import type { Logger } from "pino"
import {
  deleteOutboxRowPublishedBefore,
  findAllOutboxRowUnpublishedOldestFirst,
  updateAllOutboxRowPublished,
  type OutboxRowType,
} from "@/outbox-query.js"

export type OutboxMessageType = {
  key: string
  value: string
  headers: { event_id: string; event_type: string }
}

export type PublishAllMessageType = (allMessage: OutboxMessageType[]) => Promise<void>

export type RelayOptionType = {
  database: Kysely<DatabaseType>
  publishAllMessage: PublishAllMessageType
  logger: Logger
  batchSize: number
  safetyPollIntervalMillisecond: number
  cleanupIntervalMillisecond: number
}

export type RelayType = {
  requestSend: () => void
  stop: () => Promise<void>
}

const publishedRetentionMillisecond = 30 * 24 * 60 * 60 * 1000
const cleanupBatchSize = 1000

// Sends the oldest unpublished rows, then marks them published, in one transaction that holds their row locks.
// A crash after the send and before the commit leaves the rows unpublished, so they are sent again with
// the same event_id: a duplicate the worker skips, never a lost event.
export async function sendOutboxBatch(
  database: Kysely<DatabaseType>,
  publishAllMessage: PublishAllMessageType,
  batchSize: number,
): Promise<number> {
  return database.transaction().execute(async (transaction) => {
    const allRow = await findAllOutboxRowUnpublishedOldestFirst(transaction, batchSize)
    if (allRow.length === 0) {
      return 0
    } else {
      await publishAllMessage(allRow.map(buildOutboxMessage))
      await updateAllOutboxRowPublished(
        transaction,
        allRow.map((row) => row.id),
      )
      return allRow.length
    }
  })
}

export function buildOutboxMessage(row: OutboxRowType): OutboxMessageType {
  return {
    key: row.aggregate_id,
    value: JSON.stringify(row.payload),
    headers: { event_id: row.event_id, event_type: row.event_type },
  }
}

export async function deleteAllOutboxRowPublishedBeforeRetention(database: Kysely<DatabaseType>, now: Date): Promise<number> {
  const publishedBefore = new Date(now.getTime() - publishedRetentionMillisecond)
  const deletedCount = await deleteOutboxRowPublishedBefore(database, publishedBefore, cleanupBatchSize)
  if (deletedCount === cleanupBatchSize) {
    return deletedCount + (await deleteAllOutboxRowPublishedBeforeRetention(database, now))
  } else {
    return deletedCount
  }
}

// A notification or a safety-poll tick asks for a send. Only one send loop runs at a time; a request that
// arrives during a loop makes it run once more, and a full batch means more rows are waiting.
export function startRelay(option: RelayOptionType): RelayType {
  const state = { isRunning: true, isSending: false, isSendRequested: false, loopCurrent: Promise.resolve() }

  async function sendBatchAndReportError(): Promise<number> {
    try {
      return await sendOutboxBatch(option.database, option.publishAllMessage, option.batchSize)
    } catch (error) {
      option.logger.error({ err: error }, "outbox batch not sent; it stays unpublished and is retried")
      return 0
    }
  }

  async function runSendLoop(): Promise<void> {
    state.isSending = true
    state.isSendRequested = true
    while (state.isSendRequested && state.isRunning) {
      state.isSendRequested = false
      const sentCount = await sendBatchAndReportError()
      state.isSendRequested = state.isSendRequested || sentCount === option.batchSize
    }
    state.isSending = false
  }

  function requestSend(): void {
    if (state.isSending) {
      state.isSendRequested = true
    } else if (state.isRunning) {
      state.loopCurrent = runSendLoop()
    } else {
      return
    }
  }

  async function runCleanupAndReportError(): Promise<void> {
    try {
      const deletedCount = await deleteAllOutboxRowPublishedBeforeRetention(option.database, new Date())
      option.logger.info({ deletedCount }, "published outbox rows past retention deleted")
    } catch (error) {
      option.logger.error({ err: error }, "outbox cleanup failed; it runs again at the next interval")
    }
  }

  const safetyPollTimer = setInterval(requestSend, option.safetyPollIntervalMillisecond)
  const cleanupTimer = setInterval(() => void runCleanupAndReportError(), option.cleanupIntervalMillisecond)
  requestSend()

  async function stop(): Promise<void> {
    state.isRunning = false
    clearInterval(safetyPollTimer)
    clearInterval(cleanupTimer)
    await state.loopCurrent
  }

  return { requestSend, stop }
}
