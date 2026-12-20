import { z } from "zod"

export const transportModeSchema = z.enum(["sea", "air", "rail", "road"])
export type TransportModeType = z.infer<typeof transportModeSchema>

export const directionSchema = z.enum(["inbound", "outbound"])
export type DirectionType = z.infer<typeof directionSchema>

export const emissionsStatusSchema = z.enum(["pending", "calculated", "failed"])
export type EmissionsStatusType = z.infer<typeof emissionsStatusSchema>
