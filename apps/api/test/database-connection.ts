export type DatabaseConnectionType = {
  host: string
  port: number
  user: string
  password: string
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseConnection: DatabaseConnectionType
  }
}
