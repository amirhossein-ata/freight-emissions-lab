import type { EmissionFactorType } from "@/type/emission-factor.js"
import type { LegEmissionType } from "@/type/leg-emission.js"

const kilogramPerTonne = 1000
const gramPerKilogram = 1000

function isValidQuantity(value: number): boolean {
  return Number.isFinite(value) && value >= 0
}

export function calculateLegEmission(
  distanceKilometre: number,
  weightKilogram: number,
  factor: EmissionFactorType,
): LegEmissionType {
  const allInput = [
    distanceKilometre,
    weightKilogram,
    factor.tankToWheelGramPerTonneKilometre,
    factor.wellToWheelGramPerTonneKilometre,
  ]
  if (allInput.every(isValidQuantity)) {
    const tonneKilometre = distanceKilometre * (weightKilogram / kilogramPerTonne)
    return {
      tankToWheelKilogramCo2e: (tonneKilometre * factor.tankToWheelGramPerTonneKilometre) / gramPerKilogram,
      wellToWheelKilogramCo2e: (tonneKilometre * factor.wellToWheelGramPerTonneKilometre) / gramPerKilogram,
    }
  } else {
    throw new RangeError("Distance, weight and emission factors must be finite numbers of zero or more")
  }
}
