import { describe, expect, it } from "vitest"
import { calculateLegEmission } from "../src/emission.ts"

const seaFactor = { tankToWheelGramPerTonneKilometre: 7.7, wellToWheelGramPerTonneKilometre: 8.9 }

describe("calculateLegEmission", () => {
  it("calculate both emissions for a sea leg, worked out by hand", () => {
    // 411.3 kilometres × 1.25 tonnes = 514.125 tonne-kilometres
    // tank-to-wheel: 514.125 × 7.7 = 3958.7625 grams; well-to-wheel: 514.125 × 8.9 = 4575.7125 grams
    const emission = calculateLegEmission(411.3, 1250, seaFactor)

    expect(emission.tankToWheelKilogramCo2e).toBeCloseTo(3.9587625, 9)
    expect(emission.wellToWheelKilogramCo2e).toBeCloseTo(4.5757125, 9)
  })

  it("keep small results without rounding them away", () => {
    // 1 kilometre × 0.1 tonnes × 7.7 grams = 0.77 grams
    const emission = calculateLegEmission(1, 100, seaFactor)

    expect(emission.tankToWheelKilogramCo2e).toBeCloseTo(0.00077, 9)
  })

  it("return zero tank-to-wheel for a zero factor, as for an electric train", () => {
    const electricRailFactor = { tankToWheelGramPerTonneKilometre: 0, wellToWheelGramPerTonneKilometre: 6.5 }

    const emission = calculateLegEmission(100, 1000, electricRailFactor)

    expect(emission.tankToWheelKilogramCo2e).toBe(0)
    expect(emission.wellToWheelKilogramCo2e).toBeCloseTo(0.65, 9)
  })

  it("reject a negative weight", () => {
    expect(() => calculateLegEmission(411.3, -1, seaFactor)).toThrow(RangeError)
  })

  it("reject a distance that is not a finite number", () => {
    expect(() => calculateLegEmission(Number.NaN, 1250, seaFactor)).toThrow(RangeError)
  })
})
