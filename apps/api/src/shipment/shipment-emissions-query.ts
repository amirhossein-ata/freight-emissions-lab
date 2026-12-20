import {
  numericDatabaseSchema,
  throwValueUnhandled,
  type EmissionsResponseType,
  type EmissionsStatusType,
} from "@freight-emissions-lab/shared"
import { sql, type Kysely } from "kysely"
import type { DatabaseType } from "@freight-emissions-lab/database"

type ShipmentEmissionsRowType = {
  emissions_status: EmissionsStatusType
  leg_id: string | null
  leg_sequence: number | null
  tank_to_wheel_kilogram_co2e: string | null
  well_to_wheel_kilogram_co2e: string | null
  calculated_at: Date | null
  total_tank_to_wheel_kilogram_co2e: string
  total_well_to_wheel_kilogram_co2e: string
}

type LegResultRowType = {
  leg_id: string
  leg_sequence: number
  tank_to_wheel_kilogram_co2e: string
  well_to_wheel_kilogram_co2e: string
  calculated_at: Date
}

export async function findShipmentEmissionsOrNull(
  database: Kysely<DatabaseType>,
  customerId: string,
  shipmentId: string,
): Promise<EmissionsResponseType | null> {
  const allRow: ShipmentEmissionsRowType[] = await database
    .with("shipment_of_customer", (queryCreator) =>
      queryCreator
        .selectFrom("shipment")
        .select(["shipment.id", "shipment.emissions_status"])
        .where("shipment.id", "=", shipmentId)
        .where("shipment.customer_id", "=", customerId),
    )
    .with("result_current", (queryCreator) =>
      queryCreator
        .selectFrom("emission_result")
        .innerJoin("shipment_of_customer", "shipment_of_customer.id", "emission_result.shipment_id")
        .distinctOn("emission_result.leg_id")
        .select([
          "emission_result.leg_id",
          "emission_result.tank_to_wheel_kilogram_co2e",
          "emission_result.well_to_wheel_kilogram_co2e",
          "emission_result.calculated_at",
        ])
        .orderBy("emission_result.leg_id")
        .orderBy("emission_result.version", "desc"),
    )
    .with("result_total", (queryCreator) =>
      queryCreator
        .selectFrom("result_current")
        .select((expression) => [
          expression.fn
            .coalesce(expression.fn.sum<string>("result_current.tank_to_wheel_kilogram_co2e"), sql<string>`0`)
            .as("total_tank_to_wheel_kilogram_co2e"),
          expression.fn
            .coalesce(expression.fn.sum<string>("result_current.well_to_wheel_kilogram_co2e"), sql<string>`0`)
            .as("total_well_to_wheel_kilogram_co2e"),
        ]),
    )
    .selectFrom("shipment_of_customer")
    .crossJoin("result_total")
    .leftJoin("result_current", (join) => join.onTrue())
    .leftJoin("leg", "leg.id", "result_current.leg_id")
    .select([
      "shipment_of_customer.emissions_status",
      "result_current.leg_id",
      "leg.sequence as leg_sequence",
      "result_current.tank_to_wheel_kilogram_co2e",
      "result_current.well_to_wheel_kilogram_co2e",
      "result_current.calculated_at",
      "result_total.total_tank_to_wheel_kilogram_co2e",
      "result_total.total_well_to_wheel_kilogram_co2e",
    ])
    .orderBy("leg.sequence")
    .execute()
  if (allRow.length === 0) {
    return null
  } else {
    return buildEmissionsResponse(allRow)
  }
}

// Results and status change together in the worker's transaction (ADR 0006), so the status decides what is shown.
function buildEmissionsResponse(allRow: ShipmentEmissionsRowType[]): EmissionsResponseType {
  const status = allRow[0]!.emissions_status
  switch (status) {
    case "pending":
      return { status: "pending" }
    case "calculated":
      return buildEmissionsCalculatedResponse(allRow)
    case "failed":
      return { status: "failed" }
    default:
      return throwValueUnhandled(status)
  }
}

function buildEmissionsCalculatedResponse(allRow: ShipmentEmissionsRowType[]): EmissionsResponseType {
  const rowFirst = allRow[0]!
  return {
    status: "calculated",
    total: {
      tank_to_wheel_kilogram_co2e: numericDatabaseSchema.parse(rowFirst.total_tank_to_wheel_kilogram_co2e),
      well_to_wheel_kilogram_co2e: numericDatabaseSchema.parse(rowFirst.total_well_to_wheel_kilogram_co2e),
    },
    all_result: allRow.filter(isLegResultRow).map((row) => ({
      leg_id: row.leg_id,
      leg_sequence: row.leg_sequence,
      tank_to_wheel_kilogram_co2e: numericDatabaseSchema.parse(row.tank_to_wheel_kilogram_co2e),
      well_to_wheel_kilogram_co2e: numericDatabaseSchema.parse(row.well_to_wheel_kilogram_co2e),
      calculated_at: row.calculated_at.toISOString(),
    })),
  }
}

function isLegResultRow(row: ShipmentEmissionsRowType): row is ShipmentEmissionsRowType & LegResultRowType {
  return typeof row.leg_id === "string"
}
