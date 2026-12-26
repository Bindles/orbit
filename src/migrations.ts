// Orbit schema migrations. The SQL steps live in migration-steps.json so the
// build can serve them as a static asset instead of bundling DDL in the Worker.
// Step 5 is named device checkup and adds device TEXT to members:
// name: 'device checkup'; ALTER TABLE members ADD COLUMN device TEXT.
import data from './migration-steps.json'
import { SCHEMA_MIGRATIONS_SQL, applyStep, migrateWithData, type Migration, type MigrationData } from './migrate-run'

export { SCHEMA_MIGRATIONS_SQL }
export type { Migration } from './migrate-run'

const steps = data as MigrationData
export const MIGRATIONS: Migration[] = steps.steps.map((step) => ({
  version: step.version,
  name: step.name,
  up: (db: D1Database) => applyStep(db, step),
}))
export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version

/** Apply pending migrations in order and return the recorded schema version. */
export function migrate(db: D1Database): Promise<number> {
  return migrateWithData(db, steps)
}
