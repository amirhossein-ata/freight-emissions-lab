import { randomUUID } from "node:crypto"
import pg from "pg"
import { inject } from "vitest"
import type { DatabaseConnectionType } from "@freight-emissions-lab/database/test-support/database-connection"
import { templateDatabaseName } from "@freight-emissions-lab/database/test-support/template-database"

export type TestDatabaseType = {
  name: string
  connection: DatabaseConnectionType & { database: string }
  pool: pg.Pool
}

export async function createTestDatabase(): Promise<TestDatabaseType> {
  const databaseConnection = inject("databaseConnection")
  const name = generateTestDatabaseName()
  await runAdministrationQuery(`CREATE DATABASE ${name} TEMPLATE ${templateDatabaseName}`)
  const connection = { ...databaseConnection, database: name }
  return { name, connection, pool: new pg.Pool(connection) }
}

export async function deleteTestDatabase(testDatabase: TestDatabaseType): Promise<void> {
  await testDatabase.pool.end()
  await runAdministrationQuery(`DROP DATABASE ${testDatabase.name} WITH (FORCE)`)
}

function generateTestDatabaseName(): string {
  return `test_${randomUUID().replaceAll("-", "_")}`
}

async function runAdministrationQuery(sql: string): Promise<void> {
  const administrationClient = new pg.Client({ ...inject("databaseConnection"), database: "postgres" })
  await administrationClient.connect()
  try {
    await administrationClient.query(sql)
  } finally {
    await administrationClient.end()
  }
}
