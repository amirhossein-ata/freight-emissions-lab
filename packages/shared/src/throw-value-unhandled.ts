export function throwValueUnhandled(value: never): never {
  throw new Error(`Unhandled value: ${String(value)}`)
}
