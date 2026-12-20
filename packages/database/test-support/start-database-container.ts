import { PostgreSqlContainer } from "@testcontainers/postgresql"
import type { TestProject } from "vitest/node"
import type { DatabaseConnectionType } from "@freight-emissions-lab/database/test-support/database-connection"
import { createTemplateDatabase } from "@freight-emissions-lab/database/test-support/template-database"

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
