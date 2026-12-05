import { z } from "zod"

// pg returns Postgres numeric as a string ("1234.567") so it never loses precision.
export const numericDatabaseSchema = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .transform(Number)
