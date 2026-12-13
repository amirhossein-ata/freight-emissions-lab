import {
  distanceDatabaseSchema,
  weightDatabaseSchema,
  type DirectionType,
  type ShipmentResponseType,
  type TransportModeType,
} from "@freight-emissions-lab/shared"
import { sql, type Kysely } from "kysely"
import { ResultAsync } from "neverthrow"
import { convertConstraintError } from "@/database/constraint-error.js"
import type { DatabaseType } from "@/database/database.js"
import type { ShipmentErrorType } from "@/error/shipment-error.js"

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
  legSequence: number
  version: number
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

export async function hasCustomer(database: Kysely<DatabaseType>, customerId: string): Promise<boolean> {
  const allRow = await database.selectFrom("customer").select("id").where("id", "=", customerId).execute()
  return allRow.length === 1
}

export async function findAllLocationByCode(
  database: Kysely<DatabaseType>,
  allCode: string[],
): Promise<LocationRowType[]> {
  const allRow = await database
    .selectFrom("location_code")
    .innerJoin("location", "location.id", "location_code.location_id")
    .select(["location_code.code", "location.id", "location.name", "location.latitude", "location.longitude"])
    .where("location_code.code", "in", allCode)
    .execute()
  return allRow.map((row) => ({ ...row, latitude: Number(row.latitude), longitude: Number(row.longitude) }))
}

export async function findAllEmissionFactorCurrent(
  database: Kysely<DatabaseType>,
  allMode: TransportModeType[],
  shipmentDate: string,
): Promise<EmissionFactorRowType[]> {
  const allRow = await database
    .selectFrom("emission_factor")
    .distinctOn("mode")
    .select(["id", "mode", "tank_to_wheel_gram_per_tonne_kilometre", "well_to_wheel_gram_per_tonne_kilometre"])
    .where("mode", "in", allMode)
    .where("valid_from", "<=", sql<Date>`${shipmentDate}::date`)
    .orderBy("mode")
    .orderBy("valid_from", "desc")
    .execute()
  return allRow.map((row) => ({
    id: row.id,
    mode: row.mode,
    tankToWheelGramPerTonneKilometre: Number(row.tank_to_wheel_gram_per_tonne_kilometre),
    wellToWheelGramPerTonneKilometre: Number(row.well_to_wheel_gram_per_tonne_kilometre),
  }))
}

// The unique index on (customer_id, lower(reference)) decides duplicates, so concurrent requests cannot race.
export function createShipmentRow(
  database: Kysely<DatabaseType>,
  shipment: ShipmentInsertType,
): ResultAsync<string, ShipmentErrorType> {
  return ResultAsync.fromPromise(runShipmentInsert(database, shipment), (error) =>
    convertConstraintError(error, { customerId: shipment.customerId, reference: shipment.reference }),
  )
}

async function runShipmentInsert(database: Kysely<DatabaseType>, shipment: ShipmentInsertType): Promise<string> {
  const row = await database
    .insertInto("shipment")
    .values({
      customer_id: shipment.customerId,
      reference: shipment.reference,
      direction: shipment.direction,
      weight_kilogram: shipment.weightKilogram,
      shipment_date: shipment.shipmentDate,
    })
    .returning("id")
    .executeTakeFirstOrThrow()
  return row.id
}

export async function createAllLegRow(
  database: Kysely<DatabaseType>,
  shipmentId: string,
  allLeg: LegInsertType[],
): Promise<Map<number, string>> {
  const allRow = await database
    .insertInto("leg")
    .values(
      allLeg.map((leg) => ({
        shipment_id: shipmentId,
        sequence: leg.sequence,
        mode: leg.mode,
        origin_location_id: leg.originLocationId,
        destination_location_id: leg.destinationLocationId,
        distance_kilometre: leg.distanceKilometre,
      })),
    )
    .returning(["id", "sequence"])
    .execute()
  return new Map(allRow.map((row) => [row.sequence, row.id]))
}

