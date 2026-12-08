import { numericDatabaseSchema } from "@/unit/numeric-database-schema.js"
import { validateQuantity } from "@/unit/validate-quantity.js"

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

export const weightDatabaseSchema = numericDatabaseSchema.transform(Weight.convertFromKilogram)
