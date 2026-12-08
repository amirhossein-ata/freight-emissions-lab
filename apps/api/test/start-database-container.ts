import { PostgreSqlContainer } from "@testcontainers/postgresql"
import type { TestProject } from "vitest/node"
import type { DatabaseConnectionType } from "@test/database-connection.ts"
import { createTemplateDatabase } from "@test/template-database.ts"

export default async function startDatabaseContainer(project: TestProject) {
  const container = await new PostgreSqlContainer("postgres:18").start()
  const databaseConnection: DatabaseConnectionType = {
    host: container.getHost(),
    port: container.getPort(),
    user: container.getUsername(),
    password: container.getPassword(),
  }

  await createTemplateDatabase(databaseConnection)
  project.provide("databaseConnection", databaseConnection)

  return async function stopDatabaseContainer() {
    await container.stop()
  }
}
