// Schema migration runner. The SQL lives in migration-steps.json, copied to a
// static asset at build time, so the Worker does not carry the DDL in its
// gzip size. Both the Worker and the migration tests use this one runner.
export const SCHEMA_MIGRATIONS_SQL =
  'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)'

export type MigrationData = {
  steps: Array<{ version: number; name: string; sql: string[] }>
  sql?: Record<string, string>
  ext?: Record<string, string>
}
type MigrationStep = MigrationData['steps'][number]
export type Migration = {
  version: number
  name: string
  up: (db: D1Database) => Promise<void> | void
}

export async function applyStep(db: D1Database, step: MigrationStep): Promise<void> {
  for (const sql of step.sql) {
    try {
      await db.prepare(sql).run()
    } catch (e) {
      // A duplicate column means another isolate already added it or the
      // baseline adopted a fresh database; both are safe.
      if (!/duplicate column/i.test(String((e as { message?: string })?.message || e))) throw e
    }
  }
}

/** Apply pending migrations in order and return the recorded schema version. */
export async function migrateWithData(db: D1Database, data: MigrationData): Promise<number> {
  let version = 0
  let known = true
  try {
    const row = await db
      .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
      .first<{ version: number }>()
    version = Number(row?.version || 0)
  } catch (e) {
    if (!/no such table/i.test(String((e as { message?: string })?.message || e))) throw e
    known = false
  }
  if (!known) await db.prepare(SCHEMA_MIGRATIONS_SQL).run()
  for (const step of data.steps) {
    if (step.version <= version) continue
    await applyStep(db, step)
    await db
      .prepare('INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
      .bind(step.version, step.name, Date.now())
      .run()
    version = Math.max(version, step.version)
  }
  return version
}
