import { numericDatabaseSchema } from "./numeric-database-schema.js"
import { validateQuantity } from "./validate-quantity.js"

export class Distance {
  private constructor(private readonly kilometre: number) {}

  static convertFromKilometre(kilometre: number): Distance {
    return new Distance(validateQuantity(kilometre, "kilometre"))
  }

  convertToKilometre(): number {
    return this.kilometre
  }
}

export const distanceDatabaseSchema = numericDatabaseSchema.transform(Distance.convertFromKilometre)
