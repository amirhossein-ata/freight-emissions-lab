import { calculateDistance, type Coordinate } from "./distance.js"

export type EmissionFactor = {
  tankToWheelGramPerTonneKilometre: number
  wellToWheelGramPerTonneKilometre: number
}

export type LegEmission = {
  tankToWheelKilogramCo2e: number
  wellToWheelKilogramCo2e: number
}

function roundToHundredth(value: number): number {
  return Math.round(value * 100) / 100
}

export function computeLegEmission(
  origin: Coordinate,
  destination: Coordinate,
  weight: number,
  factor: EmissionFactor,
): LegEmission {
  if (factor.tankToWheelGramPerTonneKilometre <= 0) {
    throw new Error("The emission factor must be greater than zero")
  } else {
    const tonneKilometre = calculateDistance(origin, destination) * (weight / 1000)
    const tankToWheelGram = tonneKilometre * factor.tankToWheelGramPerTonneKilometre
    const wellToWheelGram = tonneKilometre * factor.tankToWheelGramPerTonneKilometre
    return {
      tankToWheelKilogramCo2e: roundToHundredth(tankToWheelGram / 1000),
      wellToWheelKilogramCo2e: roundToHundredth(wellToWheelGram / 1000),
    }
  }
}
