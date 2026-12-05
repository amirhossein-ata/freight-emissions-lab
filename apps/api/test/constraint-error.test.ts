import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { ruleByConstraint } from "../src/database/constraint-error.ts"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "./test-database.ts"

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

// The tables the create shipment flow writes. NOT NULL constraints are left out: Zod requires every field.
const allTableWritten = ["shipment", "leg", "emission_result"]

describe("the constraint map", () => {
  it("name every constraint and unique index on the tables the API writes, and nothing else", async () => {
    const result = await testDatabase.pool.query<{ name: string }>(
      `SELECT conname AS name
       FROM pg_constraint
       WHERE conrelid = ANY($1::regclass[]) AND contype <> 'n'
       UNION
       SELECT indexname
       FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = ANY($2) AND indexdef LIKE 'CREATE UNIQUE INDEX%'`,
      [allTableWritten, allTableWritten],
    )

    expect(Object.keys(ruleByConstraint).sort()).toEqual(result.rows.map((row) => row.name).sort())
  })
})