export async function createAllEmissionResultRow(
  database: Kysely<DatabaseType>,
  shipmentId: string,
  legIdBySequence: Map<number, string>,
  allResult: EmissionResultInsertType[],
): Promise<void> {
  await database
    .insertInto("emission_result")
    .values(
      allResult.map((result) => ({
        shipment_id: shipmentId,
        leg_id: getLegId(legIdBySequence, result.legSequence),
        version: result.version,
        factor_id: result.factorId,
        weight_kilogram: result.weightKilogram,
        distance_kilometre: result.distanceKilometre,
        tank_to_wheel_kilogram_co2e: result.tankToWheelKilogramCo2e,
        well_to_wheel_kilogram_co2e: result.wellToWheelKilogramCo2e,
      })),
    )
    .execute()
}

function getLegId(legIdBySequence: Map<number, string>, sequence: number): string {
  const legId = legIdBySequence.get(sequence)
  if (legId === undefined) {
    throw new Error(`No leg was created with sequence ${sequence}`)
  } else {
    return legId
  }
}

// Shared by the POST and the GET of one shipment.
export async function findShipmentOrNull(
  database: Kysely<DatabaseType>,
  customerId: string,
  shipmentId: string,
): Promise<ShipmentResponseType | null> {
  const allShipment = await database
    .selectFrom("shipment")
    .select([
      "id",
      "customer_id",
      "reference",
      "direction",
      "weight_kilogram",
      sql<string>`shipment_date::text`.as("shipment_date"),
      "created_at",
      "updated_at",
    ])
    .where("id", "=", shipmentId)
    .where("customer_id", "=", customerId)
    .execute()
  if (allShipment.length === 0) {
    return null
  } else {
    const shipment = allShipment[0]!
    const allLeg = await findAllLegOfShipment(database, shipmentId)
    return {
      id: shipment.id,
      customer_id: shipment.customer_id,
      reference: shipment.reference,
      direction: shipment.direction,
      weight_kilogram: weightDatabaseSchema.parse(shipment.weight_kilogram).convertToKilogram(),
      shipment_date: shipment.shipment_date,
      created_at: shipment.created_at.toISOString(),
      updated_at: shipment.updated_at.toISOString(),
      all_leg: allLeg,
    }
  }
}

async function findAllLegOfShipment(
  database: Kysely<DatabaseType>,
  shipmentId: string,
): Promise<ShipmentResponseType["all_leg"]> {
  const allRow = await database
    .selectFrom("leg")
    .innerJoin("location as origin", "origin.id", "leg.origin_location_id")
    .leftJoin("location_code as origin_code", (join) =>
      join.onRef("origin_code.location_id", "=", "origin.id").on("origin_code.is_primary", "=", true),
    )
    .innerJoin("location as destination", "destination.id", "leg.destination_location_id")
    .leftJoin("location_code as destination_code", (join) =>
      join.onRef("destination_code.location_id", "=", "destination.id").on("destination_code.is_primary", "=", true),
    )
    .select([
      "leg.id",
      "leg.sequence",
      "leg.mode",
      "leg.distance_kilometre",
      "origin.id as origin_id",
      "origin_code.code as origin_code",
      "origin.name as origin_name",
      "destination.id as destination_id",
      "destination_code.code as destination_code",
      "destination.name as destination_name",
    ])
    .where("leg.shipment_id", "=", shipmentId)
    .orderBy("leg.sequence")
    .execute()
  return allRow.map((row) => ({
    id: row.id,
    sequence: row.sequence,
    mode: row.mode,
    origin: { id: row.origin_id, code: getPrimaryCode(row.origin_code, row.origin_id), name: row.origin_name },
    destination: {
      id: row.destination_id,
      code: getPrimaryCode(row.destination_code, row.destination_id),
      name: row.destination_name,
    },
    distance_kilometre: distanceDatabaseSchema.parse(row.distance_kilometre).convertToKilometre(),
  }))
}

function getPrimaryCode(code: string | null, locationId: string): string {
  if (code === null) {
    throw new Error(`Location ${locationId} has no primary code`)
  } else {
    return code
  }
}
