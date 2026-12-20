import pg from "pg"
import { migrationTable } from "@freight-emissions-lab/database/test-support/template-database"

export const allReferenceTable = [migrationTable, "customer", "location", "location_code", "emission_factor"]

export async function deleteAllNonReferenceRow(pool: pg.Pool): Promise<void> {
  const result = await pool.query<{ table_name: string }>(
    `SELECT tablename AS table_name
     FROM pg_tables
     WHERE schemaname = 'public' AND NOT (tablename = ANY($1))`,
    [allReferenceTable],
  )
  if (result.rows.length === 0) {
    return
  } else {
    const allTableName = result.rows.map((row) => pg.escapeIdentifier(row.table_name))
    await pool.query(`TRUNCATE ${allTableName.join(", ")} RESTART IDENTITY CASCADE`)
    return
  }
}
