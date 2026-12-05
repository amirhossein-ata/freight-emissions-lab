import { describe, expect, it } from "vitest"
import { calculateDistance } from "../src/distance.ts"

const rotterdam = { latitude: 51.9225, longitude: 4.47917 }
const hamburg = { latitude: 53.5511, longitude: 9.9937 }

describe("calculateDistance", () => {
  it("return zero for the same location", () => {
    expect(calculateDistance(rotterdam, rotterdam)).toBe(0)
  })

  it("return the same distance in both directions", () => {
    expect(calculateDistance(rotterdam, hamburg)).toBeCloseTo(calculateDistance(hamburg, rotterdam), 6)
  })

  it("return a positive distance between two different locations", () => {
    expect(calculateDistance(rotterdam, hamburg)).toBeGreaterThan(0)
  })
})
