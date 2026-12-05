import { err, ok, ResultAsync } from "neverthrow"
import type pg from "pg"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { runInTransaction } from "../src/database/run-in-transaction.ts"
import { createTestDatabase, deleteTestDatabase, type TestDatabaseType } from "./test-database.ts"

let testDatabase: TestDatabaseType

beforeAll(async () => {
  testDatabase = await createTestDatabase()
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

describe("runInTransaction", () => {
  it("commit when the work returns ok", async () => {
    const result = await runInTransaction(testDatabase.pool, (client) =>
      ResultAsync.fromSafePromise(client.query(`INSERT INTO transaction_probe VALUES ('kept')`)).map(() => "done"),
    )

    expect(result).toEqual(ok("done"))
    expect(await findAllProbeValue()).toEqual(["kept"])
  })

  it("roll back when the work returns an error, even though nothing threw", async () => {
    const result = await runInTransaction(testDatabase.pool, (client) =>
      ResultAsync.fromSafePromise(client.query(`INSERT INTO transaction_probe VALUES ('dropped')`)).andThen(() =>
        err("refused"),
      ),
    )

    expect(result).toEqual(err("refused"))
    expect(await findAllProbeValue()).toEqual([])
  })

  it("roll back and rethrow when the work throws", async () => {
    const work = runInTransaction(testDatabase.pool, (client) =>
      ResultAsync.fromSafePromise(
        client.query(`INSERT INTO transaction_probe VALUES ('dropped')`).then(() => {
          throw new Error("boom")
        }),
      ),
    )

    await expect(work).rejects.toThrow("boom")
    expect(await findAllProbeValue()).toEqual([])
  })

  it("close the connection instead of reusing it when the rollback fails, and rethrow the work's error", async () => {
    const allReleaseArgument: unknown[] = []
    const client = {
      query: async (text: string) => {
        if (text === "ROLLBACK") {
          throw new Error("connection lost")
        } else {
          return { rows: [] }
        }
      },
      release: (argument?: unknown) => {
        allReleaseArgument.push(argument)
      },
    }
    const pool = { connect: async () => client } as unknown as pg.Pool
    const work = runInTransaction(pool, () => ResultAsync.fromSafePromise(Promise.reject(new Error("boom"))))

    await expect(work).rejects.toThrow("boom")
    expect(allReleaseArgument).toEqual([true])
  })

  it("give the connection back to the pool on every path", async () => {
    const pool = testDatabase.pool
    await runInTransaction(pool, () => ResultAsync.fromSafePromise(Promise.resolve(1)))
    await runInTransaction(pool, () => new ResultAsync(Promise.resolve(err("refused"))))
    await Promise.resolve(
      runInTransaction(pool, () => ResultAsync.fromSafePromise(Promise.reject(new Error("boom")))),
    ).catch(() => undefined)

    expect(pool.totalCount).toBe(pool.idleCount)
    expect(pool.waitingCount).toBe(0)
  })
})
