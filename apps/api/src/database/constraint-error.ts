import { DatabaseError } from "pg"
import type { ShipmentErrorType } from "../error/shipment-error.js"

export type ConstraintContextType = {
  customerId: string
  reference: string
}

type ConstraintRuleType = "unexpected" | ((context: ConstraintContextType) => ShipmentErrorType)

// Every constraint on the tables this API writes. "unexpected" means the request schema or an earlier
// step already rules it out, so a violation is a bug and stays a 500. A test fails when one is missing.
export const ruleByConstraint: Record<string, ConstraintRuleType> = {
  shipment_customer_id_lower_reference_unique: (context) => ({
    type: "reference_duplicate",
    reference: context.reference,
  }),
  shipment_customer_id_foreign_key: (context) => ({ type: "customer_not_found", customerId: context.customerId }),
  shipment_primary_key: "unexpected",
  shipment_reference_check: "unexpected",
  shipment_reference_trimmed_check: "unexpected",
  shipment_direction_check: "unexpected",
  shipment_weight_kilogram_check: "unexpected",
  leg_primary_key: "unexpected",
  leg_id_shipment_id_unique: "unexpected",
  leg_shipment_id_sequence_unique: "unexpected",
  leg_sequence_check: "unexpected",
  leg_origin_destination_check: "unexpected",
  leg_distance_kilometre_check: "unexpected",
  leg_shipment_id_foreign_key: "unexpected",
  leg_origin_location_id_foreign_key: "unexpected",
  leg_destination_location_id_foreign_key: "unexpected",
  emission_result_primary_key: "unexpected",
  emission_result_weight_kilogram_check: "unexpected",
  emission_result_distance_kilometre_check: "unexpected",
  emission_result_tank_to_wheel_check: "unexpected",
  emission_result_well_to_wheel_check: "unexpected",
  emission_result_shipment_id_foreign_key: "unexpected",
  emission_result_leg_id_shipment_id_foreign_key: "unexpected",
  emission_result_factor_id_foreign_key: "unexpected",
}

export function convertConstraintError(error: unknown, context: ConstraintContextType): ShipmentErrorType {
  const rule = findRuleOrUndefined(error)
  if (rule === undefined || rule === "unexpected") {
    throw error
  } else {
    return rule(context)
  }
}

function findRuleOrUndefined(error: unknown): ConstraintRuleType | undefined {
  if (error instanceof DatabaseError) {
    return ruleByConstraint[error.constraint ?? ""]
  } else {
    return undefined
  }
}
