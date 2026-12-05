import type { FieldError } from "@freight-emissions-lab/shared"

export type CustomerNotFoundError = {
  type: "customer_not_found"
  customerId: string
}

export type ReferenceDuplicateError = {
  type: "reference_duplicate"
  reference: string
}

export type LocationInvalidError = {
  type: "location_invalid"
  allFieldError: FieldError[]
}

export type EmissionFactorMissingError = {
  type: "emission_factor_missing"
  allFieldError: FieldError[]
}

export type ShipmentError =
  | CustomerNotFoundError
  | ReferenceDuplicateError
  | LocationInvalidError
  | EmissionFactorMissingError
