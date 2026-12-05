import { ResultAsync, type Result } from "neverthrow"
import type pg from "pg"

// Commits only when the work returns ok. A failed Result does not throw, so it needs its own ROLLBACK.
export function runInTransaction<Value, Failure>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => ResultAsync<Value, Failure>,
): ResultAsync<Value, Failure> {
  return new ResultAsync(runWorkInTransaction(pool, work))
}

async function runWorkInTransaction<Value, Failure>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => ResultAsync<Value, Failure>,
): Promise<Result<Value, Failure>> {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const result = await work(client)
    await client.query(determineTransactionEnd(result))
    client.release()
    return result
  } catch (error) {
    await runRollbackAndRelease(client)
    throw error
  }
}

// A client whose ROLLBACK failed is in an unknown state, so it is closed instead of going back to the pool.
async function runRollbackAndRelease(client: pg.PoolClient): Promise<void> {
  try {
    await client.query("ROLLBACK")
    client.release()
  } catch {
    client.release(true)
  }
}

function determineTransactionEnd(result: Result<unknown, unknown>): "COMMIT" | "ROLLBACK" {
  if (result.isOk()) {
    return "COMMIT"
  } else {
    return "ROLLBACK"
  }
}
