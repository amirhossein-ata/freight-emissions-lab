import { z } from "zod"

export const fieldErrorSchema = z.object({
  path: z.string(),
  code: z.string(),
  message: z.string(),
})
export type FieldErrorType = z.infer<typeof fieldErrorSchema>

export const errorResponseSchema = z.object({
  code: z.string(),
  message: z.string(),
  request_id: z.string(),
  all_error: z.array(fieldErrorSchema).optional(),
})
export type ErrorResponseType = z.infer<typeof errorResponseSchema>
