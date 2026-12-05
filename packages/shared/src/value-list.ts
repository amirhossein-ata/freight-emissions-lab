import { z } from "zod"

export const transportModeSchema = z.enum(["sea", "air", "rail", "road"])
export type TransportMode = z.infer<typeof transportModeSchema>

export const directionSchema = z.enum(["inbound", "outbound"])
export type Direction = z.infer<typeof directionSchema>
