import { DatabaseError } from "pg"
import type { ShipmentErrorType } from "../error/shipment-error.js"

export type ConstraintContextType = {
  customerId: string
  reference: string
}

type ConstraintRuleType = (context: ConstraintContextType) => ShipmentErrorType

// The constraints a valid request can still break. Any other violation is a bug and stays a 500.
export const ruleByConstraint: Record<string, ConstraintRuleType> = {
  shipment_customer_id_lower_reference_unique: (context) => ({
    type: "reference_duplicate",
    reference: context.reference,
  }),
  shipment_customer_id_foreign_key: (context) => ({ type: "customer_not_found", customerId: context.customerId }),
}

export function convertConstraintError(error: unknown, context: ConstraintContextType): ShipmentErrorType {
  const rule = findRuleOrUndefined(error)
  if (rule === undefined) {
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
