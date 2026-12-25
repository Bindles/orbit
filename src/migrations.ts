// Orbit schema migrations.
//
// Every change to the D1 schema is a numbered step in MIGRATIONS. The
// schema_migrations table records the version, name and time of each applied
// step, so a normal cold start reads the recorded version and runs only newer
// steps. Tables and columns are inspected once, only inside the baseline step
// that adopts a database created before migrations existed.

export const SCHEMA_MIGRATIONS_SQL = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
)`

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS circles (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at INTEGER NOT NULL, rt_room TEXT, rt_pending INTEGER NOT NULL DEFAULT 0, rt_base TEXT, rt_wave_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, name TEXT NOT NULL, hue INTEGER NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, last_read_seq INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS members_circle ON members(circle_id)`,
  `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, seq INTEGER NOT NULL, member_id TEXT NOT NULL, kind TEXT NOT NULL, body TEXT, media_key TEXT, meta TEXT, client_id TEXT, created_at INTEGER NOT NULL, edited_at INTEGER, deleted INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS messages_circle_seq ON messages(circle_id, seq)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS messages_client ON messages(circle_id, client_id)`,
  `CREATE TABLE IF NOT EXISTS moments (id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, title TEXT NOT NULL, at INTEGER, kind TEXT NOT NULL DEFAULT 'moment', created_by TEXT NOT NULL, created_at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS moments_circle ON moments(circle_id, at)`,
  `CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, member_id TEXT NOT NULL, circle_id TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS subs_circle ON subs(circle_id)`,
  `CREATE TABLE IF NOT EXISTS attempts (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL)`,
  // One row per signed-in device. The raw token is never stored.
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_member ON sessions(member_id)`,
]

// Columns added after the first release. D1 has no ADD COLUMN IF NOT EXISTS, so
// the baseline step adds only the columns an older database is missing.
const MEMBER_ALTERS = [
  ['state', 'TEXT'],
  ['state_at', 'INTEGER'],
  ['place_lat', 'REAL'],
  ['place_lng', 'REAL'],
  ['place_acc', 'REAL'],
  ['place_at', 'INTEGER'],
  ['place_label', 'TEXT'],
  ['phone', 'TEXT'],
  ['note', 'TEXT'],
  ['recovery_hash', 'TEXT'],
  ['removed_at', 'INTEGER'],
  ['removed_by', 'TEXT'],
  ['rejoin_hash', 'TEXT'],
  ['device', 'TEXT'],
] as const
const CIRCLE_ALTERS = [
  ['rt_room', 'TEXT'],
  ['rt_pending', 'INTEGER NOT NULL DEFAULT 0'],
  ['rt_base', 'TEXT'],
  ['rt_wave_at', 'INTEGER'],
  ['admin', 'TEXT'],
] as const
const ALTERS = [
  ...MEMBER_ALTERS.map(([column, type]) => ({
    table: 'members',
    column,
    sql: `ALTER TABLE members ADD COLUMN ${column} ${type}`,
  })),
  ...CIRCLE_ALTERS.map(([column, type]) => ({
    table: 'circles',
    column,
    sql: `ALTER TABLE circles ADD COLUMN ${column} ${type}`,
  })),
]
const LATE_INDEXES = [
  'CREATE UNIQUE INDEX IF NOT EXISTS members_recovery ON members(recovery_hash)',
  'CREATE INDEX IF NOT EXISTS members_rejoin ON members(rejoin_hash)',
]
const LEGACY_SESSION_SQL =
  'INSERT OR IGNORE INTO sessions (token_hash, member_id, created_at) SELECT token_hash, id, created_at FROM members m WHERE NOT EXISTS (SELECT 1 FROM sessions s WHERE s.member_id = m.id)'

// Version 1 is the v0.9.0 baseline. It adopts any database made before
// migrations existed (fresh, very old with missing columns, or current
// production shape) and is safe to run twice if two isolates race.
async function baseline(db: D1Database): Promise<void> {
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)))
  const columns = async (table: 'members' | 'circles'): Promise<Set<string>> => {
    const result = await db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all<{ name: string }>()
    return new Set((result.results || []).map((row) => row.name))
  }
  const haveMembers = await columns('members')
  const haveCircles = await columns('circles')
  for (const alter of ALTERS) {
    if ((alter.table === 'members' ? haveMembers : haveCircles).has(alter.column)) continue
    try {
      await db.prepare(alter.sql).run()
    } catch (e) {
      // Another isolate may have added the column between the check and ALTER.
      if (!/duplicate column/i.test(String((e as { message?: string })?.message || e))) throw e
    }
  }
  await db.batch([
    ...LATE_INDEXES.map((sql) => db.prepare(sql)),
    // Tokens issued before sessions existed still work: give each one a
    // session row once. A signed-out or rotated legacy token was moved off
    // members.token_hash, so this cannot bring it back.
    db.prepare(LEGACY_SESSION_SQL),
  ])
}

// Safer invite links: a hashed token, its circle, an expiry (24 hours) and
// whether it works once. A claimed one-time link keeps used_at and used_by so
// a replay fails and a racing request cannot mistake the winner's claim.
const INVITE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS invites (token_hash TEXT PRIMARY KEY, circle_id TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, one_time INTEGER NOT NULL DEFAULT 1, used_at INTEGER, used_by TEXT)`,
  'CREATE INDEX IF NOT EXISTS invites_circle ON invites(circle_id)',
]

