import { defineProject } from "vitest/config"

export default defineProject({
  resolve: { tsconfigPaths: true },
  test: {
    name: "database",
    include: ["test/**/*.test.ts"],
    globalSetup: ["test-support/start-database-container.ts"],
  },
})
