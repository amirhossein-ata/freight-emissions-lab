import {
  calculateDistance,
  calculateLegEmission,
  type CreateShipmentRequest,
  type FieldError,
  type LegRequest,
  type ShipmentResponse,
  type TransportMode,
} from "@freight-emissions-lab/shared"
import { err, ok, ResultAsync, type Result } from "neverthrow"
import type pg from "pg"
import { runInTransaction } from "../database/run-in-transaction.js"
import type { ShipmentError } from "../error/shipment-error.js"
import {
  createAllEmissionResultRow,
  createAllLegRow,
  createShipmentRow,
  findAllEmissionFactorCurrent,
  findAllLocationByCode,
  findShipmentOrNull,
  hasCustomer,
  type EmissionFactorRow,
  type LocationRow,
} from "./shipment-query.js"

type LegLocated = LegRequest & {
  origin: LocationRow
  destination: LocationRow
}

type LegPriced = LegLocated & {
  factor: EmissionFactorRow
}

// numeric(9, 3) keeps three decimals; the emissions are calculated from the same rounded distance that is stored.
function calculateDistanceStored(origin: LocationRow, destination: LocationRow): number {
  return Math.round(calculateDistance(origin, destination) * 1000) / 1000
}

export function createShipment(
  pool: pg.Pool,
  customerId: string,
  request: CreateShipmentRequest,
): ResultAsync<ShipmentResponse, ShipmentError> {
  return runInTransaction(pool, (client) =>
    validateCustomer(client, customerId)
      .andThen(() => findAllLegLocated(client, request.all_leg))
      .andThen((allLegLocated) => findAllLegPriced(client, allLegLocated, request.shipment_date))
      .andThen((allLegPriced) => createShipmentWithLeg(client, customerId, request, allLegPriced)),
  ).andThen((shipmentId) => getShipment(pool, customerId, shipmentId))
}

function validateCustomer(client: pg.PoolClient, customerId: string): ResultAsync<void, ShipmentError> {
  return new ResultAsync(
    hasCustomer(client, customerId).then((isFound): Result<void, ShipmentError> => {
      if (isFound) {
        return ok(undefined)
      } else {
        return err({ type: "customer_not_found", customerId })
      }
    }),
  )
}

function findAllLegLocated(client: pg.PoolClient, allLeg: LegRequest[]): ResultAsync<LegLocated[], ShipmentError> {
  const allCode = [...new Set(allLeg.flatMap((leg) => [leg.origin_code, leg.destination_code]))]
  return new ResultAsync(
    findAllLocationByCode(client, allCode).then((allLocation) => {
      const locationByCode = new Map(allLocation.map((location) => [location.code, location]))
      return buildAllLegLocated(allLeg, locationByCode)
    }),
  )
}

function buildAllLegLocated(
  allLeg: LegRequest[],
  locationByCode: Map<string, LocationRow>,
): Result<LegLocated[], ShipmentError> {
  const allFieldError = allLeg.flatMap((leg, index) => validateLegLocation(leg, index, locationByCode))
  if (allFieldError.length > 0) {
    return err({ type: "location_invalid", allFieldError })
  } else {
    return ok(
      allLeg.map((leg) => ({
        ...leg,
        origin: locationByCode.get(leg.origin_code)!,
        destination: locationByCode.get(leg.destination_code)!,
      })),
    )
  }
}

function validateLegLocation(leg: LegRequest, index: number, locationByCode: Map<string, LocationRow>): FieldError[] {
  const origin = locationByCode.get(leg.origin_code)
  const destination = locationByCode.get(leg.destination_code)
  const allEndUnknown = [
    { field: "origin_code", code: leg.origin_code, location: origin },
    { field: "destination_code", code: leg.destination_code, location: destination },
  ].filter((end) => end.location === undefined)
  if (allEndUnknown.length > 0) {
    return allEndUnknown.map((end) => ({
      path: `all_leg.${index}.${end.field}`,
      code: "location_code_unknown",
      message: `No location with code ${end.code}`,
    }))
  } else if (origin!.id === destination!.id) {
    // Two different codes can name the same location; leg_origin_destination_check would reject it.
    return [
      {
        path: `all_leg.${index}.destination_code`,
        code: "location_same",
        message: `${leg.origin_code} and ${leg.destination_code} are the same location`,
      },
    ]
  } else {
    return []
  }
}

