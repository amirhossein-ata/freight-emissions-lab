import { sql, type Kysely } from "kysely"
import { err, ok, ResultAsync } from "neverthrow"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { buildDatabase, watchPoolError, type DatabaseType } from "@freight-emissions-lab/database"
import { runInTransaction } from "@/database/run-in-transaction.ts"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "@freight-emissions-lab/database/test-support/test-database"

let testDatabase: TestDatabaseType
let database: Kysely<DatabaseType>
const allPoolError: Error[] = []

beforeAll(async () => {
  testDatabase = await createTestDatabase()
  watchPoolError(testDatabase.pool, (error) => {
    allPoolError.push(error)
  })
  database = buildDatabase(testDatabase.pool)
  await testDatabase.pool.query(`CREATE TABLE transaction_probe (value text NOT NULL)`)
})

beforeEach(async () => {
  await testDatabase.pool.query(`TRUNCATE transaction_probe`)
})

afterAll(async () => {
  await deleteTestDatabase(testDatabase)
})

async function findAllProbeValue(): Promise<string[]> {
  const result = await testDatabase.pool.query<{ value: string }>(`SELECT value FROM transaction_probe`)
  return result.rows.map((row) => row.value)
}

function createProbeRow(executor: Kysely<DatabaseType>, value: string): Promise<unknown> {
  return sql`INSERT INTO transaction_probe VALUES (${value})`.execute(executor)
}

describe("runInTransaction", () => {
  it("commit when the work returns ok", async () => {
    const result = await runInTransaction(database, (transaction) =>
      ResultAsync.fromSafePromise(createProbeRow(transaction, "kept")).map(() => "done"),
    )

    expect(result).toEqual(ok("done"))
    expect(await findAllProbeValue()).toEqual(["kept"])
  })

  it("roll back when the work returns an error, even though nothing threw", async () => {
    const result = await runInTransaction(database, (transaction) =>
      ResultAsync.fromSafePromise(createProbeRow(transaction, "dropped")).andThen(() => err("refused")),
    )

    expect(result).toEqual(err("refused"))
    expect(await findAllProbeValue()).toEqual([])
  })

  it("roll back and rethrow when the work throws", async () => {
    const work = runInTransaction(database, (transaction) =>
      ResultAsync.fromSafePromise(
        createProbeRow(transaction, "dropped").then(() => {
          throw new Error("boom")
        }),
      ),
    )

    await expect(work).rejects.toThrow("boom")
    expect(await findAllProbeValue()).toEqual([])
  })

  it("rethrow the work's error and drop the connection when the rollback fails too", async () => {
    const pool = testDatabase.pool
    const work = runInTransaction(database, (transaction) =>
      ResultAsync.fromSafePromise(
        sql`SELECT pg_terminate_backend(pg_backend_pid())`.execute(transaction).then(() => {
          throw new Error("boom")
        }),
      ),
    )

    await expect(work).rejects.toThrow(/terminat/)
    expect(pool.totalCount).toBe(pool.idleCount)
    expect(allPoolError.map((error) => error.message)).toEqual(["Connection terminated unexpectedly"])
  })

  it("give the connection back to the pool on every path", async () => {
    const pool = testDatabase.pool
    await runInTransaction(database, () => ResultAsync.fromSafePromise(Promise.resolve(1)))
    await runInTransaction(database, () => new ResultAsync(Promise.resolve(err("refused"))))
    await Promise.resolve(
      runInTransaction(database, () => ResultAsync.fromSafePromise(Promise.reject(new Error("boom")))),
    ).catch(() => undefined)

    expect(pool.totalCount).toBe(pool.idleCount)
    expect(pool.waitingCount).toBe(0)
  })
})
