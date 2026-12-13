import {
  calculateDistance,
  calculateLegEmission,
  type CreateShipmentRequestType,
  type FieldErrorType,
  type LegRequestType,
  type ShipmentResponseType,
  type TransportModeType,
} from "@freight-emissions-lab/shared"
import { err, ok, ResultAsync, type Result } from "neverthrow"
import type { Kysely } from "kysely"
import type { DatabaseType } from "@/database/database.js"
import { runInTransaction } from "@/database/run-in-transaction.js"
import type { ShipmentErrorType } from "@/error/shipment-error.js"
import {
  createAllEmissionResultRow,
  createAllLegRow,
  createShipmentRow,
  findAllEmissionFactorCurrent,
  findAllLocationByCode,
  findShipmentOrNull,
  hasCustomer,
  type EmissionFactorRowType,
  type LocationRowType,
} from "@/shipment/shipment-query.js"

const emissionResultVersionFirst = 1

type LegLocatedType = LegRequestType & {
  origin: LocationRowType
  destination: LocationRowType
}

type LegPricedType = LegLocatedType & {
  factor: EmissionFactorRowType
}

// numeric(9, 3) keeps three decimals; the emissions are calculated from the same rounded distance that is stored.
function calculateLegDistanceRoundedForStorage(origin: LocationRowType, destination: LocationRowType): number {
  return Math.round(calculateDistance(origin, destination) * 1000) / 1000
}

export function createShipment(
  database: Kysely<DatabaseType>,
  customerId: string,
  request: CreateShipmentRequestType,
): ResultAsync<ShipmentResponseType, ShipmentErrorType> {
  return runInTransaction(database, (transaction) =>
    validateCustomerExists(transaction, customerId)
      .andThen(() => determineAllLegLocationFromCode(transaction, request.all_leg))
      .andThen((allLegLocated) => determineAllLegEmissionFactorOnShipmentDate(transaction, allLegLocated, request.shipment_date))
      .andThen((allLegPriced) => createShipmentWithLegAndEmissionResult(transaction, customerId, request, allLegPriced))
      .andThen((shipmentId) => getShipmentCreated(transaction, customerId, shipmentId)),
  )
}

function validateCustomerExists(database: Kysely<DatabaseType>, customerId: string): ResultAsync<void, ShipmentErrorType> {
  return new ResultAsync(
    hasCustomer(database, customerId).then((isFound): Result<void, ShipmentErrorType> => {
      if (isFound) {
        return ok(undefined)
      } else {
        return err({ type: "customer_not_found", customerId })
      }
    }),
  )
}

function determineAllLegLocationFromCode(database: Kysely<DatabaseType>, allLeg: LegRequestType[]): ResultAsync<LegLocatedType[], ShipmentErrorType> {
  const allCode = [...new Set(allLeg.flatMap((leg) => [leg.origin_code, leg.destination_code]))]
  return new ResultAsync(
    findAllLocationByCode(database, allCode).then((allLocation) => {
      const locationByCode = new Map(allLocation.map((location) => [location.code, location]))
      return buildAllLegLocated(allLeg, locationByCode)
    }),
  )
}

function buildAllLegLocated(
  allLeg: LegRequestType[],
  locationByCode: Map<string, LocationRowType>,
): Result<LegLocatedType[], ShipmentErrorType> {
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

function validateLegLocation(leg: LegRequestType, index: number, locationByCode: Map<string, LocationRowType>): FieldErrorType[] {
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

function determineAllLegEmissionFactorOnShipmentDate(
  database: Kysely<DatabaseType>,
  allLeg: LegLocatedType[],
  shipmentDate: string,
): ResultAsync<LegPricedType[], ShipmentErrorType> {
  const allMode: TransportModeType[] = [...new Set(allLeg.map((leg) => leg.mode))]
  return new ResultAsync(
    findAllEmissionFactorCurrent(database, allMode, shipmentDate).then((allFactor) => {
      const factorByMode = new Map(allFactor.map((factor) => [factor.mode, factor]))
      return buildAllLegPriced(allLeg, factorByMode, shipmentDate)
    }),
  )
}

function buildAllLegPriced(
  allLeg: LegLocatedType[],
  factorByMode: Map<TransportModeType, EmissionFactorRowType>,
  shipmentDate: string,
): Result<LegPricedType[], ShipmentErrorType> {
  const allFieldError: FieldErrorType[] = allLeg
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

function createShipmentWithLegAndEmissionResult(
  database: Kysely<DatabaseType>,
  customerId: string,
  request: CreateShipmentRequestType,
  allLegPriced: LegPricedType[],
): ResultAsync<string, ShipmentErrorType> {
  const allLeg = allLegPriced.map((leg) => ({
    ...leg,
    distanceKilometre: calculateLegDistanceRoundedForStorage(leg.origin, leg.destination),
  }))
  return createShipmentRow(database, {
    customerId,
    reference: request.reference,
    direction: request.direction,
    weightKilogram: request.weight_kilogram,
    shipmentDate: request.shipment_date,
  }).andThen((shipmentId) =>
    ResultAsync.fromSafePromise(
      createAllLegRowAndEmissionResultRow(database, shipmentId, request.weight_kilogram, allLeg).then(() => shipmentId),
    ),
  )
}

async function createAllLegRowAndEmissionResultRow(
  database: Kysely<DatabaseType>,
  shipmentId: string,
  weightKilogram: number,
  allLeg: (LegPricedType & { distanceKilometre: number })[],
): Promise<void> {
  const legIdBySequence = await createAllLegRow(
    database,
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
    database,
    shipmentId,
    legIdBySequence,
    allLeg.map((leg) => {
      const emission = calculateLegEmission(leg.distanceKilometre, weightKilogram, leg.factor)
      return {
        legSequence: leg.sequence,
        version: emissionResultVersionFirst,
        factorId: leg.factor.id,
        weightKilogram,
        distanceKilometre: leg.distanceKilometre,
        tankToWheelKilogramCo2e: emission.tankToWheelKilogramCo2e,
        wellToWheelKilogramCo2e: emission.wellToWheelKilogramCo2e,
      }
    }),
  )
}

function getShipmentCreated(
  database: Kysely<DatabaseType>,
  customerId: string,
  shipmentId: string,
): ResultAsync<ShipmentResponseType, ShipmentErrorType> {
  return ResultAsync.fromSafePromise(
    findShipmentOrNull(database, customerId, shipmentId).then((shipment) => {
      if (shipment === null) {
        throw new Error(`Shipment ${shipmentId} was just created but cannot be read back`)
      } else {
        return shipment
      }
    }),
  )
}
