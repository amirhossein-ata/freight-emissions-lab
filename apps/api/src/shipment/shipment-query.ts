import {
  distanceDatabaseSchema,
  weightDatabaseSchema,
  directionSchema,
  transportModeSchema,
  type DirectionType,
  type ShipmentResponseType,
  type TransportModeType,
} from "@freight-emissions-lab/shared"
import { ResultAsync } from "neverthrow"
import type pg from "pg"
import { z } from "zod"
import { convertConstraintError } from "../database/constraint-error.js"
import type { ShipmentErrorType } from "../error/shipment-error.js"

export type LocationRowType = {
  code: string
  id: string
  name: string
  latitude: number
  longitude: number
}

export type EmissionFactorRowType = {
  id: string
  mode: TransportModeType
  tankToWheelGramPerTonneKilometre: number
  wellToWheelGramPerTonneKilometre: number
}

export type LegInsertType = {
  sequence: number
  mode: TransportModeType
  originLocationId: string
  destinationLocationId: string
  distanceKilometre: number
}

export type EmissionResultInsertType = {
  factorId: string
  weightKilogram: number
  distanceKilometre: number
  tankToWheelKilogramCo2e: number
  wellToWheelKilogramCo2e: number
}

export type ShipmentInsertType = {
  customerId: string
  reference: string
  direction: DirectionType
  weightKilogram: number
  shipmentDate: string
}

export async function hasCustomer(client: pg.PoolClient, customerId: string): Promise<boolean> {
  const result = await client.query(`SELECT 1 FROM customer WHERE id = $1`, [customerId])
  return result.rowCount === 1
}

export async function findAllLocationByCode(client: pg.PoolClient, allCode: string[]): Promise<LocationRowType[]> {
  const result = await client.query<{ code: string; id: string; name: string; latitude: string; longitude: string }>(
    `SELECT location_code.code, location.id, location.name, location.latitude, location.longitude
     FROM location_code
     JOIN location ON location.id = location_code.location_id
     WHERE location_code.code = ANY($1)`,
    [allCode],
  )
  return result.rows.map((row) => ({ ...row, latitude: Number(row.latitude), longitude: Number(row.longitude) }))
}

export async function findAllEmissionFactorCurrent(
  client: pg.PoolClient,
  allMode: TransportModeType[],
  shipmentDate: string,
): Promise<EmissionFactorRowType[]> {
  const result = await client.query<{
    id: string
    mode: TransportModeType
    tank_to_wheel_gram_per_tonne_kilometre: string
    well_to_wheel_gram_per_tonne_kilometre: string
  }>(
    `SELECT DISTINCT ON (mode)
         id, mode, tank_to_wheel_gram_per_tonne_kilometre, well_to_wheel_gram_per_tonne_kilometre
     FROM emission_factor
     WHERE mode = ANY($1) AND valid_from <= $2
     ORDER BY mode, valid_from`,
    [allMode, shipmentDate],
  )
  return result.rows.map((row) => ({
    id: row.id,
    mode: row.mode,
    tankToWheelGramPerTonneKilometre: Number(row.tank_to_wheel_gram_per_tonne_kilometre),
    wellToWheelGramPerTonneKilometre: Number(row.well_to_wheel_gram_per_tonne_kilometre),
  }))
}

// The unique index on (customer_id, lower(reference)) decides duplicates, so concurrent requests cannot race.
export function createShipmentRow(client: pg.PoolClient, shipment: ShipmentInsertType): ResultAsync<string, ShipmentErrorType> {
  return ResultAsync.fromPromise(runShipmentInsert(client, shipment), (error) =>
    convertConstraintError(error, { customerId: shipment.customerId, reference: shipment.reference }),
  )
}

async function runShipmentInsert(client: pg.PoolClient, shipment: ShipmentInsertType): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO shipment (customer_id, reference, direction, weight_kilogram, shipment_date)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [shipment.customerId, shipment.reference, shipment.direction, shipment.weightKilogram, shipment.shipmentDate],
  )
  return result.rows[0]!.id
}

