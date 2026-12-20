import { defineProject } from "vitest/config"

export default defineProject({
  resolve: { tsconfigPaths: true },
  test: {
    name: "outbox-relay",
    include: ["test/**/*.test.ts"],
    globalSetup: ["../../packages/database/test-support/start-database-container.ts"],
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
})
