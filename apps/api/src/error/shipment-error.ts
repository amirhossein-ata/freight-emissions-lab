import type { FieldErrorType } from "@freight-emissions-lab/shared"

export type CustomerNotFoundErrorType = {
  type: "customer_not_found"
  customerId: string
}

export type ReferenceDuplicateErrorType = {
  type: "reference_duplicate"
  reference: string
}

export type LocationInvalidErrorType = {
  type: "location_invalid"
  allFieldError: FieldErrorType[]
}

export type EmissionFactorMissingErrorType = {
  type: "emission_factor_missing"
  allFieldError: FieldErrorType[]
}

export type ShipmentNotFoundErrorType = {
  type: "shipment_not_found"
  shipmentId: string
}

export type ShipmentErrorType =
  | CustomerNotFoundErrorType
  | ShipmentNotFoundErrorType
  | ReferenceDuplicateErrorType
  | LocationInvalidErrorType
  | EmissionFactorMissingErrorType
