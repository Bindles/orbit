// Schema migration checks. These need no server: each fixture is an in-memory
// SQLite database shaped like an old Orbit database, the fixed v0.9.0
// production schema, or a fresh database.
import { Database } from 'bun:sqlite'
import { createHash } from 'node:crypto'
import { MIGRATIONS, SCHEMA_VERSION, migrate } from '../src/migrations.ts'

let pass = 0
let fail = 0
const check = (name, cond, extra) => {
  if (cond) {
    pass++
    console.log(`\x1b[32mok\x1b[0m   ${name}`)
  } else {
    fail++
    console.log(`\x1b[31mFAIL\x1b[0m ${name}${extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''}`)
  }
}

/** D1-shaped adapter over an in-memory bun:sqlite database. */
function migrationDb(db = new Database(':memory:')) {
  const make = (sql, params = []) => ({
    sql,
    params,
    bind: (...values) => make(sql, values),
    first: async (col) => {
      const row = db.query(sql).get(...params)
      if (row === undefined || row === null) return null
      return col ? row[col] : row
    },
    all: async () => ({ results: db.query(sql).all(...params), success: true, meta: {} }),
    run: async () => {
      const info = db.query(sql).run(...params)
      return { results: [], success: true, meta: { changes: info.changes } }
    },
  })
  return {
    prepare: (sql) => make(sql),
    batch: async (statements) => {
      db.exec('BEGIN')
      try {
        const results = statements.map((s) => {
          const info = db.query(s.sql).run(...s.params)
          return { results: [], success: true, meta: { changes: info.changes } }
        })
        db.exec('COMMIT')
        return results
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    close: () => db.close(),
    // Synchronous shortcut for assertions on the migrated schema and rows.
    query: (sql) => db.query(sql),
  }
}

const sha = (value) => createHash('sha256').update(value).digest('hex')
const cols = (db, table) => db.query(`SELECT name FROM pragma_table_info('${table}')`).all().map((r) => r.name)
const objects = (db) =>
  db
    .query("SELECT name FROM sqlite_master WHERE type IN ('table','index')")
    .all()
    .map((r) => r.name)
const migrationRows = (db) => db.query('SELECT version, name, applied_at FROM schema_migrations ORDER BY version').all()
const addMember = (db, id, circleId, name, hue, tokenHash, createdAt) =>
  db
    .query('INSERT INTO members (id, circle_id, name, hue, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, circleId, name, hue, tokenHash, createdAt)

// 1. A very old database: base columns only, no sessions table.
{
  const oldRaw = new Database(':memory:')
  oldRaw.exec(`
    CREATE TABLE circles (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE members (id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, name TEXT NOT NULL, hue INTEGER NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, last_read_seq INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE messages (id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, seq INTEGER NOT NULL, member_id TEXT NOT NULL, kind TEXT NOT NULL, body TEXT, media_key TEXT, meta TEXT, client_id TEXT, created_at INTEGER NOT NULL, edited_at INTEGER, deleted INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE moments (id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, title TEXT NOT NULL, at INTEGER, kind TEXT NOT NULL DEFAULT 'moment', created_by TEXT NOT NULL, created_at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE subs (endpoint TEXT PRIMARY KEY, member_id TEXT NOT NULL, circle_id TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE attempts (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
  `)
  const t0 = Date.now()
  oldRaw.exec(`INSERT INTO circles (id, code, name, created_at) VALUES ('c_old', 'OLD234', 'Old circle', ${t0})`)
  const validLegacy = 'valid-legacy-token'
  const signedOutLegacy = 'signed-out-legacy-token'
  addMember(oldRaw, 'u_active', 'c_old', 'Still In', 18, sha(validLegacy), t0)
  // Old sign-out moved the member off the raw token, so this row holds a
  // random hash and the old token appears nowhere in the database.
  addMember(oldRaw, 'u_out', 'c_old', 'Signed Out', 42, sha('rotated-away'), t0)

  const oldDb = migrationDb(oldRaw)
  const oldVersion = await migrate(oldDb)
  const oldRows = migrationRows(oldDb)
  check(
    'old database upgrades to the current schema version',
    oldVersion === SCHEMA_VERSION && oldVersion === 5,
    oldVersion,
  )
  check(
    'schema_migrations records each applied step',
    oldRows.length === 5 &&
      oldRows.every((row, i) => row.version === MIGRATIONS[i].version && row.name === MIGRATIONS[i].name) &&
      oldRows.every((row) => Number(row.applied_at) > 0),
    oldRows,
  )
  const memberCols = cols(oldDb, 'members')
  const circleCols = cols(oldDb, 'circles')
  const names = objects(oldDb)
  check(
    'old tables gain later columns, tables and indexes',
    ['state', 'phone', 'recovery_hash', 'removed_at', 'rejoin_hash', 'device'].every((c) => memberCols.includes(c)) &&
      ['rt_room', 'rt_pending', 'rt_base', 'rt_wave_at', 'admin'].every((c) => circleCols.includes(c)) &&
      ['sessions', 'invites', 'schema_migrations', 'members_recovery', 'members_rejoin', 'sessions_member', 'invites_circle', 'sessions_id', 'subs_session'].every((n) =>
        names.includes(n),
      ),
    { memberCols, circleCols },
  )
  const activeSession = oldDb.query('SELECT member_id FROM sessions WHERE token_hash = ?').get(sha(validLegacy))
  check('active legacy token gets a session row', activeSession?.member_id === 'u_active', activeSession ?? null)
  const signedOutSession = oldDb.query('SELECT member_id FROM sessions WHERE token_hash = ?').get(sha(signedOutLegacy))
  const signedOutMember = oldDb.query('SELECT id FROM members WHERE token_hash = ?').get(sha(signedOutLegacy))
  check(
    'signed-out legacy token stays invalid',
    !signedOutSession && !signedOutMember,
    { signedOutSession: signedOutSession ?? null, signedOutMember: signedOutMember ?? null },
  )
  const appliedBefore = oldRows[0].applied_at
  const oldAgain = await migrate(oldDb)
  const oldRowsAgain = migrationRows(oldDb)
  check(
    'a second run is a no-op',
    oldAgain === 5 && oldRowsAgain.length === 5 && oldRowsAgain[0].applied_at === appliedBefore,
    { oldAgain, oldRowsAgain },
  )
  // A lost version row (crash after the DDL, before the insert) must not break
  // the next boot: the baseline step runs again safely and re-records itself.
  oldDb.prepare('DELETE FROM schema_migrations').run()
  const oldRecovered = await migrate(oldDb)
  const oldRowsRecovered = migrationRows(oldDb)
  const sessionCount = oldDb.query('SELECT COUNT(*) AS n FROM sessions').get().n
  check(
    'lost version record is re-adopted and re-recorded safely',
    oldRecovered === 5 &&
      oldRowsRecovered.length === 5 &&
      oldRowsRecovered.every((row, i) => row.version === i + 1 && row.name === MIGRATIONS[i].name) &&
      sessionCount === 2,
    { oldRecovered, oldRowsRecovered, sessionCount },
  )
  oldDb.close()
}

// 2. The fixed v0.9.0 production schema (before schema_migrations existed).
{
  const prodDb = migrationDb()
  // Fixed DDL copied from the v0.9.0 build, not generated by migrate(), so a
  // mistake in the baseline step cannot hide behind the same helper.
  prodDb.query(`CREATE TABLE circles (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at INTEGER NOT NULL,
    rt_room TEXT, rt_pending INTEGER NOT NULL DEFAULT 0, rt_base TEXT, rt_wave_at INTEGER
  )`).run()
  prodDb.query(`CREATE TABLE members (
    id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, name TEXT NOT NULL, hue INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, last_read_seq INTEGER NOT NULL DEFAULT 0,
    state TEXT, state_at INTEGER, place_lat REAL, place_lng REAL, place_acc REAL, place_at INTEGER,
    place_label TEXT, phone TEXT, note TEXT, recovery_hash TEXT, removed_at INTEGER, removed_by TEXT, rejoin_hash TEXT
  )`).run()
  prodDb.query('CREATE INDEX members_circle ON members(circle_id)').run()
  prodDb.query(`CREATE TABLE messages (
    id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, seq INTEGER NOT NULL, member_id TEXT NOT NULL,
    kind TEXT NOT NULL, body TEXT, media_key TEXT, meta TEXT, client_id TEXT, created_at INTEGER NOT NULL,
    edited_at INTEGER, deleted INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0
  )`).run()
  prodDb.query('CREATE INDEX messages_circle_seq ON messages(circle_id, seq)').run()
  prodDb.query('CREATE UNIQUE INDEX messages_client ON messages(circle_id, client_id)').run()
  prodDb.query(`CREATE TABLE moments (
    id TEXT PRIMARY KEY, circle_id TEXT NOT NULL, title TEXT NOT NULL, at INTEGER,
    kind TEXT NOT NULL DEFAULT 'moment', created_by TEXT NOT NULL, created_at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0
  )`).run()
  prodDb.query('CREATE INDEX moments_circle ON moments(circle_id, at)').run()
  prodDb.query(`CREATE TABLE subs (
    endpoint TEXT PRIMARY KEY, member_id TEXT NOT NULL, circle_id TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL
  )`).run()
  prodDb.query('CREATE INDEX subs_circle ON subs(circle_id)').run()
  prodDb.query('CREATE TABLE attempts (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL)').run()
  prodDb.query(`CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL, created_at INTEGER NOT NULL
  )`).run()
  prodDb.query('CREATE INDEX sessions_member ON sessions(member_id)').run()
  prodDb.query('CREATE UNIQUE INDEX members_recovery ON members(recovery_hash)').run()
  prodDb.query('CREATE INDEX members_rejoin ON members(rejoin_hash)').run()

  const t0 = Date.now()
  prodDb
    .prepare("INSERT INTO circles (id, code, name, created_at) VALUES ('c_prod', 'PROD23', 'Prod copy', ?)")
    .bind(t0)
    .run()
  addMember(prodDb, 'u_modern', 'c_prod', 'Modern', 18, sha('modern-token'), t0)
  addMember(prodDb, 'u_legacy', 'c_prod', 'Legacy', 42, sha('prod-legacy-token'), t0)
  const prodSignedOutHash = sha('prod-signed-out-token')
  addMember(prodDb, 'u_signedout', 'c_prod', 'Signed out', 205, sha('rotated-prod'), t0)
  prodDb
    .prepare('INSERT INTO sessions (token_hash, member_id, created_at) VALUES (?, ?, ?)')
    .bind(sha('modern-token'), 'u_modern', t0)
    .run()

  const prodVersion = await migrate(prodDb)
  const prodRows = migrationRows(prodDb)
  const prodSessions = prodDb.query('SELECT token_hash, member_id FROM sessions').all()
  check(
    'v0.9.0 database without the version table is adopted once',
    prodVersion === 5 &&
      prodRows.length === 5 &&
      prodRows.every((row, i) => row.version === i + 1 && row.name === MIGRATIONS[i].name) &&
      objects(prodDb).includes('invites') &&
      cols(prodDb, 'circles').includes('admin'),
    { prodVersion, prodRows },
  )
  const signedOutProd = prodDb.query('SELECT id FROM members WHERE token_hash = ?').get(prodSignedOutHash)
  check(
    'existing sessions survive, legacy sessions are added, signed-out stays invalid',
    prodSessions.some((s) => s.member_id === 'u_modern' && s.token_hash === sha('modern-token')) &&
      prodSessions.some((s) => s.member_id === 'u_legacy' && s.token_hash === sha('prod-legacy-token')) &&
      !prodSessions.some((s) => s.token_hash === prodSignedOutHash) &&
      !signedOutProd,
    prodSessions,
  )
  // An older Worker starting against a database migrated by a newer one must
  // not try to run steps it does not know or re-run the baseline.
  prodDb
    .prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (6, 'future step', 1)")
    .run()
  const future = await migrate(prodDb)
  const futureRows = migrationRows(prodDb)
  check(
    'a recorded newer version stops older code from running steps',
    future === 6 && futureRows.length === 6 && futureRows[5].version === 6,
    { future, futureRows },
  )
  prodDb.close()
}

// 3. Fresh database with two cold starts racing each other.
{
  const freshDb = migrationDb()
  const [freshA, freshB] = await Promise.all([migrate(freshDb), migrate(freshDb)])
  const freshRows = migrationRows(freshDb)
  const freshNames = objects(freshDb)
  check(
    'concurrent first boots both reach the current version with one row per step',
    freshA === 5 &&
      freshB === 5 &&
      freshRows.length === 5 &&
      freshRows.every((row, i) => row.version === i + 1 && row.name === MIGRATIONS[i].name),
    { freshA, freshB, freshRows },
  )
  check(
    'fresh database has every table, column and index',
    ['circles', 'members', 'messages', 'moments', 'subs', 'attempts', 'sessions', 'invites', 'schema_migrations'].every((n) =>
      freshNames.includes(n),
    ) &&
      ['members_recovery', 'members_rejoin', 'sessions_member', 'messages_client', 'invites_circle', 'sessions_id', 'subs_session'].every((n) =>
        freshNames.includes(n),
      ) &&
      ['state', 'removed_at', 'rejoin_hash', 'device'].every((c) => cols(freshDb, 'members').includes(c)) &&
      cols(freshDb, 'circles').includes('admin') &&
      ['expires_at', 'one_time', 'used_at', 'used_by'].every((c) => cols(freshDb, 'invites').includes(c)) &&
      ['id', 'label', 'client', 'last_seen_at'].every((c) => cols(freshDb, 'sessions').includes(c)) &&
      cols(freshDb, 'sessions').length === 7 &&
      cols(freshDb, 'subs').includes('session_id'),
    { freshNames },
  )
  freshDb.close()
}

// 4. Step 3 upgrade from step 2 with existing sessions and subscriptions.
{
  const db2 = migrationDb()
  db2.query('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)').run()
  await MIGRATIONS[0].up(db2)
  await MIGRATIONS[1].up(db2)
  const t0 = Date.now()
  db2.query('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(1, MIGRATIONS[0].name, 1)
  db2.query('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(2, MIGRATIONS[1].name, 1)
  db2
    .query('INSERT INTO circles (id, code, name, created_at) VALUES (?, ?, ?, ?)')
    .run('c_step2', 'STEP23', 'Step 2 circle', t0)
  addMember(db2, 'u_one', 'c_step2', 'One', 18, sha('step2-token-one'), t0 - 5000)
  addMember(db2, 'u_two', 'c_step2', 'Two', 42, sha('step2-token-two'), t0 - 1000)
  db2
    .query('INSERT INTO sessions (token_hash, member_id, created_at) VALUES (?, ?, ?)')
    .run(sha('step2-token-one'), 'u_one', t0 - 5000)
  db2
    .query('INSERT INTO sessions (token_hash, member_id, created_at) VALUES (?, ?, ?)')
    .run(sha('step2-token-two'), 'u_two', t0 - 1000)
  db2
    .query('INSERT INTO subs (endpoint, member_id, circle_id, data, created_at) VALUES (?, ?, ?, ?, ?)')
    .run('https://push.example/old', 'u_one', 'c_step2', '{"endpoint":"https://push.example/old"}', t0 - 5000)

  const beforeSessions = cols(db2, 'sessions')
  const beforeSubs = cols(db2, 'subs')
  check(
    'step 2 database has no device session columns yet',
    beforeSessions.length === 3 && !beforeSubs.includes('session_id'),
    { beforeSessions, beforeSubs },
  )

  const v3 = await migrate(db2)
  const rows3 = migrationRows(db2)
  const sessionRows = db2.query('SELECT token_hash, member_id, created_at, id, label, client, last_seen_at FROM sessions ORDER BY created_at').all()
  const names3 = objects(db2)
  check(
    'steps 3 to 5 record device sessions, admin dashboard and device checkup',
    v3 === 5 &&
      rows3.length === 5 &&
      rows3[2].version === 3 &&
      rows3[2].name === 'device sessions' &&
      rows3[3].version === 4 &&
      rows3[3].name === 'admin dashboard' &&
      rows3[4].version === 5 &&
      rows3[4].name === 'device checkup',
    { v3, rows3 },
  )
  check(
    'step 3 adds the session columns, subs link and indexes',
    ['id', 'label', 'client', 'last_seen_at'].every((c) => cols(db2, 'sessions').includes(c)) &&
      cols(db2, 'subs').includes('session_id') &&
      names3.includes('sessions_id') &&
      names3.includes('subs_session'),
    { sessionCols: cols(db2, 'sessions'), subsCols: cols(db2, 'subs'), names3 },
  )
  check(
    'step 3 backfills a 22-character public id, client and last seen time',
    sessionRows.length === 2 &&
      sessionRows.every(
        (r) =>
          typeof r.id === 'string' &&
          /^[0-9a-f]{22}$/.test(r.id) &&
          r.client === 'web' &&
          Number(r.last_seen_at) === Number(r.created_at) &&
          r.label === null,
      ) &&
      new Set(sessionRows.map((r) => r.id)).size === 2,
    sessionRows,
  )
  check(
    'step 4 adds the circle admin column and keeps existing circles',
    cols(db2, 'circles').includes('admin') &&
      db2.query('SELECT admin FROM circles WHERE id = ?').get('c_step2')?.admin === null,
    { circleCols: cols(db2, 'circles') },
  )
  check(
    'step 5 adds the member device column and keeps existing members',
    cols(db2, 'members').includes('device') &&
      db2.query('SELECT device FROM members WHERE id = ?').get('u_one')?.device === null,
    { memberCols: cols(db2, 'members') },
  )
  const oldSub = db2.query('SELECT session_id FROM subs WHERE endpoint = ?').get('https://push.example/old')
  check('old push subscription keeps a null session link', oldSub && oldSub.session_id === null, oldSub ?? null)
  let duplicateRejected = false
  try {
    db2
      .query('INSERT INTO sessions (token_hash, member_id, created_at, id, client, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(sha('step2-token-three'), 'u_one', t0, sessionRows[0].id, 'web', t0)
  } catch {
    duplicateRejected = true
  }
  check('sessions_id unique index rejects a duplicate public id', duplicateRejected)
  const oldAgain = await migrate(db2)
  const afterRows = db2.query('SELECT id, last_seen_at FROM sessions ORDER BY created_at').all()
  check(
    'step 3 rerun is a no-op and keeps existing ids',
    oldAgain === 5 &&
      migrationRows(db2).length === 5 &&
      afterRows.length === 2 &&
      afterRows[0].id === sessionRows[0].id &&
      afterRows[1].id === sessionRows[1].id,
    { oldAgain, afterRows },
  )
  db2.close()
}

if (fail > 0) {
  console.log(`\n  ${pass} passed, ${fail} failed`)
  process.exit(1)
}
console.log(`\n  ${pass} passed, 0 failed`)