// Device sessions: one public, non-credential id per session row plus a short
// device label, a client kind and a last-seen time; push subscriptions keep
// the public id of the session that created them. Existing rows are backfilled
// so old sessions stay valid and can be listed and signed out.
const DEVICE_SESSION_ALTERS = [
  ['sessions', 'id', 'TEXT'],
  ['sessions', 'label', 'TEXT'],
  ['sessions', 'client', 'TEXT'],
  ['sessions', 'last_seen_at', 'INTEGER'],
  ['subs', 'session_id', 'TEXT'],
] as const

async function deviceSessions(db: D1Database): Promise<void> {
  const columns = async (table: 'sessions' | 'subs'): Promise<Set<string>> => {
    const result = await db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all<{ name: string }>()
    return new Set((result.results || []).map((row) => row.name))
  }
  const haveSessions = await columns('sessions')
  const haveSubs = await columns('subs')
  for (const [table, column, type] of DEVICE_SESSION_ALTERS) {
    if ((table === 'sessions' ? haveSessions : haveSubs).has(column)) continue
    try {
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`).run()
    } catch (e) {
      // Another isolate may have added the column between the check and ALTER.
      if (!/duplicate column/i.test(String((e as { message?: string })?.message || e))) throw e
    }
  }
  await db.batch([
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS sessions_id ON sessions(id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS subs_session ON subs(session_id)'),
    // 22 lowercase hex characters: the same 22-character shape as the
    // base64url public id new sessions get, and safe to use as an id path
    // segment. Old rows keep working without a label.
    db.prepare("UPDATE sessions SET id = lower(hex(randomblob(11))) WHERE id IS NULL OR id = ''"),
    db.prepare('UPDATE sessions SET last_seen_at = created_at WHERE last_seen_at IS NULL'),
    db.prepare("UPDATE sessions SET client = 'web' WHERE client IS NULL"),
  ])
}

export type Migration = {
  version: number
  name: string
  up: (db: D1Database) => Promise<void> | void
}

// Later steps add one column each. A duplicate column means another isolate
// already added it or the baseline adopted a fresh database; both are safe.
async function addColumn(db: D1Database, sql: string): Promise<void> {
  await db
    .prepare(sql)
    .run()
    .catch((e) => {
      if (!/duplicate column/i.test(String((e as { message?: string })?.message || e))) throw e
    })
}

export const MIGRATIONS: Migration[] = [
  { version: 1, name: 'baseline schema and legacy sessions', up: baseline },
  {
    version: 2,
    name: 'safer invite links',
    up: async (db) => {
      await db.batch(INVITE_SCHEMA.map((sql) => db.prepare(sql)))
    },
  },
  { version: 3, name: 'device sessions', up: deviceSessions },
  { version: 4, name: 'admin dashboard', up: (db) => addColumn(db, 'ALTER TABLE circles ADD COLUMN admin TEXT') },
  { version: 5, name: 'device checkup', up: (db) => addColumn(db, 'ALTER TABLE members ADD COLUMN device TEXT') },
]

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version

/** Apply pending migrations in order and return the recorded schema version. */
export async function migrate(db: D1Database): Promise<number> {
  // Read before writing: a normal cold start runs no DDL and no table lookup,
  // it only reads the version table (one D1 round trip). A fresh database (or
  // one made before migrations existed) has no table yet, so the read fails
  // with "no such table" and the table is created before the baseline runs.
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
  for (const migration of MIGRATIONS) {
    if (migration.version <= version) continue
    await migration.up(db)
    // OR IGNORE keeps a racing isolate's record (and its applied_at) rather
    // than failing the boot.
    await db
      .prepare('INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
      .bind(migration.version, migration.name, Date.now())
      .run()
    version = Math.max(version, migration.version)
  }
  return version
}
