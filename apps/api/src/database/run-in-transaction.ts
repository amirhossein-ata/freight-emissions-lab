import type { ControlledTransaction, Kysely, Transaction } from "kysely"
import { ResultAsync, type Result } from "neverthrow"
import type { DatabaseType } from "@freight-emissions-lab/database"

// Commits only when the work returns ok. A failed Result does not throw, so it needs its own rollback.
export function runInTransaction<Value, Failure>(
  database: Kysely<DatabaseType>,
  work: (transaction: Transaction<DatabaseType>) => ResultAsync<Value, Failure>,
): ResultAsync<Value, Failure> {
  return new ResultAsync(runWorkInTransaction(database, work))
}

async function runWorkInTransaction<Value, Failure>(
  database: Kysely<DatabaseType>,
  work: (transaction: Transaction<DatabaseType>) => ResultAsync<Value, Failure>,
): Promise<Result<Value, Failure>> {
  const transaction = await database.startTransaction().execute()
  try {
    const result = await work(transaction)
    await runTransactionEnd(transaction, result)
    return result
  } catch (error) {
    await runRollbackKeepingError(transaction)
    throw error
  }
}

async function runTransactionEnd(
  transaction: ControlledTransaction<DatabaseType>,
  result: Result<unknown, unknown>,
): Promise<void> {
  if (result.isOk()) {
    await transaction.commit().execute()
  } else {
    await transaction.rollback().execute()
  }
}

// Kysely gives the connection back even when the rollback fails, and the pool drops a dead one.
// The work's error explains what went wrong, so a rollback failure must not replace it.
async function runRollbackKeepingError(transaction: ControlledTransaction<DatabaseType>): Promise<void> {
  try {
    await transaction.rollback().execute()
  } catch {
    return
  }
}
