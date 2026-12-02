export type DatabaseConnection = {
  host: string
  port: number
  user: string
  password: string
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseConnection: DatabaseConnection
  }
}
