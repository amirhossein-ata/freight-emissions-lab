import { describe, expect, it } from "vitest"
import { distanceDatabaseSchema, Distance } from "../src/unit/distance.ts"
import { weightDatabaseSchema, Weight } from "../src/unit/weight.ts"

describe("Weight and Distance", () => {
  it("keep kilograms and kilometres inside and convert on the way out", () => {
    expect(Weight.convertFromKilogram(1250).convertToTonne()).toBe(1.25)
    expect(Distance.convertFromKilometre(411.3).convertToKilometre()).toBe(411.3)
  })

  it("refuse a negative or non-finite amount", () => {
    expect(() => Weight.convertFromKilogram(-1)).toThrow(RangeError)
    expect(() => Distance.convertFromKilometre(Number.NaN)).toThrow(RangeError)
  })

  it("turn the strings pg returns for numeric into instances", () => {
    expect(weightDatabaseSchema.parse("5000.000").convertToKilogram()).toBe(5000)
    expect(distanceDatabaseSchema.parse("18000.125").convertToKilometre()).toBe(18000.125)
  })

  it("reject a string that is not a number", () => {
    expect(weightDatabaseSchema.safeParse("12abc").success).toBe(false)
  })
})
