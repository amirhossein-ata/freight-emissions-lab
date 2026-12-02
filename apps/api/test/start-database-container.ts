import { PostgreSqlContainer } from "@testcontainers/postgresql"
import type { TestProject } from "vitest/node"
import "./database-connection.ts"

export default async function startDatabaseContainer(project: TestProject) {
  const container = await new PostgreSqlContainer("postgres:18").start()

  project.provide("databaseConnection", {
    host: container.getHost(),
    port: container.getPort(),
    user: container.getUsername(),
    password: container.getPassword(),
  })

  return async function stopDatabaseContainer() {
    await container.stop()
  }
}
