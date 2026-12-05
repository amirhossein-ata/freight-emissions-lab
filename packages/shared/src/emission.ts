import type { EmissionFactor } from "./type/emission-factor.js"
import type { LegEmission } from "./type/leg-emission.js"

const kilogramPerTonne = 1000
const gramPerKilogram = 1000

function isNegativeOrNotFinite(value: number): boolean {
  return value < 0 || !Number.isFinite(value)
}

export function calculateLegEmission(
  distanceKilometre: number,
  weightKilogram: number,
  factor: EmissionFactor,
): LegEmission {
  const allInput = [
    distanceKilometre,
    weightKilogram,
    factor.tankToWheelGramPerTonneKilometre,
    factor.wellToWheelGramPerTonneKilometre,
  ]
  if (allInput.some(isNegativeOrNotFinite)) {
    throw new RangeError("Distance, weight and emission factors must be finite numbers of zero or more")
  } else {
    const tonneKilometre = distanceKilometre * (weightKilogram / kilogramPerTonne)
    return {
      tankToWheelKilogramCo2e: (tonneKilometre * factor.tankToWheelGramPerTonneKilometre) / gramPerKilogram,
      wellToWheelKilogramCo2e: (tonneKilometre * factor.wellToWheelGramPerTonneKilometre) / gramPerKilogram,
    }
  }
}