function findAllLegPriced(
  client: pg.PoolClient,
  allLeg: LegLocated[],
  shipmentDate: string,
): ResultAsync<LegPriced[], ShipmentError> {
  const allMode: TransportMode[] = [...new Set(allLeg.map((leg) => leg.mode))]
  return new ResultAsync(
    findAllEmissionFactorCurrent(client, allMode, shipmentDate).then((allFactor) => {
      const factorByMode = new Map(allFactor.map((factor) => [factor.mode, factor]))
      return buildAllLegPriced(allLeg, factorByMode, shipmentDate)
    }),
  )
}

function buildAllLegPriced(
  allLeg: LegLocated[],
  factorByMode: Map<TransportMode, EmissionFactorRow>,
  shipmentDate: string,
): Result<LegPriced[], ShipmentError> {
  const allFieldError: FieldError[] = allLeg
    .map((leg, index) => ({ leg, index }))
    .filter(({ leg }) => factorByMode.get(leg.mode) === undefined)
    .map(({ leg, index }) => ({
      path: `all_leg.${index}.mode`,
      code: "emission_factor_missing",
      message: `No ${leg.mode} emission factor is valid on ${shipmentDate}`,
    }))
  if (allFieldError.length > 0) {
    return err({ type: "emission_factor_missing", allFieldError })
  } else {
    return ok(allLeg.map((leg) => ({ ...leg, factor: factorByMode.get(leg.mode)! })))
  }
}

function createShipmentWithLeg(
  client: pg.PoolClient,
  customerId: string,
  request: CreateShipmentRequest,
  allLegPriced: LegPriced[],
): ResultAsync<string, ShipmentError> {
  const allLeg = allLegPriced.map((leg) => ({
    ...leg,
    distanceKilometre: calculateDistanceStored(leg.origin, leg.destination),
  }))
  return createShipmentRow(client, {
    customerId,
    reference: request.reference,
    direction: request.direction,
    weightKilogram: request.weight_kilogram,
    shipmentDate: request.shipment_date,
  }).andThen((shipmentId) =>
    ResultAsync.fromSafePromise(
      createLegAndEmissionResult(client, shipmentId, request.weight_kilogram, allLeg).then(() => shipmentId),
    ),
  )
}

async function createLegAndEmissionResult(
  client: pg.PoolClient,
  shipmentId: string,
  weightKilogram: number,
  allLeg: (LegPriced & { distanceKilometre: number })[],
): Promise<void> {
  const allLegId = await createAllLegRow(
    client,
    shipmentId,
    allLeg.map((leg) => ({
      sequence: leg.sequence,
      mode: leg.mode,
      originLocationId: leg.origin.id,
      destinationLocationId: leg.destination.id,
      distanceKilometre: leg.distanceKilometre,
    })),
  )
  await createAllEmissionResultRow(
    client,
    shipmentId,
    allLegId,
    allLeg.map((leg) => {
      const emission = calculateLegEmission(leg.distanceKilometre, weightKilogram, leg.factor)
      return {
        factorId: leg.factor.id,
        weightKilogram,
        distanceKilometre: leg.distanceKilometre,
        tankToWheelKilogramCo2e: emission.tankToWheelKilogramCo2e,
        wellToWheelKilogramCo2e: emission.wellToWheelKilogramCo2e,
      }
    }),
  )
}

function getShipment(
  client: pg.Pool,
  customerId: string,
  shipmentId: string,
): ResultAsync<ShipmentResponse, ShipmentError> {
  return ResultAsync.fromSafePromise(
    findShipmentOrNull(client, customerId, shipmentId).then((shipment) => {
      if (shipment === null) {
        throw new Error(`Shipment ${shipmentId} was just created but cannot be read back`)
      } else {
        return shipment
      }
    }),
  )
}
