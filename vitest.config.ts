import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    // Each app and package is its own Vitest project; `bun run test` runs them all.
    projects: [
      "apps/*",
      "packages/*",
      { resolve: { tsconfigPaths: true }, test: { name: "lint", include: ["lint/**/*.test.ts"] } },
    ],
    passWithNoTests: true,
  },
})