export async function createAllLegRow(
  client: pg.PoolClient,
  shipmentId: string,
  allLeg: LegInsertType[],
): Promise<string[]> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO leg (shipment_id, sequence, mode, origin_location_id, destination_location_id, distance_kilometre)
     SELECT $1::uuid, *
     FROM unnest($2::integer[], $3::text[], $4::bigint[], $5::bigint[], $6::numeric[])
     RETURNING id`,
    [
      shipmentId,
      allLeg.map((leg) => leg.sequence),
      allLeg.map((leg) => leg.mode),
      allLeg.map((leg) => leg.originLocationId),
      allLeg.map((leg) => leg.destinationLocationId),
      allLeg.map((leg) => leg.distanceKilometre),
    ],
  )
  return result.rows.map((row) => row.id)
}

export async function createAllEmissionResultRow(
  client: pg.PoolClient,
  shipmentId: string,
  allLegId: string[],
  allResult: EmissionResultInsertType[],
): Promise<void> {
  await client.query(
    `INSERT INTO emission_result (
         shipment_id, leg_id, factor_id, weight_kilogram, distance_kilometre,
         tank_to_wheel_kilogram_co2e, well_to_wheel_kilogram_co2e
     )
     SELECT $1::uuid, *
     FROM unnest($2::uuid[], $3::bigint[], $4::numeric[], $5::numeric[], $6::numeric[], $7::numeric[])`,
    [
      shipmentId,
      allLegId,
      allResult.map((result) => result.factorId),
      allResult.map((result) => result.weightKilogram),
      allResult.map((result) => result.distanceKilometre),
      allResult.map((result) => result.tankToWheelKilogramCo2e),
      allResult.map((result) => result.wellToWheelKilogramCo2e),
    ],
  )
}

const shipmentRowSchema = z.object({
  id: z.string(),
  customer_id: z.string(),
  reference: z.string(),
  direction: directionSchema,
  weight_kilogram: weightDatabaseSchema,
  shipment_date: z.string(),
  created_at: z.date(),
  updated_at: z.date(),
})

const legRowSchema = z.object({
  id: z.string(),
  sequence: z.number(),
  mode: transportModeSchema,
  distance_kilometre: distanceDatabaseSchema,
  origin_id: z.string(),
  origin_code: z.string(),
  origin_name: z.string(),
  destination_id: z.string(),
  destination_code: z.string(),
  destination_name: z.string(),
})

// Shared by the POST (inside its transaction) and the GET of one shipment.
export async function findShipmentOrNull(
  client: pg.PoolClient | pg.Pool,
  customerId: string,
  shipmentId: string,
): Promise<ShipmentResponseType | null> {
  const shipmentResult = await client.query(
    `SELECT id, customer_id, reference, direction, weight_kilogram,
         shipment_date::text AS shipment_date, created_at, updated_at
     FROM shipment
     WHERE id = $1 AND customer_id = $2`,
    [shipmentId, customerId],
  )
  if (shipmentResult.rowCount === 0) {
    return null
  } else {
    const legResult = await client.query(
      `SELECT leg.id, leg.sequence, leg.mode, leg.distance_kilometre,
           origin.id AS origin_id, origin_code.code AS origin_code, origin.name AS origin_name,
           destination.id AS destination_id, destination_code.code AS destination_code,
           destination.name AS destination_name
       FROM leg
       JOIN location AS origin ON origin.id = leg.origin_location_id
       LEFT JOIN location_code AS origin_code
           ON origin_code.location_id = origin.id AND origin_code.is_primary
       JOIN location AS destination ON destination.id = leg.destination_location_id
       LEFT JOIN location_code AS destination_code
           ON destination_code.location_id = destination.id AND destination_code.is_primary
       WHERE leg.shipment_id = $1
       ORDER BY leg.sequence`,
      [shipmentId],
    )
    return buildShipmentResponse(shipmentRowSchema.parse(shipmentResult.rows[0]), legResult.rows.map((row) => legRowSchema.parse(row)))
  }
}

function buildShipmentResponse(
  shipment: z.infer<typeof shipmentRowSchema>,
  allLeg: z.infer<typeof legRowSchema>[],
): ShipmentResponseType {
  return {
    id: shipment.id,
    customer_id: shipment.customer_id,
    reference: shipment.reference,
    direction: shipment.direction,
    weight_kilogram: shipment.weight_kilogram.convertToKilogram(),
    shipment_date: shipment.shipment_date,
    created_at: shipment.created_at.toISOString(),
    updated_at: shipment.updated_at.toISOString(),
    all_leg: allLeg.map((leg) => ({
      id: leg.id,
      sequence: leg.sequence,
      mode: leg.mode,
      origin: { id: leg.origin_id, code: leg.origin_code, name: leg.origin_name },
      destination: { id: leg.destination_id, code: leg.destination_code, name: leg.destination_name },
      distance_kilometre: leg.distance_kilometre.convertToKilometre(),
    })),
  }
}
