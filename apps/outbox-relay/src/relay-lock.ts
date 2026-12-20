import type pg from "pg"

// One fixed key for the whole relay; hashtext turns the readable name into the bigint the lock needs.
const relayLockName = "outbox-relay"

// A session-level advisory lock belongs to this connection: it is released when the connection closes,
// so a relay that dies frees the lock for the next one without any cleanup.
export async function isRelayLockAcquired(client: pg.Client): Promise<boolean> {
  const result = await client.query<{ is_acquired: boolean }>(
    `SELECT pg_try_advisory_lock(hashtext($1)) AS is_acquired`,
    [relayLockName],
  )
  return result.rows[0]!.is_acquired
}

export async function waitForRelayLock(
  client: pg.Client,
  retryIntervalMillisecond: number,
  reportWaiting: () => void,
): Promise<void> {
  const isAcquired = await isRelayLockAcquired(client)
  if (isAcquired) {
    return
  } else {
    reportWaiting()
    await new Promise((resolve) => setTimeout(resolve, retryIntervalMillisecond))
    return waitForRelayLock(client, retryIntervalMillisecond, reportWaiting)
  }
}
