import { describe, expect, it } from "vitest"
import { calculateDistance } from "../src/distance.ts"
import { computeLegEmission } from "../src/emission.ts"

const rotterdam = { latitude: 51.9225, longitude: 4.47917 }
const hamburg = { latitude: 53.5511, longitude: 9.9937 }
const seaFactor = { tankToWheelGramPerTonneKilometre: 7.7, wellToWheelGramPerTonneKilometre: 8.9 }

describe("computeLegEmission", () => {
  it("calculate tank-to-wheel emissions for a sea leg", () => {
    const distance = calculateDistance(rotterdam, hamburg)
    const expectedKilogram = (distance * (1250 / 1000) * 7.7) / 1000

    const emission = computeLegEmission(rotterdam, hamburg, 1250, seaFactor)

    expect(emission.tankToWheelKilogramCo2e).toBeCloseTo(expectedKilogram, 2)
  })

  it("scale emissions with the weight", () => {
    const light = computeLegEmission(rotterdam, hamburg, 1000, seaFactor)
    const heavy = computeLegEmission(rotterdam, hamburg, 2000, seaFactor)

    expect(heavy.tankToWheelKilogramCo2e).toBeCloseTo(light.tankToWheelKilogramCo2e * 2, 1)
  })

  it("reject an emission factor of zero", () => {
    const zeroFactor = { tankToWheelGramPerTonneKilometre: 0, wellToWheelGramPerTonneKilometre: 0 }

    expect(() => computeLegEmission(rotterdam, hamburg, 1250, zeroFactor)).toThrow()
  })
})
