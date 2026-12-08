import { Kysely, PostgresDialect } from "kysely"
import type pg from "pg"
import type { DB } from "@/database/generated/database.js"

export type DatabaseType = DB

export function buildDatabase(pool: pg.Pool): Kysely<DatabaseType> {
  return new Kysely<DatabaseType>({ dialect: new PostgresDialect({ pool }) })
}

// pg emits "error" on an idle pooled client, and on a checked-out one when its connection drops
// (for example a database restart). Without a listener, Node treats that event as a crash.
export function watchPoolError(pool: pg.Pool, reportError: (error: Error) => void): void {
  pool.on("error", reportError)
  pool.on("connect", (client) => {
    client.on("error", reportError)
  })
}
