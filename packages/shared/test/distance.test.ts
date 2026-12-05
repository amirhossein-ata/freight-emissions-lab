import { describe, expect, it } from "vitest"
import { calculateDistance } from "../src/distance.ts"

const rotterdam = { latitude: 51.9225, longitude: 4.47917 }
const hamburg = { latitude: 53.5511, longitude: 9.9937 }

describe("calculateDistance", () => {
  it("return zero for the same location", () => {
    expect(calculateDistance(rotterdam, rotterdam)).toBe(0)
  })

  it("return 111.195 kilometres for one degree of latitude", () => {
    // 6371 × π / 180, worked out by hand
    expect(calculateDistance({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 })).toBeCloseTo(111.195, 3)
  })

  it("return half the Earth's circumference for opposite points", () => {
    // 6371 × π, worked out by hand
    const singapore = { latitude: 1.2903, longitude: 103.8519 }
    const oppositeOfSingapore = { latitude: -1.2903, longitude: -76.1481 }
    expect(calculateDistance(singapore, oppositeOfSingapore)).toBeCloseTo(20015.087, 3)
  })

  it("return about 413 kilometres between Rotterdam and Hamburg", () => {
    expect(calculateDistance(rotterdam, hamburg)).toBeCloseTo(412.9, 1)
  })

  it("return the same distance in both directions", () => {
    expect(calculateDistance(rotterdam, hamburg)).toBeCloseTo(calculateDistance(hamburg, rotterdam), 6)
  })
})
