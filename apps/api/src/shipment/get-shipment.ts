import type { EmissionsResponseType, ShipmentResponseType } from "@freight-emissions-lab/shared"
import type { Kysely } from "kysely"
import { errAsync, okAsync, ResultAsync } from "neverthrow"
import type { DatabaseType } from "@freight-emissions-lab/database"
import type { ShipmentErrorType } from "@/error/shipment-error.js"
import { findShipmentEmissionsOrNull } from "@/shipment/shipment-emissions-query.js"
import { findShipmentOrNull } from "@/shipment/shipment-query.js"

export function getShipment(
  database: Kysely<DatabaseType>,
  customerId: string,
  shipmentId: string,
): ResultAsync<ShipmentResponseType, ShipmentErrorType> {
  return ResultAsync.fromSafePromise(findShipmentOrNull(database, customerId, shipmentId)).andThen((shipment) =>
    validateShipmentFoundForCustomer(shipment, shipmentId),
  )
}

export function getShipmentEmissions(
  database: Kysely<DatabaseType>,
  customerId: string,
  shipmentId: string,
): ResultAsync<EmissionsResponseType, ShipmentErrorType> {
  return ResultAsync.fromSafePromise(findShipmentEmissionsOrNull(database, customerId, shipmentId)).andThen(
    (emissions) => validateShipmentFoundForCustomer(emissions, shipmentId),
  )
}

function validateShipmentFoundForCustomer<ValueType>(
  value: ValueType | null,
  shipmentId: string,
): ResultAsync<ValueType, ShipmentErrorType> {
  if (value === null) {
    return errAsync({ type: "shipment_not_found", shipmentId })
  } else {
    return okAsync(value)
  }
}
