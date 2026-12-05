export function validateQuantity(value: number, unit: string): number {
  if (Number.isFinite(value) && value >= 0) {
    return value
  } else {
    throw new RangeError(`A ${unit} amount must be a finite number of zero or more, got ${value}`)
  }
}
