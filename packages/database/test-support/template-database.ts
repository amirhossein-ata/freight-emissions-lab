import path from "node:path"
import { runner } from "node-pg-migrate"
import pg from "pg"
import type { DatabaseConnectionType } from "@freight-emissions-lab/database/test-support/database-connection"

export const templateDatabaseName = "freight_emissions_template"
export const migrationDirectory = path.join(import.meta.dirname, "..", "migration")
export const migrationTable = "applied_migration"

export async function createTemplateDatabase(databaseConnection: DatabaseConnectionType): Promise<void> {
  const administrationClient = new pg.Client({ ...databaseConnection, database: "postgres" })
  await administrationClient.connect()
  try {
    await administrationClient.query(`CREATE DATABASE ${templateDatabaseName}`)
    await runner({
      databaseUrl: { ...databaseConnection, database: templateDatabaseName },
      dir: migrationDirectory,
      migrationsTable: migrationTable,
      direction: "up",
      log: () => {},
    })
    await administrationClient.query(`ALTER DATABASE ${templateDatabaseName} WITH ALLOW_CONNECTIONS false`)
  } finally {
    await administrationClient.end()
  }
}
