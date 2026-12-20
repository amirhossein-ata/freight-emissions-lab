import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { ruleByConstraint } from "@/database/constraint-error.ts"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

describe("the constraint map", () => {
  it("name only constraints and unique indexes that exist, so a rename can't silently turn a 409 into a 500", async () => {
    const result = await testDatabase.pool.query<{ name: string }>(
      `SELECT conname AS name FROM pg_constraint
       UNION
       SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    )
    const allNameExisting = result.rows.map((row) => row.name)

    expect(allNameExisting).toEqual(expect.arrayContaining(Object.keys(ruleByConstraint)))
  })
})
