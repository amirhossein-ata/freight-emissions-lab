import { z } from "zod"

function validateQuantity(value: number, unit: string): number {
  if (Number.isFinite(value) && value >= 0) {
    return value
  } else {
    throw new RangeError(`A ${unit} amount must be a finite number of zero or more, got ${value}`)
  }
}

export class Weight {
  private constructor(private readonly kilogram: number) {}

  static convertFromKilogram(kilogram: number): Weight {
    return new Weight(validateQuantity(kilogram, "kilogram"))
  }

  convertToKilogram(): number {
    return this.kilogram
  }

  convertToTonne(): number {
    return this.kilogram / 1000
  }
}

export class Distance {
  private constructor(private readonly kilometre: number) {}

  static convertFromKilometre(kilometre: number): Distance {
    return new Distance(validateQuantity(kilometre, "kilometre"))
  }

  convertToKilometre(): number {
    return this.kilometre
  }
}

// pg returns Postgres numeric as a string ("1234.567") so it never loses precision.
const databaseNumericSchema = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .transform(Number)

export const databaseWeightSchema = databaseNumericSchema.transform(Weight.convertFromKilogram)
export const databaseDistanceSchema = databaseNumericSchema.transform(Distance.convertFromKilometre)
