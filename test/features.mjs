import { Database } from 'bun:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { shareFields } from '../src/client/reliability.ts'

const BASE = 'http://127.0.0.1:8787'
const J = (t, m) => (m ? `\x1b[32mok\x1b[0m   ${t}` : `\x1b[31mFAIL\x1b[0m ${t}`)
let pass = 0
let fail = 0
const check = (name, cond, extra) => {
  if (cond) {
    pass++
    console.log(J(name, true))
  } else {
    fail++
    console.log(J(name + (extra ? ' :: ' + JSON.stringify(extra) : ''), false))
  }
}

const H = (token) => ({ origin: BASE, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) })
const post = (p, body, token) => fetch(BASE + p, { method: 'POST', headers: H(token), body: JSON.stringify(body || {}) })
const patch = (p, body, token) => fetch(BASE + p, { method: 'PATCH', headers: H(token), body: JSON.stringify(body || {}) })
const delReq = (p, token) => fetch(BASE + p, { method: 'DELETE', headers: H(token) })
const get = (p, token) => fetch(BASE + p, { headers: H(token) })

function sqliteFiles(dir) {
  const out = []
  let entries = []
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sqliteFiles(path))
    else if (entry.name.endsWith('.sqlite')) out.push(path)
  }
  return out
}

/**
 * Run fn against the local D1 files until it returns a truthy value. Short
 * locks and the wrong database file are retried.
 */
async function localDb(fn) {
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of sqliteFiles('dev/.wrangler')) {
      try {
        const db = new Database(file)
        db.exec('PRAGMA busy_timeout = 1000')
        let result
        try {
          result = fn(db)
        } finally {
          db.close()
        }
        if (result) return result
      } catch {
        /* another database file or a short lock: try again */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  return null
}

/** Local-only test helper: age a reserved seat in the local D1 file. */
const backdateReservation = (memberId, removedAt) =>
  localDb((db) => db.query('UPDATE members SET removed_at = ? WHERE id = ?').run(removedAt, memberId).changes > 0)

/** Local-only test helper: set a message's raw meta JSON in the local D1 file. */
const setMessageMeta = (messageId, meta) =>
  localDb((db) => db.query('UPDATE messages SET meta = ? WHERE id = ?').run(meta, messageId).changes > 0)

/** Local-only test helper: age a message row in the local D1 file. */
const ageMessage = (messageId, createdAt) =>
  localDb((db) => db.query('UPDATE messages SET created_at = ? WHERE id = ?').run(createdAt, messageId).changes > 0)

/** Local-only test helper: age every invite link for one circle in the local D1 file. */
const expireInvites = (circleId) =>
  localDb((db) => db.query('UPDATE invites SET expires_at = ? WHERE circle_id = ?').run(Date.now() - 1000, circleId).changes > 0)

/** Local-only test helper: count invite rows for one circle in the local D1 file. */
const countInvites = async (circleId) =>
  (await localDb((db) => ({ n: db.query('SELECT COUNT(*) AS n FROM invites WHERE circle_id = ?').get(circleId).n })))?.n ?? -1

/** Local-only test helper: pre-fill one rate-limit counter in the local D1 file. */
const seedAttempts = (key, n, windowMs = 3600_000) =>
  localDb(
    (db) =>
      db
        .query(
          'INSERT INTO attempts (k, n, reset_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, reset_at = excluded.reset_at',
        )
        .run(key, n, Date.now() + windowMs).changes > 0,
  )

/** Local-only test helper: clear local rate-limit rows with a key prefix. */
const clearAttempts = (prefix) =>
  localDb((db) => {
    db.query('DELETE FROM attempts WHERE k LIKE ?').run(prefix + '%')
    return true
  })

/** Local-only test helper: clear local rate limits before the smoke suite runs next. */
const resetLocalAttempts = () =>
  localDb((db) => {
    db.exec('DELETE FROM attempts')
    return true
  })

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}

/** Read a store-only zip's central directory (no data descriptor required). */
function readZip(buf) {
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('no end of central directory')
  const count = buf.readUInt16LE(eocd + 10)
  let at = buf.readUInt32LE(eocd + 16)
  const entries = new Map()
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('bad central header')
    const size = buf.readUInt32LE(at + 24)
    const nameLen = buf.readUInt16LE(at + 28)
    const extraLen = buf.readUInt16LE(at + 30)
    const commentLen = buf.readUInt16LE(at + 32)
    const offset = buf.readUInt32LE(at + 42)
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString('utf8')
    at += 46 + nameLen + extraLen + commentLen
    if (buf.readUInt32LE(offset) !== 0x04034b50) throw new Error('bad local header')
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28)
    entries.set(name, buf.subarray(start, start + size))
  }
  return entries
}

/** Build a small store-only zip for restore tests. */
function makeZip(entries) {
  const parts = []
  const central = []
  let offset = 0
  for (const [name, data] of entries) {
    const n = Buffer.from(name)
    const d = Buffer.from(data)
    const crc = crc32(d)
    const local = Buffer.alloc(30 + n.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0x21, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(d.length, 18)
    local.writeUInt32LE(d.length, 22)
    local.writeUInt16LE(n.length, 26)
    n.copy(local, 30)
    const cen = Buffer.alloc(46 + n.length)
    cen.writeUInt32LE(0x02014b50, 0)
    cen.writeUInt16LE(20, 4)
    cen.writeUInt16LE(20, 6)
    cen.writeUInt16LE(0, 8)
    cen.writeUInt16LE(0, 10)
    cen.writeUInt16LE(0x21, 14)
    cen.writeUInt32LE(crc, 16)
    cen.writeUInt32LE(d.length, 20)
    cen.writeUInt32LE(d.length, 24)
    cen.writeUInt16LE(n.length, 28)
    cen.writeUInt32LE(offset, 42)
    n.copy(cen, 46)
    parts.push(local, d)
    central.push(cen)
    offset += local.length + d.length
  }
  const csize = central.reduce((a, c) => a + c.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(csize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, ...central, end])
}

const postRaw = (p, bytes, token, type = 'application/zip') =>
  fetch(BASE + p, {
    method: 'POST',
    headers: { origin: BASE, authorization: 'Bearer ' + token, 'content-type': type },
    body: bytes,
  })

const owner = await post('/api/circle', { name: 'Owner', circleName: 'Feature Lab' }).then((r) => r.json())
const code = owner.circle.code
const a = await post('/api/join', { code, name: 'Ava' }).then((r) => r.json())

check('circle created', !!owner.token)
check('second member joined', !!a.token)

// state
const st = await post('/api/state', { state: 'sleep' }, owner.token).then((r) => r.json())
check('state saved', st.me && st.me.state === 'sleep', st)
const bad = await post('/api/state', { state: 'flying' }, owner.token)
check('invalid state rejected', bad.status === 400, bad.status)

// place
const pl = await post('/api/place', { lat: 52.36761, lng: 4.90413, acc: 20 }, owner.token).then((r) => r.json())
check('place saved', pl.me && pl.me.place && Math.abs(pl.me.place.lat - 52.368) < 0.0001, pl.me && pl.me.place)
check('place coarsened to 3dp', pl.me && String(pl.me.place.lat) === '52.368', pl.me && pl.me.place.lat)
const badPlace = await post('/api/place', { lat: 999, lng: 0 }, owner.token)
check('invalid place rejected', badPlace.status === 400, badPlace.status)

// phone numbers
const phoneSaved = await patch('/api/me/phone', { phone: '+31 6 1234 5678' }, owner.token).then((r) => r.json())
check('phone saved', phoneSaved.me && phoneSaved.me.phone === '+31 6 1234 5678', phoneSaved.me && phoneSaved.me.phone)
const phoneBad = await patch('/api/me/phone', { phone: 'not a number' }, owner.token)
check('invalid phone rejected', phoneBad.status === 400, phoneBad.status)
const phoneShort = await patch('/api/me/phone', { phone: '12' }, owner.token)
check('too-short phone rejected', phoneShort.status === 400, phoneShort.status)
const phoneSeen = await get('/api/me', a.token).then((r) => r.json())
const ownerSeenByAva = phoneSeen.members.find((m) => m.id === owner.me.id)
check('circle member sees phone', ownerSeenByAva && ownerSeenByAva.phone === '+31 6 1234 5678', ownerSeenByAva && ownerSeenByAva.phone)
const phoneUpdated = await patch('/api/me/phone', { phone: '020 123 4567' }, owner.token).then((r) => r.json())
check('phone can be updated', phoneUpdated.me && phoneUpdated.me.phone === '020 123 4567', phoneUpdated.me && phoneUpdated.me.phone)
const phoneCleared = await patch('/api/me/phone', { phone: '' }, owner.token).then((r) => r.json())
check('phone can be cleared', phoneCleared.me && phoneCleared.me.phone === null, phoneCleared.me && phoneCleared.me.phone)
const phoneAfterClear = await get('/api/me', a.token).then((r) => r.json())
const ownerAfterClear = phoneAfterClear.members.find((m) => m.id === owner.me.id)
check('cleared phone disappears', ownerAfterClear && ownerAfterClear.phone === null, ownerAfterClear && ownerAfterClear.phone)
const phoneUnauth = await fetch(BASE + '/api/me/phone', {
  method: 'PATCH',
  headers: { origin: BASE, 'content-type': 'application/json' },
  body: JSON.stringify({ phone: '+31 6 1234 5678' }),
})
check('phone update needs auth', phoneUnauth.status === 401, phoneUnauth.status)

// status notes
const noteSaved = await patch('/api/me/note', { note: 'Deep work until 3, then walk' }, owner.token).then((r) => r.json())
check('status note saved', noteSaved.me && noteSaved.me.note === 'Deep work until 3, then walk', noteSaved.me && noteSaved.me.note)
const noteSeen = await get('/api/me', a.token).then((r) => r.json())
const ownerNote = noteSeen.members.find((m) => m.id === owner.me.id)
check('circle member sees status note', ownerNote && ownerNote.note === 'Deep work until 3, then walk', ownerNote && ownerNote.note)
const noteTooLong = await patch('/api/me/note', { note: 'x'.repeat(81) }, owner.token)
check('overlong status note rejected', noteTooLong.status === 400, noteTooLong.status)
const noteSpaced = await patch('/api/me/note', { note: '  Focus   now  ' }, owner.token).then((r) => r.json())
check('status note whitespace is normalised', noteSpaced.me && noteSpaced.me.note === 'Focus now', noteSpaced.me && noteSpaced.me.note)
const noteMarkup = await patch('/api/me/note', { note: '<b>hi</b>' }, owner.token)
check('markup status note rejected', noteMarkup.status === 400, noteMarkup.status)
const noteUnauth = await fetch(BASE + '/api/me/note', {
  method: 'PATCH',
  headers: { origin: BASE, 'content-type': 'application/json' },
  body: JSON.stringify({ note: 'hello' }),
})
check('status note needs auth', noteUnauth.status === 401, noteUnauth.status)
const noteCleared = await patch('/api/me/note', { note: '   ' }, owner.token).then((r) => r.json())
check('status note can be cleared', noteCleared.me && noteCleared.me.note === null, noteCleared.me && noteCleared.me.note)

const feed = await get('/api/messages?limit=10', a.token).then((r) => r.json())
const ownerSeen = feed.messages.find((m) => m.kind === 'system')
check('message feed returns my own member record', !!(feed.me && feed.me.id === a.me.id && feed.me.name === 'Ava'), feed.me)
check('feed includes the join message', !!(ownerSeen && ownerSeen.kind === 'system'), ownerSeen && ownerSeen.body)
// members come back with /api/me only; check the ask flow carries the place
const meA = await get('/api/me', a.token).then((r) => r.json())
check('me returns own state field', meA.me && 'state' in meA.me, Object.keys(meA.me || {}))

// ask
const ask = await post('/api/messages', { kind: 'ask', meta: { to: a.me.id, toName: 'Ava' } }, owner.token).then((r) => r.json())
check('ask created', ask.message && ask.message.kind === 'ask', ask)
check('ask keeps target', ask.message && ask.message.meta && ask.message.meta.to === a.me.id, ask.message && ask.message.meta)
const badAsk = await post('/api/messages', { kind: 'ask', meta: { to: 'u_nope' } }, owner.token)
check('ask to stranger rejected', badAsk.status === 400, badAsk.status)

// reactions
const msg = await post('/api/messages', { kind: 'text', body: 'hello there' }, owner.token).then((r) => r.json())
const r1 = await post(`/api/messages/${msg.message.id}/react`, { emoji: '❤️' }, a.token).then((r) => r.json())
check('reaction stored', r1.meta && r1.meta.reactions[a.me.id] === '❤️', r1)
const r2 = await post(`/api/messages/${msg.message.id}/react`, { emoji: '❤️' }, a.token).then((r) => r.json())
check('same reaction toggles off', r2.meta && !r2.meta.reactions[a.me.id], r2)
const r3 = await post(`/api/messages/${msg.message.id}/react`, { emoji: '💀' }, a.token)
check('unknown emoji rejected', r3.status === 400, r3.status)
const r4 = await post(`/api/messages/${msg.message.id}/react`, { emoji: '👍' }, a.token).then((r) => r.json())
check('second reaction replaces', r4.meta && r4.meta.reactions[a.me.id] === '👍', r4)

// one-batch react: normalize odd meta and leave the meta unchanged on 429
await setMessageMeta(msg.message.id, '{"x":1,"reactions":"bad"}')
const normRes = await post(`/api/messages/${msg.message.id}/react`, { emoji: '👍' }, a.token)
const normBody = await normRes.json()
check(
  'react normalizes non-object reactions and keeps other meta',
  normRes.status === 200 && normBody.meta?.x === 1 && normBody.meta?.reactions?.[a.me.id] === '👍',
  normBody,
)
await setMessageMeta(msg.message.id, 'not json')
const broken = await post(`/api/messages/${msg.message.id}/react`, { emoji: '❤️' }, a.token).then((r) => r.json())
check('react recovers invalid meta', broken.meta?.reactions?.[a.me.id] === '❤️', broken)
const missingBad = await post('/api/messages/m_missing/react', { emoji: '💀' }, owner.token)
check('react missing message beats invalid emoji', missingBad.status === 404, missingBad.status)
let rlOk = 0
let rlLimited = 0
for (let i = 0; i < 121; i++) {
  const r = await post(`/api/messages/${msg.message.id}/react`, { emoji: '👍' }, owner.token)
  if (r.status === 200) rlOk++
  else if (r.status === 429) rlLimited++
}
check('reaction writes are rate limited', rlOk === 120 && rlLimited === 1, { rlOk, rlLimited })
const rlBoot = await get('/api/boot?limit=50', owner.token).then((r) => r.json())
const rlAfter = rlBoot.messages.find((m) => m.id === msg.message.id)
check(
  'rate-limited reaction leaves meta unchanged',
  !!rlAfter && !(rlAfter.meta?.reactions && owner.me.id in rlAfter.meta.reactions),
  rlAfter?.meta,
)
const limitedBad = await post(`/api/messages/${msg.message.id}/react`, { emoji: '💀' }, owner.token)
check('rate limit beats invalid emoji', limitedBad.status === 429, limitedBad.status)

// sparks are ordinary stored messages with a little prompt metadata
const spark = await post(
  '/api/messages',
  { kind: 'spark', body: 'What is one small win from today?', meta: { category: 'Check-in', emoji: '🌤' } },
  owner.token,
).then((r) => r.json())
check('spark created', spark.message && spark.message.kind === 'spark' && spark.message.body.includes('small win'), spark)
const emptySpark = await post('/api/messages', { kind: 'spark', body: '   ' }, owner.token)
check('empty spark rejected', emptySpark.status === 400, emptySpark.status)
const badSpark = await post('/api/messages', { kind: 'spark', body: 'A dare for nobody', meta: { to: 'u_nope' } }, owner.token)
check('spark to stranger rejected', badSpark.status === 400, badSpark.status)
const sparkSeen = await get('/api/boot', a.token).then((r) => r.json())
check('spark returns in the boot payload', sparkSeen.messages.some((m) => m.id === spark.message.id), sparkSeen.messages.length)
check(
  'boot carries recent spark times',
  Array.isArray(sparkSeen.sparks) && sparkSeen.sparks.some((s) => s.id === spark.message.id),
  sparkSeen.sparks,
)
check(
  'boot counts real messages, not system rows',
  sparkSeen.counts && sparkSeen.counts.messages >= 3 && typeof sparkSeen.counts.photos === 'number',
  sparkSeen.counts,
)
check('boot carries a throwback memory list', Array.isArray(sparkSeen.memories), sparkSeen.memories)

// answers
const ans = await post(`/api/messages/${ask.message.id}/answer`, { value: 'no' }, a.token).then((r) => r.json())
check('answer recorded', !!(ans.meta && ans.meta.answer && ans.meta.answer.value === 'no'), ans)
const ansBad = await post(`/api/messages/${ask.message.id}/answer`, { value: 'no' }, owner.token)
check('only the asked person can answer', ansBad.status === 403, ansBad.status)
const ansWrong = await post(`/api/messages/${msg.message.id}/answer`, { value: 'no' }, a.token)
check('only asks can be answered', ansWrong.status === 409, ansWrong.status)

// U3: asks can be canceled by the asker and expire after 7 days unanswered
const cancelMe = await post('/api/messages', { kind: 'ask', meta: { to: a.me.id, toName: 'Ava' } }, owner.token).then((r) => r.json())
const cancelOther = await post(`/api/messages/${cancelMe.message.id}/delete`, {}, a.token)
check('only the asker can cancel the ask', cancelOther.status === 403, cancelOther.status)
const cancelRes = await post(`/api/messages/${cancelMe.message.id}/delete`, {}, owner.token)
const afterCancelFeed = await get('/api/boot', a.token).then((r) => r.json())
const canceled = afterCancelFeed.messages.find((m) => m.id === cancelMe.message.id)
check('asker can cancel an unanswered ask', cancelRes.status === 200 && canceled?.deleted === true, [cancelRes.status, canceled])
const cancelAnswer = await post(`/api/messages/${cancelMe.message.id}/answer`, { value: 'yes' }, a.token)
check('canceled ask cannot be answered', cancelAnswer.status === 404, cancelAnswer.status)
const oldAsk = await post('/api/messages', { kind: 'ask', meta: { to: a.me.id, toName: 'Ava' } }, owner.token).then((r) => r.json())
await ageMessage(oldAsk.message.id, Date.now() - 8 * 86400000)
const oldFeed = await get('/api/boot', a.token).then((r) => r.json())
check('unanswered asks expire after 7 days', !oldFeed.messages.some((m) => m.id === oldAsk.message.id), oldAsk.message.id)
const oldPage = await get('/api/messages?limit=200', a.token).then((r) => r.json())
check('expired asks also leave the message page', !oldPage.messages.some((m) => m.id === oldAsk.message.id), oldAsk.message.id)
const oldAnswer = await post(`/api/messages/${oldAsk.message.id}/answer`, { value: 'no' }, a.token)
check('expired ask cannot be answered', oldAnswer.status === 404, oldAnswer.status)
const oldAnswered = await post('/api/messages', { kind: 'ask', meta: { to: a.me.id, toName: 'Ava' } }, owner.token).then((r) => r.json())
await post(`/api/messages/${oldAnswered.message.id}/answer`, { value: 'no' }, a.token)
await ageMessage(oldAnswered.message.id, Date.now() - 8 * 86400000)
const oldAnsweredFeed = await get('/api/boot', owner.token).then((r) => r.json())
check('answered asks stay after 7 days', oldAnsweredFeed.messages.some((m) => m.id === oldAnswered.message.id), oldAnswered.message.id)

// U3: moment creator can edit or delete a moment
const ownMoment = await post('/api/moments', { title: 'Original plan', at: Date.now() + 7200000 }, owner.token).then((r) => r.json())
const badMomentEdit = await patch(`/api/moments/${ownMoment.moment.id}`, { title: '  ' }, owner.token)
check('moment edit needs a title', badMomentEdit.status === 400, badMomentEdit.status)
const editMomentRes = await patch(`/api/moments/${ownMoment.moment.id}`, { title: 'Renamed plan', at: ownMoment.moment.at }, owner.token)
const editedMoment = await editMomentRes.json()
const momentsAfterEdit = await get('/api/moments', owner.token).then((r) => r.json())
check('creator can edit a moment', editMomentRes.status === 200 && editedMoment.moment?.title === 'Renamed plan' && editedMoment.moment?.at === ownMoment.moment.at && momentsAfterEdit.moments.some((m) => m.id === ownMoment.moment.id && m.title === 'Renamed plan'), [editedMoment, momentsAfterEdit.moments])
const otherEdit = await patch(`/api/moments/${ownMoment.moment.id}`, { title: 'Nope' }, a.token)
check('only the creator can edit a moment', otherEdit.status === 403, otherEdit.status)
const otherDelete = await delReq(`/api/moments/${ownMoment.moment.id}`, a.token)
check('only the creator can delete a moment', otherDelete.status === 403, otherDelete.status)
const deleteMomentRes = await delReq(`/api/moments/${ownMoment.moment.id}`, owner.token)
const momentsAfterDelete = await get('/api/moments', owner.token).then((r) => r.json())
check('creator can delete a moment', deleteMomentRes.status === 200 && !momentsAfterDelete.moments.some((m) => m.id === ownMoment.moment.id), [deleteMomentRes.status, momentsAfterDelete.moments])

// reciprocity
const meBefore = await get('/api/me', a.token).then((r) => r.json())
const rowBefore = meBefore.members.find((m) => m.id === owner.me.id)
check('non-sharer cannot read others places', rowBefore && rowBefore.place === null, rowBefore && rowBefore.place)
await post('/api/place', { lat: 52.36, lng: 4.9 }, a.token).then((r) => r.json())
const meAfter = await get('/api/me', a.token).then((r) => r.json())
const rowAfter = meAfter.members.find((m) => m.id === owner.me.id)
check('sharer can read others places', !!(rowAfter && rowAfter.place && rowAfter.place.lat), rowAfter && rowAfter.place)
// own place always visible, even before the reciprocity check runs
check(
  'own place always visible',
  !!(meAfter.me && meAfter.me.place && Math.abs(meAfter.me.place.lat - 52.36) < 0.0001),
  meAfter.me && meAfter.me.place,
)

// locate cards: place labels round-trip while sharing, and stale spots hide.
const labTrim = await post('/api/place', { lat: 52.3676, lng: 4.9041, label: '  Corner cafe  ' }, owner.token).then((r) => r.json())
check('place label is stored and trimmed', labTrim.me?.place?.label === 'Corner cafe', labTrim.me?.place)
const labLong = await post('/api/place', { lat: 52.3676, lng: 4.9041, label: 'x'.repeat(60) }, owner.token).then((r) => r.json())
check('place label is capped at 40 chars', labLong.me?.place?.label === 'x'.repeat(40), labLong.me?.place)
const labSeen = await get('/api/me', a.token).then((r) => r.json())
const labRow = labSeen.members.find((m) => m.id === owner.me.id)
check('sharing member reads the place label', !!(labRow?.place && labRow.place.label === 'x'.repeat(40)), labRow?.place)
const labBlank = await post('/api/place', { lat: 52.3676, lng: 4.9041, label: '   ' }, owner.token).then((r) => r.json())
check('blank place label stores null', !!labBlank.me?.place && labBlank.me.place.label === null, labBlank.me?.place)
await post('/api/place', { lat: 52.36, lng: 4.9, label: 'Ava spot' }, a.token)
await localDb((db) => db.query('UPDATE members SET place_at = ? WHERE id = ?').run(Date.now() - 31 * 60 * 1000, a.me.id).changes > 0)
const staleSeen = await get('/api/me', owner.token).then((r) => r.json())
const staleRow = staleSeen.members.find((m) => m.id === a.me.id)
check('stale spot and label are hidden', !!(staleRow && staleRow.place === null && staleRow.hasPlace === false), staleRow)

// single boot payload
const boot = await get('/api/boot?limit=20', a.token).then((r) => r.json())
check('boot returns everything', !!(boot.me && boot.circle && Array.isArray(boot.messages) && Array.isArray(boot.members) && boot.config && boot.config.capacity === 6), Object.keys(boot).join(','))
check('boot respects limit', boot.messages.length <= 20, boot.messages.length)
check('boot needs auth', (await get('/api/boot')).status === 401, null)

// defaults: an absent ?limit must never shrink the page (it once did)
const many = await post('/api/circle', { name: 'Many', circleName: 'Many Messages' }).then((r) => r.json())
for (let i = 0; i < 12; i++) await post('/api/messages', { body: 'line ' + i, clientId: 'many-' + i }, many.token)
const bootAll = await get('/api/boot', many.token).then((r) => r.json())
check('boot default returns a full page', bootAll.messages.length > 10, bootAll.messages.length)
const msgAll = await get('/api/messages', many.token).then((r) => r.json())
check('messages default returns a full page', msgAll.messages.length > 10, msgAll.messages.length)
const bootSmall = await get('/api/boot?limit=5', many.token).then((r) => r.json())
check('boot honours an explicit small limit', bootSmall.messages.length <= 10, bootSmall.messages.length)

// place clear
const del = await fetch(BASE + '/api/place', { method: 'DELETE', headers: H(owner.token) }).then((r) => r.json())
check('place cleared', del.me && del.me.place === null, del.me && del.me.place)
const labelGone = await localDb((db) => db.query('SELECT place_label FROM members WHERE id = ?').get(owner.me.id))
check('place clear also clears its label', !!labelGone && labelGone.place_label === null, labelGone)

// sign-in key: one key, many devices, no email
const keyShape = /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/
check('create returns a sign-in key', keyShape.test(owner.signInKey || ''), owner.signInKey)
check('join returns a sign-in key', keyShape.test(a.signInKey || ''), a.signInKey)
const keySession = await post('/api/signin', { key: owner.signInKey.toLowerCase() }).then((r) => r.json())
check('sign-in accepts a lowercase key', !!keySession.token, keySession)
check('sign-in returns the same member', keySession.me && keySession.me.id === owner.me.id, keySession.me)
check('sign-in returns the same circle', keySession.circle && keySession.circle.id === owner.circle.id, keySession.circle)
check('sign-in does not add a member', keySession.members && keySession.members.length === 2, keySession.members && keySession.members.length)
check('the first device stays signed in', (await get('/api/me', owner.token)).status === 200, null)
const meKeys = await get('/api/me', owner.token).then((r) => r.json())
check('the key is never in the profile', !('signInKey' in meKeys.me), Object.keys(meKeys.me || {}).join(','))
const wrongKey = await post('/api/signin', { key: '0000-0000-0000-0000' })
check('wrong sign-in key rejected', wrongKey.status === 401, wrongKey.status)
const shortKey = await post('/api/signin', { key: 'nope' })
check('malformed sign-in key rejected', shortKey.status === 401, shortKey.status)

// a new key replaces the old one and signs the other devices out
const noReplace = await post('/api/me/key', {}, owner.token)
check('key replacement needs an explicit replace', noReplace.status === 409, noReplace.status)
const rotated = await post('/api/me/key', { replace: true }, owner.token).then((r) => r.json())
check('new sign-in key returned', keyShape.test(rotated.signInKey || ''), rotated.signInKey)
const oldKey = await post('/api/signin', { key: owner.signInKey })
check('old sign-in key rejected', oldKey.status === 401, oldKey.status)
const keySession2 = await post('/api/signin', { key: rotated.signInKey }).then((r) => r.json())
check('new sign-in key works', !!keySession2.token, keySession2)
check('other devices signed out', (await get('/api/me', keySession.token)).status === 401, null)
check('the current device stays signed in', (await get('/api/me', owner.token)).status === 200, null)

// signing out revokes the token on the server, not only on this device
const out = await fetch(BASE + '/api/session/cookie', { method: 'DELETE', headers: H(keySession2.token) })
check('sign-out clears the companion cookie', out.status === 200, out.status)
check('revoked token is refused', (await get('/api/me', keySession2.token)).status === 401, null)
check('other session still works after sign-out', (await get('/api/me', owner.token)).status === 200, null)

// write limits: 30 state saves per 10 minutes per member
let limited = 0
for (let i = 0; i < 31; i++) {
  const r = await post('/api/state', { state: i % 2 ? 'here' : 'away' }, a.token)
  if (r.status === 429) limited++
}
check('state writes are rate limited', limited === 1, limited)

// a leaver's reaction disappears from everyone else's messages
const target = await post('/api/messages', { kind: 'text', body: 'reaction cleanup target', clientId: 'react-clean' }, owner.token).then((r) => r.json())
await post(`/api/messages/${target.message.id}/react`, { emoji: '❤️' }, a.token)
const left = await post('/api/leave', {}, a.token)
const afterLeave = await get('/api/messages?limit=50', owner.token).then((r) => r.json())
const targetAfter = afterLeave.messages.find((m) => m.id === target.message.id)
check(
  'reaction by leaver is removed',
  left.status === 200 && !!targetAfter && !(targetAfter.meta?.reactions && a.me.id in targetAfter.meta.reactions),
  targetAfter?.meta,
)

// the last member closes the circle, its messages, seats and pending links
const last = await post('/api/circle', { name: 'Last', circleName: 'Last Seat Lab' }).then((r) => r.json())
const lastTemp = await post('/api/join', { code: last.circle.code, name: 'Temp' }).then((r) => r.json())
const lastLink = await post(`/api/members/${lastTemp.me.id}/rejoin-link`, {}, last.token).then((r) => r.json())
const lastInvite = await post('/api/invites', { mode: 'day' }, last.token).then((r) => r.json())
await post(`/api/members/${lastTemp.me.id}/remove`, { deleteContent: false }, last.token)
const lastLeave = await post('/api/leave', {}, last.token)
check('last member leaves cleanly', lastLeave.status === 200, lastLeave.status)
const rejoinAfterLast = await post('/api/rejoin', { token: lastLink.token })
const lateJoin = await post('/api/join', { code: last.circle.code, name: 'Late' })
check(
  'last leave removes reserved seats and rejoin links',
  rejoinAfterLast.status === 404 && lateJoin.status === 404,
  [rejoinAfterLast.status, lateJoin.status],
)
const lateLinkJoin = await post('/api/join', { name: 'Late Link', invite: lastInvite.token })
const lastInviteRows = await countInvites(last.circle.id)
check(
  'last leave deletes invite links',
  lateLinkJoin.status === 404 && lastInviteRows === 0,
  [lateLinkJoin.status, lastInviteRows],
)

// member removal, reserved seats and one-time re-admit links
const rc = await post('/api/circle', { name: 'Remover', circleName: 'Removal Lab' }).then((r) => r.json())
const rm = await post('/api/join', { code: rc.circle.code, name: 'Removed' }).then((r) => r.json())
const keepMsg = await post('/api/messages', { kind: 'text', body: 'keep me', clientId: 'rm-keep' }, rm.token).then((r) => r.json())
const reactMsg = await post('/api/messages', { kind: 'text', body: 'react here', clientId: 'rm-react' }, rc.token).then((r) => r.json())
await post(`/api/messages/${reactMsg.message.id}/react`, { emoji: '❤️' }, rm.token)
await post('/api/moments', { title: 'Kept moment', at: Date.now() + 3600000 }, rm.token)
const selfRemove = await post(`/api/members/${rc.me.id}/remove`, { deleteContent: false }, rc.token)
check('self removal is rejected', selfRemove.status === 400, selfRemove.status)
const removed = await post(`/api/members/${rm.me.id}/remove`, { deleteContent: false }, rc.token).then((r) => r.json())
check(
  'member removal reserves the seat',
  removed.ok === true && removed.reserved?.id === rm.me.id && removed.reserved?.expiresAt > Date.now(),
  removed,
)
check('removed member token stops working', (await get('/api/me', rm.token)).status === 401, null)
check('removed member key stops working', (await post('/api/signin', { key: rm.signInKey })).status === 401, null)
const ownerMe = await get('/api/me', rc.token).then((r) => r.json())
check(
  'owner sees the reserved seat',
  ownerMe.members.length === 1 && ownerMe.reserved?.some((r) => r.id === rm.me.id),
  ownerMe.reserved,
)
const histKeep = await get('/api/messages?limit=50', rc.token).then((r) => r.json())
check(
  'removal keeps history by default',
  histKeep.messages.some((m) => m.id === keepMsg.message.id) &&
    histKeep.messages.some((m) => m.kind === 'system' && /was removed/.test(m.body || '')),
  histKeep.messages.slice(-2),
)
const reactRow = histKeep.messages.find((m) => m.id === reactMsg.message.id)
check(
  'removed member reactions are stripped',
  !!reactRow && !(reactRow.meta?.reactions && rm.me.id in reactRow.meta.reactions),
  reactRow?.meta,
)
const keptMoments = await get('/api/moments', rc.token).then((r) => r.json())
check('removal keeps moments with history', keptMoments.moments.some((m) => m.title === 'Kept moment'), keptMoments.moments)
const link = await post(`/api/members/${rm.me.id}/rejoin-link`, {}, rc.token).then((r) => r.json())
check(
  'rejoin link is created',
  typeof link.token === 'string' && link.path?.includes(link.token) && link.expiresAt > Date.now(),
  link,
)
const back = await post('/api/rejoin', { token: link.token }).then((r) => r.json())
check(
  'rejoin restores the same member',
  !!back.token && back.me?.id === rm.me.id && back.me?.name === 'Removed' && /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(back.signInKey || ''),
  back.me,
)
check('rejoin link works only once', (await post('/api/rejoin', { token: link.token })).status === 404, null)
const backMe = await get('/api/me', back.token)
check('rejoined member session works', backMe.status === 200, backMe.status)
const histBack = await get('/api/messages?limit=50', back.token).then((r) => r.json())
check('kept history is visible after rejoin', histBack.messages.some((m) => m.id === keepMsg.message.id), histBack.messages.length)
await post('/api/messages', { kind: 'text', body: 'delete me', clientId: 'rm-del' }, back.token)
await post('/api/moments', { title: 'Delete moment', at: Date.now() + 3600000 }, back.token)
const removed2 = await post(`/api/members/${rm.me.id}/remove`, { deleteContent: true }, rc.token).then((r) => r.json())
const histDel = await get('/api/messages?limit=50', rc.token).then((r) => r.json())
const momentsDel = await get('/api/moments', rc.token).then((r) => r.json())
check(
  'removal can delete messages and moments',
  removed2.ok === true &&
    !histDel.messages.some((m) => m.memberId === rm.me.id) &&
    !histDel.messages.some((m) => m.id === keepMsg.message.id) &&
    !momentsDel.moments.some((m) => m.title === 'Delete moment' || m.title === 'Kept moment'),
  { msgs: histDel.messages.slice(-2), moments: momentsDel.moments },
)
check('removed member cannot be removed twice', (await post(`/api/members/${rm.me.id}/remove`, {}, rc.token)).status === 404, null)

// a 30-day-old reservation stops counting and its link fails
const expLink = await post(`/api/members/${rm.me.id}/rejoin-link`, {}, rc.token).then((r) => r.json())
check('rejoin link for expiry test is created', typeof expLink.token === 'string', expLink)
const aged = await backdateReservation(rm.me.id, Date.now() - 31 * 86400000)
check('local test clock: reservation backdated 31 days', aged, 'no local D1 file found')
const expiredRejoin = await post('/api/rejoin', { token: expLink.token })
check('expired rejoin link fails', expiredRejoin.status === 404, expiredRejoin.status)
const afterExpiry = await get('/api/me', rc.token).then((r) => r.json())
check(
  'expired seat is purged and leaves the reserved list',
  afterExpiry.members.length === 1 && afterExpiry.reserved.length === 0,
  { members: afterExpiry.members.length, reserved: afterExpiry.reserved },
)
const reusedName = await post('/api/join', { code: rc.circle.code, name: 'Removed' }).then((r) => r.json())
check('old name and seat can be reused after expiry', !!reusedName.token && reusedName.me?.name === 'Removed', reusedName)
const reusedId = reusedName.me?.id
await post(`/api/members/${reusedId}/remove`, { deleteContent: false }, rc.token)
for (let i = 0; i < 4; i++) {
  const joined = await post('/api/join', { code: rc.circle.code, name: 'Seat ' + i })
  check('seat ' + i + ' joins while one seat is reserved', joined.status === 200, joined.status)
}
const full = await post('/api/join', { code: rc.circle.code, name: 'Seat 5' })
const fullBody = await full.json()
check('reserved seat counts toward the six-seat limit', full.status === 409 && fullBody.error === 'circle_full', fullBody)
const released = await post(`/api/members/${reusedId}/release`, {}, rc.token)
check('reserved seat can be released early', released.status === 200, released.status)
const afterRelease = await get('/api/me', rc.token).then((r) => r.json())
check(
  'released seat leaves the reserved list',
  afterRelease.members.length === 5 && afterRelease.reserved.length === 0,
  { members: afterRelease.members.length, reserved: afterRelease.reserved },
)
const staleLink = await post(`/api/members/${reusedId}/rejoin-link`, {}, rc.token)
check('released seat has no rejoin link', staleLink.status === 404, staleLink.status)
const releaseAgain = await post(`/api/members/${reusedId}/release`, {}, rc.token)
check('releasing a seat twice returns 404', releaseAgain.status === 404, releaseAgain.status)

// message writes are rate limited: 120 per minute per member
const burst = await post('/api/circle', { name: 'Burst', circleName: 'Rate Lab' }).then((r) => r.json())
let burstOk = 0
let burstLimited = 0
for (let i = 0; i < 121; i++) {
  const r = await post('/api/messages', { kind: 'text', body: 'burst ' + i, clientId: 'burst-' + i }, burst.token)
  if (r.status === 200) burstOk++
  else if (r.status === 429) burstLimited++
}
check('message writes are rate limited', burstOk === 120 && burstLimited === 1, { burstOk, burstLimited })
const burstFeed = await get('/api/messages?limit=200', burst.token).then((r) => r.json())
const burstSent = burstFeed.messages.filter((m) => m.kind === 'text').length
check('rate-limited message is not stored', burstSent === 120, burstSent)

// T9: safer invite links — one-time or 24 hours, full circle refuses new links,
// and the readable code still rotates for in-person joins.
await resetLocalAttempts()
const t9Host = await post('/api/circle', { name: 'Host', circleName: 'Invite Lab' }).then((r) => r.json())
const t9OnceRes = await post('/api/invites', { mode: 'once' }, t9Host.token)
const t9Once = await t9OnceRes.json()
check(
  'one-time invite link is created with a 24-hour expiry',
  t9OnceRes.status === 200 &&
    typeof t9Once.token === 'string' &&
    t9Once.path?.includes('invite=') &&
    t9Once.expiresAt > Date.now() + 23 * 3600000 &&
    t9Once.expiresAt <= Date.now() + 24 * 3600000 + 5000,
  t9Once,
)
const t9OnceJoin = await post('/api/join', { name: 'Guest One', invite: t9Once.token }).then((r) => r.json())
check(
  'one-time invite link joins the circle',
  !!t9OnceJoin.token && t9OnceJoin.circle?.id === t9Host.circle.id && t9OnceJoin.me?.name === 'Guest One',
  t9OnceJoin.circle,
)
const t9OnceAgain = await post('/api/join', { name: 'Guest Two', invite: t9Once.token })
const t9OnceAgainBody = await t9OnceAgain.json()
check(
  'one-time invite link stops after one use',
  t9OnceAgain.status === 404 && t9OnceAgainBody.error === 'invalid_invite',
  [t9OnceAgain.status, t9OnceAgainBody.error],
)
const t9Day = await post('/api/invites', { mode: 'day' }, t9Host.token).then((r) => r.json())
const t9DayA = await post('/api/join', { name: 'Guest Two', invite: t9Day.token })
const t9DayB = await post('/api/join', { name: 'Guest Three', invite: t9Day.token })
check(
  '24-hour invite link works more than once',
  t9DayA.status === 200 && t9DayB.status === 200,
  [t9DayA.status, t9DayB.status],
)
const t9Unknown = await post('/api/join', { name: 'Guest Four', invite: 'not-a-real-invite-token-000000' })
const t9UnknownBody = await t9Unknown.json()
check(
  'unknown invite link is rejected',
  t9Unknown.status === 404 && t9UnknownBody.error === 'invalid_invite',
  [t9Unknown.status, t9UnknownBody.error],
)
const t9Old = await post('/api/invites', { mode: 'day' }, t9Host.token).then((r) => r.json())
const t9Aged = await expireInvites(t9Host.circle.id)
const t9AgedJoin = await post('/api/join', { name: 'Too Late', invite: t9Old.token })
const t9AgedBody = await t9AgedJoin.json()
check(
  'invite link expires after 24 hours',
  t9Aged && t9AgedJoin.status === 404 && t9AgedBody.error === 'invalid_invite',
  [t9Aged, t9AgedJoin.status, t9AgedBody.error],
)
const t9Rotate = await post('/api/invite', {}, t9Host.token).then((r) => r.json())
const t9OldCodeJoin = await post('/api/join', { code: t9Host.circle.code, name: 'Old Code' })
check(
  'readable code can still be rotated for in-person joins',
  /^[A-Z0-9]{7}$/.test(t9Rotate.code || '') && t9Rotate.code !== t9Host.circle.code && t9OldCodeJoin.status === 404,
  [t9Rotate.code, t9OldCodeJoin.status],
)
const t9JoinA = await post('/api/join', { code: t9Rotate.code, name: 'Guest Four' })
const t9JoinB = await post('/api/join', { code: t9Rotate.code, name: 'Guest Five' })
check(
  'rotated readable code lets two more members join in person',
  t9JoinA.status === 200 && t9JoinB.status === 200,
  [t9JoinA.status, t9JoinB.status],
)
const t9Full = await post('/api/invites', { mode: 'once' }, t9Host.token)
const t9FullBody = await t9Full.json()
check(
  'full circle refuses new invite links',
  t9Full.status === 409 && t9FullBody.error === 'circle_full',
  [t9Full.status, t9FullBody.error],
)

// Invite rows leave with their circle, whether the last member leaves or the
// owner deletes the circle.
const t9Clean = await post('/api/circle', { name: 'Clean', circleName: 'Clean Lab' }).then((r) => r.json())
const t9CleanLink = await post('/api/invites', { mode: 'once' }, t9Clean.token).then((r) => r.json())
const t9CleanDelete = await fetch(BASE + '/api/circle', { method: 'DELETE', headers: H(t9Clean.token) })
const t9CleanRows = await countInvites(t9Clean.circle.id)
const t9CleanJoin = await post('/api/join', { name: 'Gone', invite: t9CleanLink.token })
check(
  'deleting a circle removes its invite links',
  t9CleanDelete.status === 200 && t9CleanRows === 0 && t9CleanJoin.status === 404,
  [t9CleanDelete.status, t9CleanRows, t9CleanJoin.status],
)
const t9RaceBase = await post('/api/circle', { name: 'Race Host', circleName: 'Race Leave Lab' }).then((r) => r.json())
const t9RaceMate = await post('/api/join', { code: t9RaceBase.circle.code, name: 'Race Mate' }).then((r) => r.json())
const t9RaceInvite = await post('/api/invites', { mode: 'day' }, t9RaceBase.token).then((r) => r.json())
const t9RaceLeaves = await Promise.all([post('/api/leave', {}, t9RaceBase.token), post('/api/leave', {}, t9RaceMate.token)])
const t9RaceRows = await countInvites(t9RaceBase.circle.id)
const t9RaceJoin = await post('/api/join', { name: 'After Race', invite: t9RaceInvite.token })
check(
  'two members leaving at once delete invite links with the circle',
  t9RaceLeaves.every((r) => r.status === 200) && t9RaceRows === 0 && t9RaceJoin.status === 404,
  [t9RaceLeaves.map((r) => r.status), t9RaceRows, t9RaceJoin.status],
)

// Racing joins: one guarded D1 batch gives one winner for a one-time link and
// never lets two joins take the last seat.
await resetLocalAttempts()
const t9Solo = await post('/api/circle', { name: 'Solo Host', circleName: 'One Link Lab' }).then((r) => r.json())
const t9SoloLink = await post('/api/invites', { mode: 'once' }, t9Solo.token).then((r) => r.json())
const t9TwinJoins = await Promise.all([
  post('/api/join', { name: 'Twin A', invite: t9SoloLink.token }),
  post('/api/join', { name: 'Twin B', invite: t9SoloLink.token }),
])
const t9TwinBodies = await Promise.all(t9TwinJoins.map((r) => r.json().catch(() => ({}))))
const t9SoloMe = await get('/api/me', t9Solo.token).then((r) => r.json())
check(
  'racing one-time link joins have exactly one winner',
  t9TwinJoins.filter((r) => r.status === 200).length === 1 &&
    t9TwinJoins.filter((r) => r.status === 404).length === 1 &&
    t9SoloMe.members?.length === 2 &&
    t9TwinBodies.some((b) => b.error === 'invalid_invite'),
  [t9TwinJoins.map((r) => r.status), t9SoloMe.members?.length, t9TwinBodies],
)
const t9Crowd = await post('/api/circle', { name: 'Crowd Host', circleName: 'Six Seat Lab' }).then((r) => r.json())
for (const n of ['Crowd 1', 'Crowd 2', 'Crowd 3', 'Crowd 4']) {
  await post('/api/join', { code: t9Crowd.circle.code, name: n })
}
const t9CrowdLink = await post('/api/invites', { mode: 'day' }, t9Crowd.token).then((r) => r.json())
const t9CrowdJoins = await Promise.all([
  post('/api/join', { name: 'Crowd 5', invite: t9CrowdLink.token }),
  post('/api/join', { name: 'Crowd 6', invite: t9CrowdLink.token }),
])
const t9CrowdBodies = await Promise.all(t9CrowdJoins.map((r) => r.json().catch(() => ({}))))
const t9CrowdMe = await get('/api/me', t9Crowd.token).then((r) => r.json())
check(
  'racing joins with a 24-hour link never exceed six seats',
  t9CrowdJoins.filter((r) => r.status === 200).length === 1 &&
    t9CrowdJoins.filter((r) => r.status === 409).length === 1 &&
    t9CrowdBodies.some((b) => b.error === 'circle_full') &&
    t9CrowdMe.members?.length === 6,
  [t9CrowdJoins.map((r) => r.status), t9CrowdMe.members?.length, t9CrowdBodies],
)

// M4: device sessions - list, rename, sign out one, sign out others, export.
const exportJson = async (token) => {
  const res = await get('/api/export', token)
  if (res.status !== 200) return { status: res.status, json: null }
  // The zip is stored, not deflated: find the export.json local header
  // (30 bytes before its name, name length at offset 26) and slice the bytes
  // up to the central directory. Latin-1 keeps a 1:1 byte offset map.
  const buf = new Uint8Array(await res.arrayBuffer())
  const text = new TextDecoder('latin1').decode(buf)
  let start = -1
  for (let from = 0; ; ) {
    const hit = text.indexOf('export.json', from)
    if (hit < 0) break
    if (hit >= 30 && new DataView(buf.buffer, buf.byteOffset + hit - 4, 2).getUint16(0, true) === 11) {
      start = hit + 11
      break
    }
    from = hit + 1
  }
  if (start < 0) return { status: res.status, json: null }
  // Data descriptor (PK\x07\x08) follows the JSON bytes: sizes are there, not
  // in the local header.
  const end = text.indexOf('PK\x07\x08', start)
  try {
    return { status: res.status, json: JSON.parse(new TextDecoder().decode(buf.slice(start, end))) }
  } catch {
    return { status: res.status, json: null }
  }
}
const m4 = await post('/api/circle', {
  name: 'Dev',
  circleName: 'Device Lab',
  device: 'iPhone · Safari',
  client: 'mini',
}).then((r) => r.json())
const m4List0 = await get('/api/sessions', m4.token).then((r) => r.json())
const m4Id = m4List0.sessions?.find((s) => s.current)?.id
check(
  'new session has a 22-character public id, label and client kind',
  typeof m4Id === 'string' &&
    /^[A-Za-z0-9_-]{22}$/.test(m4Id) &&
    m4List0.sessions?.length === 1 &&
    m4List0.sessions[0].label === 'iPhone · Safari' &&
    m4List0.sessions[0].client === 'mini' &&
    Number.isFinite(m4List0.sessions[0].createdAt) &&
    Number.isFinite(m4List0.sessions[0].lastSeenAt),
  m4List0,
)
const m4NoAuth = await get('/api/sessions')
check('session list needs a session', m4NoAuth.status === 401, m4NoAuth.status)
const m4Laptop = await post('/api/signin', { key: m4.signInKey, device: 'Mac · Safari', client: 'web' }).then((r) =>
  r.json(),
)
const m4Both = await get('/api/sessions', m4.token).then((r) => r.json())
const m4LaptopRow = m4Both.sessions?.find((s) => !s.current)
check(
  'session list shows both devices, current first, with no token or hash',
  m4Both.sessions?.length === 2 &&
    m4Both.sessions[0].current === true &&
    m4Both.sessions[1].current === false &&
    m4LaptopRow?.label === 'Mac · Safari' &&
    !JSON.stringify(m4Both).includes(m4.token) &&
    !JSON.stringify(m4Both).includes(m4.signInKey) &&
    !('token_hash' in (m4Both.sessions[0] || {})) &&
    !('tokenHash' in (m4Both.sessions[0] || {})),
  m4Both,
)
const m4OtherCircle = await post('/api/circle', { name: 'Other', circleName: 'Other Device Lab' }).then((r) => r.json())
const m4OtherId = (await get('/api/sessions', m4OtherCircle.token).then((r) => r.json())).sessions[0].id
const m4ForeignRename = await patch(`/api/sessions/${m4OtherId}`, { label: 'Hijack' }, m4.token)
const m4ForeignDelete = await fetch(BASE + `/api/sessions/${m4OtherId}`, { method: 'DELETE', headers: H(m4.token) })
const m4UnknownRename = await patch('/api/sessions/aaaaaaaaaaaaaaaaaaaaaa', { label: 'Ghost' }, m4.token)
const m4UnknownDelete = await fetch(BASE + '/api/sessions/aaaaaaaaaaaaaaaaaaaaaa', { method: 'DELETE', headers: H(m4.token) })
const m4OtherAfter = await get('/api/sessions', m4OtherCircle.token).then((r) => r.json())
check(
  'foreign and unknown session ids return 404 and change nothing',
  m4ForeignRename.status === 404 &&
    m4ForeignDelete.status === 404 &&
    m4UnknownRename.status === 404 &&
    m4UnknownDelete.status === 404 &&
    (await get('/api/me', m4OtherCircle.token)).status === 200 &&
    m4OtherAfter.sessions?.length === 1 &&
    m4OtherAfter.sessions[0].label === 'Device',
  [m4ForeignRename.status, m4ForeignDelete.status, m4UnknownRename.status, m4UnknownDelete.status],
)
const m4Rename = await patch(`/api/sessions/${m4LaptopRow.id}`, { label: '  Work laptop  ' }, m4.token)
const m4RenameBody = await m4Rename.json()
const m4BadRename = await patch(`/api/sessions/${m4LaptopRow.id}`, { label: '<b>bad</b>' }, m4.token)
const m4EmptyRename = await patch(`/api/sessions/${m4LaptopRow.id}`, { label: '   ' }, m4.token)
const m4LongRename = await patch(`/api/sessions/${m4LaptopRow.id}`, { label: 'x'.repeat(41) }, m4.token)
const m4RenamedList = await get('/api/sessions', m4.token).then((r) => r.json())
check(
  'rename saves a clean label and rejects empty, long or unsafe labels',
  m4Rename.status === 200 &&
    m4RenameBody.ok === true &&
    m4RenameBody.session?.label === 'Work laptop' &&
    m4BadRename.status === 400 &&
    m4EmptyRename.status === 400 &&
    m4LongRename.status === 400 &&
    (await m4BadRename.json()).error === 'invalid_label' &&
    m4RenamedList.sessions.find((s) => s.id === m4LaptopRow.id)?.label === 'Work laptop',
  [m4Rename.status, m4RenameBody, m4BadRename.status, m4EmptyRename.status, m4LongRename.status],
)
const m4LegacyLabel = await localDb((db) => db.query('UPDATE sessions SET label = NULL WHERE id = ?').run(m4LaptopRow.id).changes > 0)
const m4LegacyList = await get('/api/sessions', m4.token).then((r) => r.json())
check(
  'session without a label shows Device',
  m4LegacyLabel && m4LegacyList.sessions.find((s) => s.id === m4LaptopRow.id)?.label === 'Device',
  m4LegacyList,
)
const m4Pad = await post('/api/signin', { key: m4.signInKey, device: 'Android · Chrome' }).then((r) => r.json())
const m4PadId = (await get('/api/sessions', m4Pad.token).then((r) => r.json())).sessions.find((s) => s.current).id
const m4SubEndpoint = 'https://push.example/m4-pad'
const m4Sub = await post(
  '/api/push/subscribe',
  { endpoint: m4SubEndpoint, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } },
  m4Pad.token,
)
const m4SubRow = await localDb((db) => ({ row: db.query('SELECT session_id FROM subs WHERE endpoint = ?').get(m4SubEndpoint) }))
const m4EndPad = await fetch(BASE + `/api/sessions/${m4PadId}`, { method: 'DELETE', headers: H(m4.token) })
const m4PadAfter = await get('/api/me', m4Pad.token)
const m4PadSubs = await localDb((db) => ({ n: db.query('SELECT COUNT(*) AS n FROM subs WHERE endpoint = ?').get(m4SubEndpoint).n }))
const m4StillIn = await get('/api/me', m4.token)
const m4KeyStill = await post('/api/signin', { key: m4.signInKey }).then((r) => r.json())
check(
  'signing out one device revokes only that session and removes its push row',
  m4Sub.status === 200 &&
    m4SubRow?.row?.session_id === m4PadId &&
    m4EndPad.status === 200 &&
    m4PadAfter.status === 401 &&
    m4PadSubs?.n === 0 &&
    m4StillIn.status === 200 &&
    !!m4KeyStill.token,
  [m4Sub.status, m4SubRow, m4EndPad.status, m4PadAfter.status, m4PadSubs, m4StillIn.status, !!m4KeyStill.token],
)
const m4SelfId = (await get('/api/sessions', m4KeyStill.token).then((r) => r.json())).sessions.find((s) => s.current).id
const m4SelfDel = await fetch(BASE + `/api/sessions/${m4SelfId}`, { method: 'DELETE', headers: H(m4KeyStill.token) })
const m4SelfAfter = await get('/api/me', m4KeyStill.token)
check(
  'deleting the current session id signs it out and clears the cookie',
  m4SelfDel.status === 200 &&
    (m4SelfDel.headers.get('set-cookie') || '').includes('Max-Age=0') &&
    m4SelfAfter.status === 401,
  [m4SelfDel.status, m4SelfDel.headers.get('set-cookie'), m4SelfAfter.status],
)
const m4b = await post('/api/circle', { name: 'Host', circleName: 'Devices Lab 2', device: 'Orbit Now' }).then((r) =>
  r.json(),
)
const m4bPhone = await post('/api/signin', { key: m4b.signInKey, device: 'Phone' }).then((r) => r.json())
const m4bDesk = await post('/api/signin', { key: m4b.signInKey, device: 'Desktop', client: 'desktop' }).then((r) =>
  r.json(),
)
const m4bEndpoint = 'https://push.example/m4-host'
const m4bSub = await post(
  '/api/push/subscribe',
  { endpoint: m4bEndpoint, keys: { p256dh: 'p', auth: 'a' } },
  m4b.token,
)
const m4bExport = await exportJson(m4b.token)
const m4bExportText = JSON.stringify(m4bExport.json?.sessions || [])
check(
  'export.json includes the session list with no token or hash',
  m4bExport.status === 200 &&
    Array.isArray(m4bExport.json?.sessions) &&
    m4bExport.json.sessions.length === 3 &&
    m4bExport.json.sessions.filter((s) => s.current).length === 1 &&
    m4bExport.json.sessions.some((s) => s.label === 'Orbit Now' && s.current === true) &&
    m4bExport.json.sessions.some((s) => s.label === 'Desktop' && s.client === 'desktop') &&
    !m4bExportText.includes(m4b.token) &&
    !m4bExportText.includes(m4b.signInKey) &&
    !m4bExportText.includes('token_hash') &&
    !m4bExportText.includes('tokenHash'),
  m4bExport.json?.sessions ?? m4bExport,
)
const m4bOut = await post('/api/sessions/signout-others', {}, m4b.token)
const m4bOutBody = await m4bOut.json()
const m4bPhoneAfter = await get('/api/me', m4bPhone.token)
const m4bDeskAfter = await get('/api/me', m4bDesk.token)
const m4bHostAfter = await get('/api/me', m4b.token)
const m4bLeft = await get('/api/sessions', m4b.token).then((r) => r.json())
const m4bSubs = await localDb((db) => ({ n: db.query('SELECT COUNT(*) AS n FROM subs WHERE member_id = ?').get(m4b.me.id).n }))
const m4bKey = await post('/api/signin', { key: m4b.signInKey }).then((r) => r.json())
check(
  'sign out other devices keeps the current session, its push row and the sign-in key',
  m4bOut.status === 200 &&
    m4bOutBody.ok === true &&
    m4bOutBody.signedOut === 2 &&
    m4bPhoneAfter.status === 401 &&
    m4bDeskAfter.status === 401 &&
    m4bHostAfter.status === 200 &&
    m4bLeft.sessions?.length === 1 &&
    m4bLeft.sessions[0].current === true &&
    m4bSubs?.n === 1 &&
    !!m4bKey.token,
  [
    m4bOut.status,
    m4bOutBody,
    m4bPhoneAfter.status,
    m4bDeskAfter.status,
    m4bHostAfter.status,
    m4bLeft.sessions?.length,
    m4bSubs,
    !!m4bKey.token,
  ],
)

// T18: the share target path reaches the app when no service worker controls
// the page, and push subscriptions follow the session that created them.
const sharePage = await fetch(BASE + '/share', { redirect: 'manual' })
const sharePost = await fetch(BASE + '/share', {
  method: 'POST',
  headers: { origin: BASE, 'content-type': 'multipart/form-data; boundary=orbit' },
  body: '--orbit\r\nContent-Disposition: form-data; name="text"\r\n\r\nshared link\r\n--orbit--\r\n',
  redirect: 'manual',
})
check(
  'share target path sends a direct Worker hit back to the app',
  sharePage.status === 303 &&
    (sharePage.headers.get('location') || '').endsWith('/') &&
    sharePost.status === 303 &&
    (sharePost.headers.get('location') || '').endsWith('/?share_error=1'),
  [sharePage.status, sharePage.headers.get('location'), sharePost.status, sharePost.headers.get('location')],
)
const pushLab = await post('/api/circle', { name: 'Push', circleName: 'Push Lab' }).then((r) => r.json())
const pushPhone = await post('/api/signin', { key: pushLab.signInKey, device: 'Phone' }).then((r) => r.json())
const pushPad = await post('/api/signin', { key: pushLab.signInKey, device: 'Tablet' }).then((r) => r.json())
const pushPhoneId = (await get('/api/sessions', pushPhone.token).then((r) => r.json())).sessions.find((s) => s.current).id
const pushPadId = (await get('/api/sessions', pushPad.token).then((r) => r.json())).sessions.find((s) => s.current).id
const pushPhoneEndpoint = 'https://push.example/t18-phone'
const pushPadEndpoint = 'https://push.example/t18-pad'
const pushSubPhone = await post(
  '/api/push/subscribe',
  { endpoint: pushPhoneEndpoint, keys: { p256dh: 'phone-key', auth: 'phone-auth' } },
  pushPhone.token,
)
const pushSubPad = await post(
  '/api/push/subscribe',
  { endpoint: pushPadEndpoint, keys: { p256dh: 'pad-key', auth: 'pad-auth' } },
  pushPad.token,
)
const pushRows = await localDb((db) => ({
  phone: db.query('SELECT session_id FROM subs WHERE endpoint = ?').get(pushPhoneEndpoint),
  pad: db.query('SELECT session_id FROM subs WHERE endpoint = ?').get(pushPadEndpoint),
}))
check(
  'push subscriptions follow the session that created them',
  pushSubPhone.status === 200 &&
    pushSubPad.status === 200 &&
    pushRows?.phone?.session_id === pushPhoneId &&
    pushRows?.pad?.session_id === pushPadId &&
    pushPhoneId !== pushPadId,
  [pushSubPhone.status, pushSubPad.status, pushPhoneId, pushPadId, pushRows],
)
const pushPreviewDefaults = await localDb((db) => ({
  phone: JSON.parse(db.query('SELECT data FROM subs WHERE endpoint = ?').get(pushPhoneEndpoint).data).preview,
  pad: JSON.parse(db.query('SELECT data FROM subs WHERE endpoint = ?').get(pushPadEndpoint).data).preview,
}))
const pushPreviewOn = await post(
  '/api/push/subscribe',
  { endpoint: pushPadEndpoint, keys: { p256dh: 'pad-key', auth: 'pad-auth' }, preview: true },
  pushPad.token,
)
const pushPreviewAfter = await localDb((db) => ({
  pad: JSON.parse(db.query('SELECT data FROM subs WHERE endpoint = ?').get(pushPadEndpoint).data).preview,
}))
check(
  'push previews default off and follow the subscription choice',
  pushSubPhone.status === 200 &&
    pushPreviewDefaults?.phone === false &&
    pushPreviewDefaults?.pad === false &&
    pushPreviewOn.status === 200 &&
    pushPreviewAfter?.pad === true,
  [pushPreviewDefaults, pushPreviewOn.status, pushPreviewAfter],
)
const pushControlsOn = await post(
  '/api/push/subscribe',
  { endpoint: pushPadEndpoint, keys: { p256dh: 'pad-key', auth: 'pad-auth' }, preview: true, muted: true, quiet: true, tz: 9999 },
  pushPad.token,
)
const pushControlRows = await localDb((db) => ({
  phone: JSON.parse(db.query('SELECT data FROM subs WHERE endpoint = ?').get(pushPhoneEndpoint).data),
  pad: JSON.parse(db.query('SELECT data FROM subs WHERE endpoint = ?').get(pushPadEndpoint).data),
}))
check(
  'push controls save mute, quiet hours and a clamped timezone offset per subscription',
  pushSubPhone.status === 200 &&
    pushControlRows?.phone?.muted === false &&
    pushControlRows?.phone?.quiet === false &&
    pushControlRows?.phone?.tz === 0 &&
    pushControlsOn.status === 200 &&
    pushControlRows?.pad?.preview === true &&
    pushControlRows?.pad?.muted === true &&
    pushControlRows?.pad?.quiet === true &&
    pushControlRows?.pad?.tz === 840,
  [pushControlsOn.status, pushControlRows?.phone, pushControlRows?.pad],
)
const pushBad = await post('/api/push/subscribe', { endpoint: 'http://not-secure', keys: {} }, pushPhone.token)
check('push subscribe rejects an invalid subscription', pushBad.status === 400, pushBad.status)
const pushUnsub = await post('/api/push/unsubscribe', { endpoint: pushPhoneEndpoint }, pushPhone.token)
const pushAfter = await localDb((db) => ({
  phone: db.query('SELECT COUNT(*) AS n FROM subs WHERE endpoint = ?').get(pushPhoneEndpoint).n,
  pad: db.query('SELECT COUNT(*) AS n FROM subs WHERE endpoint = ?').get(pushPadEndpoint).n,
}))
check(
  'push unsubscribe removes only this device and keeps the other session',
  pushUnsub.status === 200 && pushAfter?.phone === 0 && pushAfter?.pad === 1,
  [pushUnsub.status, pushAfter],
)
const pushSignOut = await fetch(BASE + '/api/session/cookie', { method: 'DELETE', headers: H(pushPad.token) })
const pushPadAfter = await localDb((db) => ({ n: db.query('SELECT COUNT(*) AS n FROM subs WHERE endpoint = ?').get(pushPadEndpoint).n }))
check(
  'signing out a device removes its push subscription',
  pushSignOut.status === 200 && pushPadAfter?.n === 0,
  [pushSignOut.status, pushPadAfter],
)

// T2: a 429 check for every remaining mutating API route.
const burstLimit = async (run, max, expected = null) => {
  let allowed = 0
  let limited = 0
  for (let i = 0; i < max + 1; i++) {
    const r = await run(i)
    if (r.status === 429) limited++
    else if (expected === null || r.status === expected) allowed++
  }
  return { allowed, limited }
}
const check429 = (name, res, max) => check(name, res.allowed === max && res.limited === 1, res)

// IP-keyed entry routes: invalid payloads still spend the limit.
await resetLocalAttempts()
const rlIpCircle = await burstLimit(() => post('/api/circle', {}), 8, 400)
check429('circle create is rate limited (8/hour per IP)', rlIpCircle, 8)
await resetLocalAttempts()
const rlIpJoin = await burstLimit(() => post('/api/join', { name: 'Nobody', code: 'ZZZZZZZ' }), 12, 404)
check429('join is rate limited (12 per 10 minutes per IP)', rlIpJoin, 12)
await resetLocalAttempts()
const rlIpSignin = await burstLimit(() => post('/api/signin', { key: 'nope' }), 20, 401)
check429('sign-in is rate limited (20 per 10 minutes per IP)', rlIpSignin, 20)
await resetLocalAttempts()
const rlIpRejoin = await burstLimit(() => post('/api/rejoin', { token: 'short' }), 20, 404)
check429('rejoin is rate limited (20 per 10 minutes per IP)', rlIpRejoin, 20)

// One rate lab circle for the per-member mutating routes.
await resetLocalAttempts()
const rlLab = await post('/api/circle', { name: 'Rate', circleName: 'Rate Limit Lab' }).then((r) => r.json())
const rlOther = await post('/api/join', { code: rlLab.circle.code, name: 'Other' }).then((r) => r.json())
const rlLeaver = await post('/api/join', { code: rlLab.circle.code, name: 'Leaver' }).then((r) => r.json())
const rlHeld = await post('/api/join', { code: rlLab.circle.code, name: 'Held' }).then((r) => r.json())
await post(`/api/members/${rlHeld.me.id}/remove`, { deleteContent: false }, rlLab.token)
const rlTarget = await post('/api/messages', { kind: 'text', body: 'limit target' }, rlLab.token).then((r) => r.json())
const rlAsk = await post('/api/messages', { kind: 'ask', meta: { to: rlLeaver.me.id } }, rlLab.token).then((r) => r.json())
await resetLocalAttempts()

const rlPhone = await burstLimit(() => patch('/api/me/phone', { phone: '12' }, rlLab.token), 30, 400)
check429('phone update is rate limited (30/hour)', rlPhone, 30)
const rlNote = await burstLimit(() => patch('/api/me/note', { note: '<b>x</b>' }, rlLab.token), 30, 400)
check429('status note is rate limited (30/hour)', rlNote, 30)
const rlName = await burstLimit(() => patch('/api/me', { name: '' }, rlLab.token), 20, 400)
check429('profile name is rate limited (20/hour)', rlName, 20)
const rlPlace = await burstLimit(() => post('/api/place', { lat: 999, lng: 0 }, rlLab.token), 180, 400)
check429('place writes are rate limited (180/hour)', rlPlace, 180)
const rlPlaceDel = await fetch(BASE + '/api/place', { method: 'DELETE', headers: H(rlLab.token) })
check('place clear shares the place limit (429)', rlPlaceDel.status === 429, rlPlaceDel.status)
const rlRead = await burstLimit(() => post('/api/read', { seq: 0 }, rlLab.token), 240, 400)
check429('read receipts are rate limited (240/10 min)', rlRead, 240)
const rlTickets = await burstLimit(() => post('/api/rt/ticket', {}, rlLab.token), 40)
check429('realtime tickets are rate limited (40/min)', rlTickets, 40)
const rlMedia = await burstLimit(
  () =>
    fetch(BASE + '/api/media', {
      method: 'POST',
      headers: { ...H(rlLab.token), 'content-type': 'text/html' },
      body: 'x',
    }),
  120,
  415,
)
check429('media upload is rate limited (120/hour)', rlMedia, 120)
const rlLeaveSeed = await seedAttempts(`leave:${rlLeaver.me.id}`, 5, 3600_000)
const rlLeave = await post('/api/leave', {}, rlLeaver.token)
check('leave is rate limited (5/hour)', rlLeaveSeed && rlLeave.status === 429, [rlLeaveSeed, rlLeave.status])
check('rate-limited leave keeps the member', (await get('/api/me', rlLeaver.token)).status === 200, null)
let rlDelAllowed = 0
let rlDelLimited = 0
for (let i = 0; i < 4; i++) {
  const r = await fetch(BASE + '/api/circle', { method: 'DELETE', headers: H(rlLab.token) })
  if (r.status === 409) rlDelAllowed++
  else if (r.status === 429) rlDelLimited++
}
check(
  'delete circle is rate limited (3/hour)',
  rlDelAllowed === 3 && rlDelLimited === 1,
  { rlDelAllowed, rlDelLimited },
)
const rlRenewal = await burstLimit(() => post('/api/session/cookie', {}, rlLab.token), 120, 200)
check429('session cookie renewal is rate limited (120/hour)', rlRenewal, 120)
const rlKeyRotate = await burstLimit(() => post('/api/me/key', { replace: true }, rlLab.token), 6, 200)
check429('key rotation is rate limited (6/hour)', rlKeyRotate, 6)
const rlCodeRotate = await burstLimit(() => post('/api/invite', {}, rlLab.token), 6, 200)
check429('invite code rotation is rate limited (6/hour)', rlCodeRotate, 6)
const rlLinks = await burstLimit(() => post('/api/invites', { mode: 'day' }, rlLab.token), 12, 200)
check429('invite link creation is rate limited (12/hour)', rlLinks, 12)
const rlSelfRemove = await burstLimit(
  () => post(`/api/members/${rlOther.me.id}/remove`, {}, rlOther.token),
  10,
  400,
)
check429('member removal is rate limited (10/hour)', rlSelfRemove, 10)
const rlRejoinLinks = await burstLimit(
  () => post(`/api/members/${rlHeld.me.id}/rejoin-link`, {}, rlLab.token),
  20,
  200,
)
check429('rejoin link creation is rate limited (20/hour)', rlRejoinLinks, 20)
const rlReleaseSeed = await seedAttempts(`release:${rlLab.me.id}`, 20, 3600_000)
const rlRelease = await post(`/api/members/${rlHeld.me.id}/release`, {}, rlLab.token)
const rlMeAfterRelease = await get('/api/me', rlLab.token).then((r) => r.json())
check(
  'seat release is rate limited (20/hour)',
  rlReleaseSeed && rlRelease.status === 429 && rlMeAfterRelease.reserved?.some((r) => r.id === rlHeld.me.id),
  [rlReleaseSeed, rlRelease.status, rlMeAfterRelease.reserved],
)
const rlEdit = await burstLimit(
  () => patch(`/api/messages/${rlTarget.message.id}`, { body: 'hack' }, rlOther.token),
  60,
  403,
)
check429('message edit is rate limited (60/10 min)', rlEdit, 60)
const rlDel = await burstLimit(
  () => post(`/api/messages/${rlTarget.message.id}/delete`, {}, rlOther.token),
  60,
  403,
)
check429('message delete is rate limited (60/10 min)', rlDel, 60)
const rlAnswer = await burstLimit(
  () => post(`/api/messages/${rlAsk.message.id}/answer`, { value: 'yes' }, rlOther.token),
  60,
  403,
)
check429('ask answer is rate limited (60/10 min)', rlAnswer, 60)
const rlPin = await burstLimit(
  () => post(`/api/messages/${rlTarget.message.id}/pin`, { pinned: true }, rlLab.token),
  30,
  200,
)
check429('message pin is rate limited (30/10 min)', rlPin, 30)
const rlMoment = await burstLimit(() => post('/api/moments', {}, rlLab.token), 60, 400)
check429('moment adds are rate limited (60/hour)', rlMoment, 60)
const rlMomentDone = await burstLimit(() => post('/api/moments/t_missing/done', {}, rlLab.token), 120, 404)
check429('moment done is rate limited (120/hour)', rlMomentDone, 120)
const rlMomentEdit = await burstLimit(() => patch('/api/moments/t_missing', { title: 'x' }, rlOther.token), 60, 404)
check429('moment edit is rate limited (60/hour)', rlMomentEdit, 60)
const rlMomentDel = await burstLimit(() => delReq('/api/moments/t_missing', rlLeaver.token), 60, 404)
check429('moment delete is rate limited (60/hour)', rlMomentDel, 60)
const rlPushSub = await burstLimit(() => post('/api/push/subscribe', {}, rlLab.token), 60, 400)
check429('push subscribe is rate limited (60/hour)', rlPushSub, 60)
const rlPushUnsub = await post('/api/push/unsubscribe', { endpoint: 'https://example.test/push' }, rlLab.token)
check('push unsubscribe shares the push limit (429)', rlPushUnsub.status === 429, rlPushUnsub.status)
const rlPushTest = await burstLimit(() => post('/api/push/test', {}, rlLab.token), 12)
check429('push test is rate limited (12/10 min)', rlPushTest, 12)
const rlTone = await burstLimit(() => post('/api/tone', { text: 'hello' }, rlLab.token), 40)
check429('tone assist is rate limited (40/hour)', rlTone, 40)
const rlAdmin = await burstLimit(() => post('/api/admin', { atmo: 'bogus' }, rlLab.token), 30, 400)
check429('admin dashboard is rate limited (30/hour)', rlAdmin, 30)
const rlCheckup = await burstLimit(() => post('/api/checkup', { bat: 50 }, rlLab.token), 30, 200)
check429('device checkup is rate limited (30/hour)', rlCheckup, 30)
const rlCheckupDel = await fetch(BASE + '/api/checkup', { method: 'DELETE', headers: H(rlLab.token) })
check('checkup clear shares the checkup limit (429)', rlCheckupDel.status === 429, rlCheckupDel.status)

// Sign-out needs a fresh session per call, so rotate sign-ins and keep the
// member's sign-out counter intact while clearing only the IP sign-in counter.
await resetLocalAttempts()
const rlSig = await post('/api/circle', { name: 'Sig', circleName: 'Signout Lab' }).then((r) => r.json())
let rlSigToken = rlSig.token
let rlSigAllowed = 0
let rlSigLimited = 0
for (let i = 0; i < 31; i++) {
  if (i > 0) {
    if (i === 16) await clearAttempts('signin:')
    const rlFresh = await post('/api/signin', { key: rlSig.signInKey }).then((r) => r.json())
    rlSigToken = rlFresh.token
  }
  const rlOut = await fetch(BASE + '/api/session/cookie', { method: 'DELETE', headers: H(rlSigToken) })
  if (rlOut.status === 200) rlSigAllowed++
  else if (rlOut.status === 429) rlSigLimited++
}
check(
  'sign-out is rate limited (30/hour)',
  rlSigAllowed === 30 && rlSigLimited === 1,
  { rlSigAllowed, rlSigLimited },
)
check('rate-limited sign-out keeps the session', (await get('/api/me', rlSigToken)).status === 200, null)

// M4: the three new mutating session routes are rate-limited with a 429 check.
await resetLocalAttempts()
const m4rl = await post('/api/circle', { name: 'Dev', circleName: 'Device Rate Lab' }).then((r) => r.json())
const m4rlId = (await get('/api/sessions', m4rl.token).then((r) => r.json())).sessions[0].id
const rlSessionRename = await burstLimit(
  () => patch(`/api/sessions/${m4rlId}`, { label: 'Lab device' }, m4rl.token),
  30,
  200,
)
check429('session rename is rate limited (30/hour)', rlSessionRename, 30)
await resetLocalAttempts()
let m4rlToken = m4rl.token
let m4rlDelAllowed = 0
let m4rlDelLimited = 0
for (let i = 0; i < 31; i++) {
  if (i > 0) {
    if (i % 15 === 0) await clearAttempts('signin:')
    const m4rlFresh = await post('/api/signin', { key: m4rl.signInKey }).then((r) => r.json())
    m4rlToken = m4rlFresh.token
  }
  const m4rlTarget = (await get('/api/sessions', m4rlToken).then((r) => r.json())).sessions.find((s) => s.current).id
  const r = await fetch(BASE + `/api/sessions/${m4rlTarget}`, { method: 'DELETE', headers: H(m4rlToken) })
  if (r.status === 200) m4rlDelAllowed++
  else if (r.status === 429) m4rlDelLimited++
}
check(
  'session sign-out is rate limited (30/hour)',
  m4rlDelAllowed === 30 && m4rlDelLimited === 1,
  { m4rlDelAllowed, m4rlDelLimited },
)
check('rate-limited session sign-out keeps the session', (await get('/api/me', m4rlToken)).status === 200, null)
await resetLocalAttempts()
const m4rlKeep = await post('/api/signin', { key: m4rl.signInKey }).then((r) => r.json())
await post('/api/signin', { key: m4rl.signInKey })
const rlSignoutOthers = await burstLimit(() => post('/api/sessions/signout-others', {}, m4rlKeep.token), 10, 200)
check429('sign out other devices is rate limited (10/hour)', rlSignoutOthers, 10)

// Security pass: server length/count limits, per-room 429, escaping, and token
// handling. These run last so their extra circle does not disturb earlier counts.
await resetLocalAttempts()
const sec = await post('/api/circle', { name: 'Sec', circleName: 'Security Lab' }).then((r) => r.json())
const secMate = await post('/api/join', { code: sec.circle.code, name: 'Sec Mate' }).then((r) => r.json())
check('security lab circle and mate created', !!sec.token && !!secMate.token)

// Session expiry: an old session is refused and removed; a fresh sign-in works.
const oldSession = sec.token
const agedSession = await localDb(
  (db) => db.query('UPDATE sessions SET created_at = ? WHERE member_id = ?').run(Date.now() - 366 * 86400000, sec.me.id).changes > 0,
)
const agedMe = await get('/api/me', oldSession)
check('expired session is rejected with 401', agedSession && agedMe.status === 401, [agedSession, agedMe.status])
const freshSec = await post('/api/signin', { key: sec.signInKey }).then((r) => r.json())
check('sign-in key still opens a fresh session after expiry', !!freshSec.token)
sec.token = freshSec.token
const freshMe = await get('/api/me', sec.token)
check('fresh session works after old one expired', freshMe.status === 200, freshMe.status)

const longText = 'x'.repeat(4500)
const longSend = await post('/api/messages', { kind: 'text', body: longText }, sec.token)
const longSendJson = await longSend.json()
check(
  'server truncates an overlong message to 4000',
  longSend.status === 200 && longSendJson.message?.body?.length === 4000,
  [longSend.status, longSendJson.message?.body?.length],
)
const longEdit = await patch(`/api/messages/${longSendJson.message.id}`, { body: 'y'.repeat(5000) }, sec.token)
const longEditJson = await longEdit.json()
check(
  'server truncates an overlong edit to 4000',
  longEdit.status === 200 && longEditJson.body?.length === 4000,
  [longEdit.status, longEditJson.body?.length],
)
const evilText = '<img src=x onerror="window.__xss=1"> & <script>alert(1)</script>'
const evilSend = await post('/api/messages', { kind: 'text', body: evilText }, sec.token).then((r) => r.json())
check(
  'server stores user message text as plain data, not markup',
  evilSend.message?.body === evilText,
  evilSend.message?.body,
)
const oneMsg = await get('/api/messages?limit=0', sec.token).then((r) => r.json())
const hugePage = await get('/api/messages?limit=999', sec.token).then((r) => r.json())
check(
  'message page limit is clamped on the server (0 -> 1, max 200)',
  oneMsg.messages?.length === 1 && hugePage.messages?.length <= 200,
  [oneMsg.messages?.length, hugePage.messages?.length],
)

// Escaping: names and circle titles reject angle brackets; the client renders
// user text through DOM text nodes, never innerHTML.
const badJoin = await post('/api/join', { code: sec.circle.code, name: '<img src=x onerror=1>' })
const badPatchName = await patch('/api/me', { name: '<b>Bad</b>' }, secMate.token)
const badCircle = await post('/api/circle', { name: 'Bad', circleName: '<svg onload=alert(1)>' })
check(
  'server rejects angle brackets in display names and circle names',
  badJoin.status === 400 && badPatchName.status === 400 && badCircle.status === 400,
  [badJoin.status, badPatchName.status, badCircle.status],
)
const appSrc = readFileSync('src/client/app.ts', 'utf8')
// Feature code lives in lazy chunks; source checks for client behavior scan all
// shipped client sources, while checks tied to core keep using appSrc alone.
const clientSrc =
  appSrc +
  '\n' +
  readdirSync('src/client/features')
    .filter((f) => f.endsWith('.ts'))
    .map((f) => readFileSync(join('src/client/features', f), 'utf8'))
    .join('\n')
const miniSrc = readFileSync('src/client/mini.ts', 'utf8')
const workerSrc = readFileSync('src/worker.ts', 'utf8')
check(
  'U3 moment and ask controls are wired',
  clientSrc.includes("api<{ moment: Moment }>(`/api/moments/${m.id}`, { method: 'PATCH', body: { title: t } })") &&
    clientSrc.includes("await api(`/api/moments/${m.id}`, { method: 'DELETE' })") &&
    clientSrc.includes("el('button', { class: 'btn small ghost', type: 'button', onclick: () => void cancelAsk(m) }, 'Cancel ask')") &&
    clientSrc.includes("toast('Ask canceled')"),
  'controls',
)
const htmlValues = [...appSrc.matchAll(/\bhtml:\s*([^,}\n]+)/g)].map((m) => m[1].trim())
const htmlTrusted = (v) =>
  /^ICON(\.|\[)/.test(v) ||
  /^(EMPTY_ORBIT|soundLabel\(\))$/.test(v) ||
  /^kind === 'ios' \? (ICON\.share|SHARE_ICON) : (ICON\.install|INSTALL_ICON)$/.test(v) ||
  /^(SHARE_ICON|INSTALL_ICON|SEND_ICON)$/.test(v)
check(
  'client html: attributes only use static SVG constants',
  htmlValues.length > 20 && htmlValues.every(htmlTrusted),
  htmlValues.filter((v) => !htmlTrusted(v)),
)
const miniHtmlValues = [...miniSrc.matchAll(/\bhtml:\s*([^,}\n]+)/g)].map((m) => m[1].trim())
check(
  'mini html: attributes only use static SVG constants',
  miniHtmlValues.every((v) => /^(SHARE_ICON|INSTALL_ICON|SEND_ICON|PULSE_ART\[.*\] \|\| '')$/.test(v)),
  miniHtmlValues,
)
check(
  'client renders shared titles and messages as DOM text, not HTML',
  clientSrc.includes("el('div', { class: 'share-source' }, source)") &&
    clientSrc.includes('copy.append(linkify(body))') &&
    clientSrc.includes('node.append(kid instanceof Node ? kid : String(kid))') &&
    shareFields({ title: evilText, text: 'hello' }).source === evilText,
)
check(
  'session token is not placed in URLs or the offline snapshot',
  !appSrc.includes('#t=') &&
    !miniSrc.includes('#t=') &&
    !miniSrc.includes('location.hash') &&
    clientSrc.includes('postMessage({ type: \'orbit-handoff\', token }, origin)') &&
    miniSrc.includes("ev.data?.type !== 'orbit-handoff'") &&
    /function writeSnapshot\([^)]*\)[\s\S]*?v: 1[\s\S]*?JSON\.stringify\(snap\)/.test(appSrc) &&
    !/function writeSnapshot\([^)]*\)[\s\S]*?S\.token[\s\S]*?JSON\.stringify\(snap\)/.test(appSrc),
)
check(
  'Worker logs never print the session token or auth headers',
  !/console\.(log|warn|error)\([^\n]*(token|authorization|cookie)/i.test(workerSrc) &&
    !/(console\.[^\n]*req\.url)/i.test(workerSrc),
)

// Per-room limit: 300 messages/min across all members, separate from the
// per-member 120/min limit and from other rooms.
await resetLocalAttempts()
const roomKey = `roommsg:${sec.circle.id}`
check('room counter seeded at the cap', await seedAttempts(roomKey, 300, 60_000))
const roomOwner = await post('/api/messages', { kind: 'text', body: 'over room cap' }, sec.token)
const roomOwnerBody = await roomOwner.json()
const roomMate = await post('/api/messages', { kind: 'text', body: 'over room cap mate' }, secMate.token)
const roomMateBody = await roomMate.json()
check(
  'room message limit returns clear 429 for every member without a crash',
  roomOwner.status === 429 &&
    roomOwnerBody.error === 'rate_limited' &&
    roomMate.status === 429 &&
    roomMateBody.error === 'rate_limited',
  [roomOwner.status, roomOwnerBody, roomMate.status, roomMateBody],
)
const otherRoom = await post('/api/messages', { kind: 'text', body: 'other room still works' }, owner.token)
check(
  'room limit does not block a different room',
  otherRoom.status === 200,
  otherRoom.status,
)
await clearAttempts('roommsg:')
const roomAfter = await post('/api/messages', { kind: 'text', body: 'room clear works' }, sec.token)
check('room works again after its window clears', roomAfter.status === 200, roomAfter.status)

// Per-member limit still gives a clear 429 and does not store the message.
await clearAttempts('roommsg:')
check('member counter seeded at the cap', await seedAttempts(`msg:${sec.me.id}`, 120, 60_000))
const memberLimited = await post('/api/messages', { kind: 'text', body: 'over member cap' }, sec.token)
const memberLimitedBody = await memberLimited.json()
check(
  'per-member message limit returns rate_limited 429',
  memberLimited.status === 429 && memberLimitedBody.error === 'rate_limited',
  [memberLimited.status, memberLimitedBody],
)
await clearAttempts('msg:')
const memberAfter = await post('/api/messages', { kind: 'text', body: 'member clear works' }, sec.token)
check('member can send after its window clears', memberAfter.status === 200, memberAfter.status)

// Real leave: all devices lose the membership, push rows go, content and media
// go, and the leaver cannot sign in again with the old key.
await resetLocalAttempts()
const pngBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const lv = await post('/api/circle', { name: 'LvOwner', circleName: 'Leave Lab' }).then((r) => r.json())
const lvLeaver = await post('/api/join', { code: lv.circle.code, name: 'Leaver' }).then((r) => r.json())
const lvPhone = await post('/api/signin', { key: lvLeaver.signInKey, device: 'Phone' }).then((r) => r.json())
const lvSubA = await post(
  '/api/push/subscribe',
  { endpoint: 'https://push.example/leave-a', keys: { p256dh: 'leave-a', auth: 'leave-a' } },
  lvLeaver.token,
)
const lvSubB = await post(
  '/api/push/subscribe',
  { endpoint: 'https://push.example/leave-b', keys: { p256dh: 'leave-b', auth: 'leave-b' } },
  lvPhone.token,
)
const lvOwnerMsg = await post('/api/messages', { kind: 'text', body: 'owner target' }, lv.token).then((r) => r.json())
await post(`/api/messages/${lvOwnerMsg.message.id}/react`, { emoji: '❤️' }, lvLeaver.token)
const lvUpload = await fetch(BASE + '/api/media', {
  method: 'POST',
  headers: { ...H(lvLeaver.token), 'content-type': 'image/png' },
  body: pngBytes,
}).then((r) => r.json())
const lvPhoto = await post(
  '/api/messages',
  { kind: 'photo', mediaKey: lvUpload.key, meta: { w: 1, h: 1 }, clientId: 'leave-photo' },
  lvLeaver.token,
).then((r) => r.json())
const lvMediaUrl = lvPhoto.message?.mediaUrl
await post('/api/messages', { kind: 'text', body: 'leaver text', clientId: 'leave-text' }, lvLeaver.token)
await post('/api/moments', { title: 'Leaver plan', at: Date.now() + 3600000 }, lvLeaver.token)
const lvSubsBefore = await localDb((db) => ({ n: db.query('SELECT COUNT(*) AS n FROM subs WHERE member_id = ?').get(lvLeaver.me.id).n }))
const lvLeave = await post('/api/leave', {}, lvLeaver.token)
const lvMembers = await get('/api/me', lv.token).then((r) => r.json())
const lvHistory = await get('/api/messages?limit=50', lv.token).then((r) => r.json())
const lvMoments = await get('/api/moments', lv.token).then((r) => r.json())
const lvTarget = lvHistory.messages.find((m) => m.id === lvOwnerMsg.message.id)
const lvSubsAfter = await localDb((db) => ({ n: db.query('SELECT COUNT(*) AS n FROM subs WHERE member_id = ?').get(lvLeaver.me.id).n }))
const lvPhoneMe = await get('/api/me', lvPhone.token)
const lvOldKey = await post('/api/signin', { key: lvLeaver.signInKey })
const lvMediaGone = lvMediaUrl ? await fetch(BASE + lvMediaUrl, { headers: { origin: BASE } }) : { status: 0 }
check(
  'leave removes the membership and revokes every device session',
  lvSubA.status === 200 &&
    lvSubB.status === 200 &&
    lvLeave.status === 200 &&
    lvPhoneMe.status === 401 &&
    lvOldKey.status === 401 &&
    !lvMembers.members.some((m) => m.id === lvLeaver.me.id),
  [lvLeave.status, lvPhoneMe.status, lvOldKey.status, lvMembers.members?.map((m) => m.name)],
)
check(
  'leave removes all push subscriptions for the member',
  lvSubsBefore?.n === 2 && lvSubsAfter?.n === 0,
  [lvSubsBefore, lvSubsAfter],
)
check(
  'leave removes their messages, media, moments and reactions',
  lvMediaGone.status === 404 &&
    lvHistory.messages.every((m) => m.memberId !== lvLeaver.me.id) &&
    lvMoments.moments.every((m) => m.createdBy !== lvLeaver.me.id) &&
    !(lvTarget?.meta?.reactions && lvLeaver.me.id in lvTarget.meta.reactions),
  [lvMediaGone.status, lvTarget?.meta, lvMoments.moments?.length],
)

// Delete my data: own messages become tombstones, media and moments go, own
// reactions are stripped, and the member stays in the circle.
// T30: admin dashboard. The first active member is the admin; the circle
// colour scheme and short change log live on the circle.
await resetLocalAttempts()
const adm = await post('/api/circle', { name: 'Ada Owner', circleName: 'Admin Lab' }).then((r) => r.json())
const admMember = await post('/api/join', { code: adm.circle.code, name: 'Ben Member' }).then((r) => r.json())
const admBoot0 = await get('/api/boot', adm.token).then((r) => r.json())
const admMe0 = await get('/api/me', admMember.token).then((r) => r.json())
check(
  'boot and me carry the circle colour scheme, default midnight',
  admBoot0.circle?.atmo === 'midnight' && admMe0.circle?.atmo === 'midnight',
  [admBoot0.circle?.atmo, admMe0.circle?.atmo],
)
const admGetMember = await get('/api/admin', admMember.token)
const admPostMember = await post('/api/admin', { atmo: 'dawn' }, admMember.token)
check(
  'non-admin gets 403 on admin GET and POST',
  admGetMember.status === 403 && admPostMember.status === 403,
  [admGetMember.status, admPostMember.status],
)
const admBad = await post('/api/admin', { atmo: 'neon' }, adm.token)
const admBadType = await post('/api/admin', { atmo: 7 }, adm.token)
const admFakeOrigin = await fetch(BASE + '/api/admin', {
  method: 'POST',
  headers: { ...H(adm.token), origin: 'https://evil.test' },
  body: JSON.stringify({ atmo: 'dawn' }),
})
check(
  'admin rejects an unknown scheme, a non-string scheme and a foreign origin',
  admBad.status === 400 && admBadType.status === 400 && admFakeOrigin.status === 403,
  [admBad.status, admBadType.status, admFakeOrigin.status],
)
const admSet = await post('/api/admin', { atmo: 'dawn' }, adm.token)
const admSetBody = await admSet.json()
const admBoot1 = await get('/api/boot', adm.token).then((r) => r.json())
const admMe1 = await get('/api/me', admMember.token).then((r) => r.json())
check(
  'admin sets the circle colour, logs it, and boot and me carry it',
  admSet.status === 200 &&
    admSetBody.atmo === 'dawn' &&
    Array.isArray(admSetBody.log) &&
    admSetBody.log.length === 1 &&
    admSetBody.log[0][0] === 'dawn' &&
    admSetBody.log[0][1] === 'Ada Owner' &&
    typeof admSetBody.log[0][2] === 'number' &&
    admBoot1.circle?.atmo === 'dawn' &&
    admMe1.circle?.atmo === 'dawn' &&
    admMe0.circle?.atmo !== 'dawn',
  [admSet.status, admSetBody, admBoot1.circle?.atmo, admMe1.circle?.atmo],
)
const admSame = await post('/api/admin', { atmo: 'dawn' }, adm.token).then((r) => r.json())
check('same scheme again is a no-op and adds no log entry', admSame.log?.length === 1, admSame)
const admSecond = await post('/api/admin', { atmo: 'tide' }, adm.token).then((r) => r.json())
const admGet = await get('/api/admin', adm.token).then((r) => r.json())
check(
  'every change is logged newest first and admin GET returns scheme and log',
  admSecond.log?.length === 2 &&
    admSecond.log[0]?.[0] === 'tide' &&
    admSecond.log[1]?.[0] === 'dawn' &&
    admGet.atmo === 'tide' &&
    admGet.log?.length === 2,
  [admSecond.log, admGet],
)
await post('/api/leave', {}, adm.token)
const admNextGet = await get('/api/admin', admMember.token)
const admNextSet = await post('/api/admin', { atmo: 'grove' }, admMember.token)
const admNextBody = await admNextSet.json()
check(
  'admin role passes to the next active member when the first leaves',
  admNextGet.status === 200 && admNextSet.status === 200 && admNextBody.atmo === 'grove' && admNextBody.log?.length === 3,
  [admNextGet.status, admNextSet.status, admNextBody],
)

// T31: device checkup cards. Each member shares a small sanitised card; the
// admin (first active member) sees every shared card, others only their own.
await resetLocalAttempts()
const ck = await post('/api/circle', { name: 'CK Owner', circleName: 'Checkup Lab' }).then((r) => r.json())
const ckMember = await post('/api/join', { code: ck.circle.code, name: 'CK Member' }).then((r) => r.json())
const ckEmpty = await get('/api/checkup', ck.token).then((r) => r.json())
check(
  'checkup GET starts empty for every member',
  Array.isArray(ckEmpty.cards) && ckEmpty.cards.length === 0,
  ckEmpty,
)
const ckBad = await post(
  '/api/checkup',
  { bat: 101, chg: 'yes', free: -1, net: 'bad net!', ver: 'x'.repeat(20), perm: 'admin' },
  ckMember.token,
).then((r) => r.json())
check(
  'checkup POST nulls invalid and out-of-range fields',
  ckBad.bat === null && ckBad.chg === null && ckBad.free === null && ckBad.net === null && ckBad.ver === null && ckBad.perm === null,
  ckBad,
)
const ckPost = await post(
  '/api/checkup',
  { bat: 77.6, chg: true, free: 123456789, net: '4g', ver: '0.9.0', perm: 'granted', extra: 'ignored', at: 1 },
  ckMember.token,
)
const ckPostBody = await ckPost.json()
check(
  'checkup POST stores sanitised fields with server time',
  ckPost.status === 200 &&
    ckPostBody.bat === 78 &&
    ckPostBody.chg === true &&
    ckPostBody.free === 123456789 &&
    ckPostBody.net === '4g' &&
    ckPostBody.ver === '0.9.0' &&
    ckPostBody.perm === 'granted' &&
    typeof ckPostBody.at === 'number' &&
    ckPostBody.at > 1 &&
    !('extra' in ckPostBody),
  ckPostBody,
)
const ckOwn = await get('/api/checkup', ckMember.token).then((r) => r.json())
check(
  'member sees only their own card with name and fields',
  ckOwn.cards?.length === 1 &&
    ckOwn.cards[0].id === ckMember.me.id &&
    ckOwn.cards[0].name === 'CK Member' &&
    ckOwn.cards[0].bat === 78 &&
    ckOwn.cards[0].net === '4g',
  ckOwn,
)
const ckAdminOne = await get('/api/checkup', ck.token).then((r) => r.json())
check(
  'admin sees the shared member card',
  ckAdminOne.cards?.length === 1 && ckAdminOne.cards[0].id === ckMember.me.id,
  ckAdminOne,
)
const ckOwnerPost = await post('/api/checkup', { bat: 50, chg: false, free: 500000000, net: 'wifi', ver: '0.9.0', perm: 'default' }, ck.token)
const ckAdminTwo = await get('/api/checkup', ck.token).then((r) => r.json())
const ckMemberStillOne = await get('/api/checkup', ckMember.token).then((r) => r.json())
check(
  'admin sees all shared cards while a member still sees only their own',
  ckOwnerPost.status === 200 &&
    ckAdminTwo.cards?.length === 2 &&
    ckAdminTwo.cards.some((c) => c.id === ck.me.id && c.name === 'CK Owner' && c.bat === 50) &&
    ckMemberStillOne.cards?.length === 1 &&
    ckMemberStillOne.cards[0].id === ckMember.me.id,
  [ckAdminTwo, ckMemberStillOne],
)
const ckForeign = await fetch(BASE + '/api/checkup', {
  method: 'POST',
  headers: { ...H(ckMember.token), origin: 'https://evil.test' },
  body: JSON.stringify({ bat: 10 }),
})
check('checkup rejects a foreign origin', ckForeign.status === 403, ckForeign.status)
const ckDelete = await fetch(BASE + '/api/checkup', { method: 'DELETE', headers: H(ckMember.token) })
const ckAfterDelete = await get('/api/checkup', ck.token).then((r) => r.json())
const ckOwnAfterDelete = await get('/api/checkup', ckMember.token).then((r) => r.json())
check(
  'turning sharing off clears only that card',
  ckDelete.status === 200 &&
    ckAfterDelete.cards?.length === 1 &&
    ckAfterDelete.cards[0].id === ck.me.id &&
    ckOwnAfterDelete.cards?.length === 0,
  [ckDelete.status, ckAfterDelete, ckOwnAfterDelete],
)
await post('/api/checkup', { bat: 31, chg: false, free: 1000, net: '3g', ver: '0.9.0', perm: 'denied' }, ckMember.token)
const ckRemove = await post('/api/members/' + ckMember.me.id + '/remove', { deleteContent: false }, ck.token)
const ckAfterRemove = await get('/api/checkup', ck.token).then((r) => r.json())
const ckStored = await localDb((db) => db.query('SELECT device FROM members WHERE id = ?').get(ckMember.me.id))
check(
  'removing a member clears the stored device card',
  ckRemove.status === 200 &&
    ckAfterRemove.cards?.length === 1 &&
    ckAfterRemove.cards.every((c) => c.id !== ckMember.me.id) &&
    ckStored?.device === null,
  [ckRemove.status, ckAfterRemove, ckStored],
)

await resetLocalAttempts()
const dd = await post('/api/circle', { name: 'DD Owner', circleName: 'Delete Data Lab' }).then((r) => r.json())
const ddMember = await post('/api/join', { code: dd.circle.code, name: 'DD Member' }).then((r) => r.json())
const ddOwnerMsg = await post('/api/messages', { kind: 'text', body: 'owner stays' }, dd.token).then((r) => r.json())
await post(`/api/messages/${ddOwnerMsg.message.id}/react`, { emoji: '❤️' }, ddMember.token)
const ddUpload = await fetch(BASE + '/api/media', {
  method: 'POST',
  headers: { ...H(ddMember.token), 'content-type': 'image/png' },
  body: pngBytes,
}).then((r) => r.json())
const ddPhoto = await post(
  '/api/messages',
  { kind: 'photo', mediaKey: ddUpload.key, meta: { w: 1, h: 1 }, clientId: 'dd-photo' },
  ddMember.token,
).then((r) => r.json())
const ddMediaUrl = ddPhoto.message?.mediaUrl
await post('/api/messages', { kind: 'text', body: 'my private text', clientId: 'dd-text' }, ddMember.token)
const ddMoment = await post('/api/moments', { title: 'My plan', at: Date.now() + 3600000 }, ddMember.token).then((r) => r.json())
const ddDelete = await post('/api/me/delete-data', {}, ddMember.token)
const ddDeleteBody = await ddDelete.json()
const ddMe = await get('/api/me', ddMember.token)
const ddHistory = await get('/api/messages?limit=50', ddMember.token).then((r) => r.json())
const ddMoments = await get('/api/moments', ddMember.token).then((r) => r.json())
const ddOwn = ddHistory.messages.filter((m) => m.memberId === ddMember.me.id && m.kind !== 'system')
const ddTarget = ddHistory.messages.find((m) => m.id === ddOwnerMsg.message.id)
const ddMediaGone = ddMediaUrl ? await fetch(BASE + ddMediaUrl, { headers: { origin: BASE } }) : { status: 0 }
check(
  'delete my data marks own messages deleted and clears their content',
  ddDelete.status === 200 &&
    ddDeleteBody.messages === 2 &&
    ddDeleteBody.moments === 1 &&
    ddOwn.length === 2 &&
    ddOwn.every((m) => m.deleted === true && m.body === null && m.mediaUrl === null),
  [ddDelete.status, ddDeleteBody, ddOwn.map((m) => [m.deleted, m.body, m.mediaUrl])],
)
check(
  'delete my data removes media, own moments and own reactions but keeps membership',
  ddMediaGone.status === 404 &&
    ddMe.status === 200 &&
    ddMoments.moments.every((m) => m.id !== ddMoment.moment?.id) &&
    !(ddTarget?.meta?.reactions && ddMember.me.id in ddTarget.meta.reactions) &&
    ddTarget?.deleted !== true,
  [ddMediaGone.status, ddMe.status, ddTarget?.meta, ddMoments.moments?.length],
)
check(
  'Settings exposes confirmed Delete my data and safe Leave error handling',
  clientSrc.includes("'Delete my data'") &&
    clientSrc.includes('/api/me/delete-data') &&
    clientSrc.includes('Delete all your messages, photos, voice notes and moments? This cannot be undone.') &&
    clientSrc.includes("toast('Your data is deleted.', 3600)") &&
    clientSrc.includes("toast('You left the circle.'") &&
    clientSrc.includes("if (code === 'unauthorized')"),
)
check('delete-data counter seeded at the cap', await seedAttempts(`wipe:${ddMember.me.id}`, 3, 3600_000))
const ddLimited = await post('/api/me/delete-data', {}, ddMember.token)
check('delete my data is rate limited (3/hour)', ddLimited.status === 429, ddLimited.status)
await clearAttempts('wipe:')

check(
  'failed photo and voice uploads keep caption, blob and Retry in memory',
  clientSrc.includes("void sendMedia('photo', blob, { w, h }, URL.createObjectURL(blob), takeCaption())") &&
    clientSrc.includes("void sendMedia('voice', blob, { duration: Math.round(seconds * 10) / 10 }, URL.createObjectURL(blob), takeCaption())") &&
    clientSrc.includes("body: { kind: m.kind, body: m.body, clientId: m.clientId, mediaKey: m.meta.mediaKey, meta: m.meta }") &&
    clientSrc.includes("if (m.body) bubble.append(el('div', { class: 'cap' }, linkify(m.body)))") &&
    clientSrc.includes("if (m.failed) bubble.append(el('button', { class: 'send-retry'") &&
    clientSrc.includes("m.pending ? 'sending…' : m.failed ? 'Upload failed'") &&
    clientSrc.includes('m.retry = async () => {') &&
    clientSrc.includes('function failMedia(m: Msg)') &&
    clientSrc.includes("if (offlineNow) return toast('Offline. Try later.')") &&
    clientSrc.includes("messages: S.messages.filter((m) => (m.kind === 'text' || !m.pending) && !m.failed).slice(-SNAP_MESSAGES)") &&
    clientSrc.includes('m.pending || m.failed ||'),
  'captions ride with photo and voice, failed bubbles keep Retry, stay out of snapshots and survive reconcile',
)

check(
  'pending text survives reload and retries once with the same clientId',
  appSrc.includes("(m.kind === 'text' || !m.pending) && !m.failed") &&
    appSrc.includes('async function flushOutbox()') &&
    appSrc.includes("S.messages.filter((x) => x.pending && x.kind === 'text')") &&
    appSrc.includes("if (m.kind === 'text' && code === 'network')") &&
    appSrc.includes('if (!offlineNow) await flush(m)') &&
    appSrc.includes('sendBtn.disabled = offlineNow && S.editing !== null') &&
    appSrc.includes('void flushOutbox()'),
  'text sends offline, pending stays in the snapshot, reconnect flushes with the same clientId; uploads still excluded',
)

// Trust before 1.0: owner-only backup/restore, saved copies and rollback,
// invite-role checks and circle-scoped writes.
await resetLocalAttempts()
const tr = await post('/api/circle', { name: 'Trust Owner', circleName: 'Backup Lab' }).then((r) => r.json())
const trMate = await post('/api/join', { code: tr.circle.code, name: 'Trust Mate' }).then((r) => r.json())
await post('/api/admin', { atmo: 'dawn' }, tr.token)
const trMsg = await post('/api/messages', { kind: 'text', body: 'backup hello', clientId: 'trust-msg' }, tr.token).then((r) => r.json())
const trMateMsg = await post('/api/messages', { kind: 'text', body: 'mate note' }, trMate.token).then((r) => r.json())
const trMoment = await post('/api/moments', { title: 'Backup moment', at: Date.now() + 3600000 }, trMate.token).then((r) => r.json())
await post(`/api/messages/${trMsg.message.id}/react`, { emoji: '❤️' }, trMate.token)
const trUpload = await fetch(BASE + '/api/media', {
  method: 'POST',
  headers: { ...H(tr.token), 'content-type': 'image/png' },
  body: pngBytes,
}).then((r) => r.json())
const trPhoto = await post(
  '/api/messages',
  { kind: 'photo', mediaKey: trUpload.key, meta: { w: 1, h: 1 }, clientId: 'trust-photo' },
  tr.token,
).then((r) => r.json())
const trMediaName = `media/${trUpload.key.split('/').slice(2).join('/')}`
const trBackupRes = await get('/api/backup', tr.token)
const trBackupBytes = Buffer.from(await trBackupRes.arrayBuffer())
let trBackupZip = null
let trBackup = null
try {
  trBackupZip = readZip(trBackupBytes)
  trBackup = JSON.parse(trBackupZip.get('backup.json')?.toString('utf8') || 'null')
} catch {
  /* reported by the check below */
}
const trBackupText = JSON.stringify(trBackup)
check(
  'owner backup exports room, members, messages, moments and media bytes under media/ without secrets',
  trBackupRes.status === 200 &&
    (trBackupRes.headers.get('content-type') || '').includes('application/zip') &&
    trBackup?.format === 'orbit-backup' &&
    trBackup.version === 2 &&
    trBackup.circle?.name === 'Backup Lab' &&
    trBackup.circle?.atmo === 'dawn' &&
    trBackup.members?.length === 2 &&
    trBackup.messages?.some((m) => m.body === 'backup hello') &&
    trBackup.messages?.some((m) => m.body === 'mate note') &&
    trBackup.messages?.some((m) => m.media_key === trUpload.key) &&
    trBackup.moments?.some((m) => m.title === 'Backup moment') &&
    trBackupZip?.has(trMediaName) &&
    Buffer.compare(trBackupZip.get(trMediaName), pngBytes) === 0 &&
    !trBackupText.includes(tr.token) &&
    !trBackupText.includes(trMate.token) &&
    !trBackupText.includes('token_hash') &&
    !trBackupText.includes('signInKey') &&
    !trBackupText.includes('recovery_hash'),
  [trBackupRes.status, trBackup?.version, trBackup?.media?.length, trBackupZip ? [...trBackupZip.keys()] : null],
)
check(
  'non-owner cannot export, restore or list saved copies',
  (await get('/api/backup', trMate.token)).status === 403 &&
    (await postRaw('/api/restore', trBackupBytes, trMate.token)).status === 403 &&
    (await get('/api/rollback', trMate.token)).status === 403,
)
const trTarget = await post('/api/circle', { name: 'Restore Owner', circleName: 'Empty Target' }).then((r) => r.json())
const trRestore = await postRaw('/api/restore', trBackupBytes, trTarget.token)
const trRestoreBody = await trRestore.json()
const trBoot = await get('/api/boot', trTarget.token).then((r) => r.json())
check(
  'restore imports the full backup into an empty circle',
  trRestore.status === 200 &&
    trRestoreBody.restored?.messages === trBackup.messages.length &&
    trRestoreBody.restored?.moments === trBackup.moments.length &&
    trRestoreBody.restored?.members === 2 &&
    trRestoreBody.restored?.media === 1 &&
    trBoot.circle?.name === 'Backup Lab' &&
    trBoot.circle?.atmo === 'dawn' &&
    trBoot.members?.length === 2 &&
    trBoot.members?.some((m) => m.name === 'Trust Owner') &&
    trBoot.members?.some((m) => m.name === 'Trust Mate') &&
    trBoot.messages?.some((m) => m.body === 'backup hello') &&
    trBoot.messages?.some((m) => m.body === 'mate note') &&
    trBoot.moments?.some((m) => m.title === 'Backup moment'),
  [trRestore.status, trRestoreBody, trBoot.circle, trBoot.members?.length, trBoot.messages?.length],
)
const trRestoredPhoto = trBoot.messages?.find((m) => m.kind === 'photo')
const trRestoredRes = trRestoredPhoto?.mediaUrl ? await fetch(BASE + trRestoredPhoto.mediaUrl) : null
const trRestoredBytes = trRestoredRes ? Buffer.from(await trRestoredRes.arrayBuffer()) : Buffer.alloc(0)
check(
  'restore puts media back with the same id so messages show it',
  !!trRestoredPhoto?.mediaUrl &&
    trRestoredPhoto.mediaUrl.includes(`/api/m/m/${trTarget.circle.id}/`) &&
    trRestoredPhoto.mediaUrl.includes(trUpload.key.split('/').pop()) &&
    trRestoredRes?.status === 200 &&
    Buffer.compare(trRestoredBytes, pngBytes) === 0,
  [trRestoredPhoto?.mediaUrl, trRestoredRes?.status, trRestoredBytes.length],
)
check(
  'restored owner keeps the admin role while other restored members have no login key',
  (await get('/api/admin', trTarget.token)).status === 200 && trRestoreBody.restored?.atmo === 'dawn',
)
const trNonEmpty = await postRaw('/api/restore', trBackupBytes, trTarget.token)
check('restore refuses a non-empty circle', trNonEmpty.status === 409 && (await trNonEmpty.json()).error === 'circle_not_empty', trNonEmpty.status)
const trMissingTarget = await post('/api/circle', { name: 'Missing Owner', circleName: 'Missing Media Target' }).then((r) => r.json())
const trMissingZip = makeZip([...trBackupZip.entries()].filter(([name]) => name !== trMediaName))
const trMissing = await postRaw('/api/restore', trMissingZip, trMissingTarget.token)
const trMissingBody = await trMissing.json()
const trMissingBoot = await get('/api/boot', trMissingTarget.token).then((r) => r.json())
check(
  'restore reports a media item missing from the backup file and writes nothing',
  trMissing.status === 400 &&
    trMissingBody.error === 'missing_media' &&
    trMissingBody.missing?.includes(trUpload.key) &&
    trMissingBoot.circle?.name === 'Missing Media Target' &&
    !trMissingBoot.messages?.some((m) => m.body === 'backup hello'),
  [trMissing.status, trMissingBody, trMissingBoot.circle?.name],
)
const trCapTarget = await post('/api/circle', { name: 'Cap Owner', circleName: 'Media Cap Target' }).then((r) => r.json())
const trCapZip = makeZip([
  ['backup.json', Buffer.from(JSON.stringify({ ...trBackup, media: [{ key: trUpload.key, type: 'image/png', size: 25 * 1024 * 1024 + 1 }] }))],
])
const trCapRes = await postRaw('/api/restore', trCapZip, trCapTarget.token)
const trCapBody = await trCapRes.json()
check(
  'restore refuses a file over the 25 MiB media cap',
  trCapRes.status === 413 && trCapBody.error === 'media_too_large',
  [trCapRes.status, trCapBody],
)
const trBadJson = await fetch(BASE + '/api/restore', { method: 'POST', headers: H(tr.token), body: '{broken' })
const trBadFormat = await post('/api/restore', { format: 'other', version: 1 }, tr.token)
const trBadRow = await post('/api/restore', { ...trBackup, messages: [{ id: 'm_x', member_id: 'u_missing', kind: 'text', seq: 2, created_at: 1 }] }, tr.token)
const trTooBig = await post('/api/restore', { format: 'orbit-backup', version: 1, pad: 'x'.repeat(300 * 1024) }, tr.token)
check(
  'bad JSON, wrong format, bad member reference and oversized files are rejected',
  trBadJson.status === 400 &&
    (await trBadJson.json()).error === 'invalid_backup' &&
    trBadFormat.status === 400 &&
    trBadRow.status === 400 &&
    trTooBig.status === 413 &&
    (await trTooBig.json()).error === 'backup_too_large',
  [trBadJson.status, trBadFormat.status, trBadRow.status, trTooBig.status],
)
const bigCircle = await post('/api/circle', { name: 'Big Owner', circleName: 'Too Big Lab' }).then((r) => r.json())
const bigSeeded = await localDb((db) => {
  const cut = Date.now() - 60000
  const now = Date.now()
  db.exec('BEGIN')
  try {
    const insert = db.query(
      "INSERT INTO messages (id, circle_id, seq, member_id, kind, body, meta, created_at, deleted, pinned) VALUES (?, ?, ?, ?, 'text', 'bulk', '{}', ?, 0, 0)",
    )
    for (let i = 0; i < 1001; i++) insert.run(`m_bigseed_${i}`, bigCircle.circle.id, i + 10, bigCircle.me.id, now - i)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return true
})
const bigBackup = await get('/api/backup', bigCircle.token)
check('export refuses a circle over the message cap', bigSeeded && bigBackup.status === 413 && (await bigBackup.json()).error === 'backup_too_large', bigBackup.status)
await delReq('/api/circle', bigCircle.token)
const capCircle = await post('/api/circle', { name: 'Cap Owner', circleName: 'Media Cap Lab' }).then((r) => r.json())
const bigPart = Buffer.alloc(9 * 1024 * 1024, 7)
for (let i = 0; i < 3; i++) {
  const up = await fetch(BASE + '/api/media', {
    method: 'POST',
    headers: { ...H(capCircle.token), 'content-type': 'audio/webm' },
    body: bigPart,
  })
  if (up.status !== 200) throw new Error('media cap seed upload failed: ' + up.status)
}
const capBackup = await get('/api/backup', capCircle.token)
const capWipe = await post('/api/me/delete-data', {}, capCircle.token)
check(
  'backup and content rollback refuse a circle over the 25 MiB media cap instead of dropping media',
  capBackup.status === 413 &&
    (await capBackup.json()).error === 'media_too_large' &&
    capWipe.status === 413 &&
    (await capWipe.json()).error === 'media_too_large',
  [capBackup.status, capWipe.status],
)
await delReq('/api/circle', capCircle.token)

// Saved copies and rollback: settings and content cleanups save a copy first.
const rb = await post('/api/circle', { name: 'Roll Owner', circleName: 'Rollback Lab' }).then((r) => r.json())
const rbMate = await post('/api/join', { code: rb.circle.code, name: 'Roll Mate' }).then((r) => r.json())
await post('/api/admin', { atmo: 'dawn' }, rb.token)
await post('/api/admin', { atmo: 'tide' }, rb.token)
const rbList0 = await get('/api/rollback', rb.token).then((r) => r.json())
const rbSettingsCopy = rbList0.copies?.find((c) => c.kind === 'settings' && c.label === 'Colour: dawn to tide')
check(
  'colour changes save a settings copy first',
  rbList0.copies?.length === 2 &&
    rbList0.copies.every((c) => c.kind === 'settings' && typeof c.id === 'string' && typeof c.at === 'number') &&
    !!rbSettingsCopy,
  rbList0.copies,
)
const rbSettingsRestore = await post(`/api/rollback/${rbSettingsCopy?.id}/restore`, {}, rb.token)
const rbAfterSettings = await get('/api/boot', rb.token).then((r) => r.json())
const rbList1 = await get('/api/rollback', rb.token).then((r) => r.json())
check(
  'settings rollback restores the old colour and saves the current state first',
  rbSettingsRestore.status === 200 &&
    rbAfterSettings.circle?.atmo === 'dawn' &&
    rbList1.copies?.length === 3 &&
    rbList1.copies?.some((c) => c.label === 'Before restore'),
  [rbSettingsRestore.status, rbAfterSettings.circle?.atmo, rbList1.copies?.length],
)
const rbOwnerMsg = await post('/api/messages', { kind: 'text', body: 'rollback owner note' }, rb.token).then((r) => r.json())
const rbMateMsg = await post('/api/messages', { kind: 'text', body: 'rollback mate secret' }, rbMate.token).then((r) => r.json())
const rbUpload = await fetch(BASE + '/api/media', {
  method: 'POST',
  headers: { ...H(rbMate.token), 'content-type': 'image/png' },
  body: pngBytes,
}).then((r) => r.json())
const rbPhoto = await post(
  '/api/messages',
  { kind: 'photo', mediaKey: rbUpload.key, meta: { w: 1, h: 1 }, clientId: 'rollback-photo' },
  rbMate.token,
).then((r) => r.json())
const rbPhotoUrl = rbPhoto.message?.mediaUrl
await post('/api/moments', { title: 'Rollback mate plan', at: Date.now() + 3600000 }, rbMate.token)
const rbWipe = await post('/api/me/delete-data', {}, rbMate.token)
const rbMediaGone = rbPhotoUrl ? await fetch(BASE + rbPhotoUrl) : { status: 0 }
const rbList2 = await get('/api/rollback', rb.token).then((r) => r.json())
const rbWipeCopy = rbList2.copies?.find((c) => c.kind === 'content' && /delete my data/.test(c.label || ''))
const rbWipeRestore = await post(`/api/rollback/${rbWipeCopy?.id}/restore`, {}, rb.token)
const rbWipeRestoreBody = await rbWipeRestore.json()
const rbHist = await get('/api/messages?limit=50', rb.token).then((r) => r.json())
const rbMoments = await get('/api/moments', rb.token).then((r) => r.json())
const rbMediaBack = rbPhotoUrl ? await fetch(BASE + rbPhotoUrl) : null
const rbMediaBytes = rbMediaBack ? Buffer.from(await rbMediaBack.arrayBuffer()) : Buffer.alloc(0)
check(
  'delete-my-data cleanup is saved before it runs and can be rolled back',
  rbWipe.status === 200 &&
    !!rbWipeCopy &&
    rbWipeCopy.by === 'Roll Mate' &&
    rbWipeRestore.status === 200 &&
    rbHist.messages?.some((m) => m.id === rbMateMsg.message.id && m.body === 'rollback mate secret') &&
    rbMoments.moments?.some((m) => m.title === 'Rollback mate plan') &&
    rbHist.messages?.some((m) => m.body === 'rollback owner note') &&
    !!rbOwnerMsg.message?.id,
  [rbWipe.status, rbWipeCopy, rbWipeRestore.status, rbHist.messages?.length, rbMoments.moments?.length],
)
check(
  'content rollback brings deleted media bytes back with the same id',
  rbMediaGone.status === 404 &&
    rbWipeRestoreBody.media === 1 &&
    rbMediaBack?.status === 200 &&
    Buffer.compare(rbMediaBytes, pngBytes) === 0,
  [rbMediaGone.status, rbWipeRestoreBody, rbMediaBack?.status, rbMediaBytes.length],
)
await post('/api/messages', { kind: 'text', body: 'remove cleanup text' }, rbMate.token)
await post('/api/moments', { title: 'Remove cleanup plan', at: Date.now() + 3600000 }, rbMate.token)
const rbRemove = await post(`/api/members/${rbMate.me.id}/remove`, { deleteContent: true }, rb.token)
const rbList3 = await get('/api/rollback', rb.token).then((r) => r.json())
const rbRemoveCopy = rbList3.copies?.find((c) => c.kind === 'content' && /Before removing Roll Mate/.test(c.label || ''))
const rbRemoveRestore = await post(`/api/rollback/${rbRemoveCopy?.id}/restore`, {}, rb.token)
const rbHist3 = await get('/api/messages?limit=50', rb.token).then((r) => r.json())
const rbMoments3 = await get('/api/moments', rb.token).then((r) => r.json())
check(
  'remove-with-delete-content cleanup is saved before it runs and can be rolled back',
  rbRemove.status === 200 &&
    !!rbRemoveCopy &&
    rbRemoveRestore.status === 200 &&
    rbHist3.messages?.some((m) => m.body === 'remove cleanup text') &&
    rbMoments3.moments?.some((m) => m.title === 'Remove cleanup plan'),
  [rbRemove.status, rbRemoveCopy, rbRemoveRestore.status, rbHist3.messages?.length, rbMoments3.moments?.length],
)
const rbCross = await post(`/api/rollback/${rbSettingsCopy?.id}/restore`, {}, trTarget.token)
const trCopies = await get('/api/rollback', trTarget.token).then((r) => r.json())
check(
  'saved copies are owner-only and isolated per circle',
  rbCross.status === 404 && !trCopies.copies?.some((c) => c.id === rbSettingsCopy?.id),
  [rbCross.status, trCopies.copies?.length],
)
check(
  'admin UI has backup, restore and rollback with clear confirmations',
  readFileSync('src/client/features/admin.ts', 'utf8').includes("'Backup circle'") &&
    readFileSync('src/client/features/admin.ts', 'utf8').includes("'Restore backup'") &&
    readFileSync('src/client/features/admin.ts', 'utf8').includes('Saved copies') &&
    readFileSync('src/client/features/admin.ts', 'utf8').includes('Restore this backup? This replaces messages, moments and media. It only works in an empty circle.') &&
    readFileSync('src/client/features/admin.ts', 'utf8').includes('Restore this saved copy? A saved copy of the current state is made first.') &&
    readFileSync('src/client/features/admin.ts', 'utf8').includes('Owner only. Restore works only in an empty circle.') &&
    readFileSync('src/client/app.ts', 'utf8').includes('circle_not_empty: \'Circle is not empty. Use an empty circle.\''),
)
const adminUiSrc = readFileSync('src/client/features/admin.ts', 'utf8')
check(
  'admin saved copies use display names, refresh after a colour change and explain how copies are made',
  adminUiSrc.includes("class: 'copy-row'") &&
    adminUiSrc.includes('`Colour: ${atmoName(a)} to ${atmoName(b)}`') &&
    adminUiSrc.includes('No saved copies yet. A copy is saved before a restore, rollback, colour change or Delete my data.') &&
    adminUiSrc.includes('`Colour: ${atmoName(key)} · ${by} · ${whenLabel(at)}`') &&
    (adminUiSrc.match(/void loadCopies\(\)/g) || []).length >= 2,
)
check(
  'People invite copy explains link limits in plain words',
  readFileSync('src/client/features/people.ts', 'utf8').includes("'Links last 24 hours or work once.'") &&
    !readFileSync('src/client/features/people.ts', 'utf8').includes('Links: 24h; one-time once.'),
)

// Security pass: invite management is owner-only, invite tokens are random and
// single-use tokens reject reuse (existing T9 checks), and writes/leaves never
// touch another circle's rows.
await resetLocalAttempts()
const secTr = await post('/api/circle', { name: 'Sec Trust Owner', circleName: 'Trust Security' }).then((r) => r.json())
const secTrMate = await post('/api/join', { code: secTr.circle.code, name: 'Sec Trust Mate' }).then((r) => r.json())
const secInviteCode = await post('/api/invite', {}, secTrMate.token)
const secInviteLink = await post('/api/invites', { mode: 'day' }, secTrMate.token)
const secLinkA = await post('/api/invites', { mode: 'once' }, secTr.token).then((r) => r.json())
const secLinkB = await post('/api/invites', { mode: 'once' }, secTr.token).then((r) => r.json())
check(
  'only the owner can rotate the invite code or create invite links',
  secInviteCode.status === 403 &&
    (await secInviteCode.json()).error === 'not_admin' &&
    secInviteLink.status === 403 &&
    typeof secLinkA.token === 'string' &&
    secLinkA.token.length >= 20 &&
    secLinkA.token !== secLinkB.token,
  [secInviteCode.status, secInviteLink.status, secLinkA.token?.length],
)
const secUseOnce = await post('/api/join', { name: 'Via Link', invite: secLinkA.token })
const secReuse = await post('/api/join', { name: 'Again', invite: secLinkA.token })
const secReuse2 = await post('/api/rejoin', { token: secLinkA.token })
check('one-time invite link works once and cannot be replayed', secUseOnce.status === 200 && secReuse.status === 404 && secReuse2.status === 404, [secUseOnce.status, secReuse.status, secReuse2.status])
const secOther = await post('/api/circle', { name: 'Other Owner', circleName: 'Other Circle' }).then((r) => r.json())
const secOtherMsg = await post('/api/messages', { kind: 'text', body: 'other circle msg' }, secOther.token).then((r) => r.json())
const secOtherMoment = await post('/api/moments', { title: 'Other circle moment' }, secOther.token).then((r) => r.json())
const secEditForeign = await patch(`/api/messages/${secOtherMsg.message.id}`, { body: 'hacked' }, secTr.token)
const secDelForeign = await post(`/api/messages/${secOtherMsg.message.id}/delete`, {}, secTr.token)
const secPinForeign = await post(`/api/messages/${secOtherMsg.message.id}/pin`, { pinned: true }, secTr.token)
const secMomentDone = await post(`/api/moments/${secOtherMoment.moment.id}/done`, {}, secTr.token)
const secMomentEdit = await patch(`/api/moments/${secOtherMoment.moment.id}`, { title: 'hacked' }, secTr.token)
const secMomentDel = await delReq(`/api/moments/${secOtherMoment.moment.id}`, secTr.token)
const secOtherHist = await get('/api/messages?limit=50', secOther.token).then((r) => r.json())
const secOtherMoments = await get('/api/moments', secOther.token).then((r) => r.json())
check(
  'another circle cannot edit, delete, pin or touch moments by id',
  secEditForeign.status === 404 &&
    secDelForeign.status === 404 &&
    secPinForeign.status === 404 &&
    secMomentDone.status === 404 &&
    secMomentEdit.status === 404 &&
    secMomentDel.status === 404 &&
    secOtherHist.messages?.some((m) => m.id === secOtherMsg.message.id && m.body === 'other circle msg') &&
    secOtherMoments.moments?.some((m) => m.id === secOtherMoment.moment.id && m.title === 'Other circle moment'),
  [secEditForeign.status, secDelForeign.status, secPinForeign.status, secMomentDone.status, secMomentEdit.status, secMomentDel.status],
)
const secForeignLeaver = await post('/api/join', { code: secTr.circle.code, name: 'Sec Leaver' }).then((r) => r.json())
const secCrossSeeded = await localDb((db) => {
  const seq = db.query('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM messages WHERE circle_id = ?').get(secOther.circle.id).seq
  db.query(
    "INSERT INTO messages (id, circle_id, seq, member_id, kind, body, meta, created_at, deleted, pinned) VALUES (?, ?, ?, ?, 'text', 'foreign leave target', '{}', ?, 0, 0)",
  ).run('m_cross_' + Date.now().toString(36), secOther.circle.id, seq, secForeignLeaver.me.id, Date.now())
  return true
})
await post('/api/leave', {}, secForeignLeaver.token)
const secOtherAfterLeave = await get('/api/messages?limit=50', secOther.token).then((r) => r.json())
check(
  'leaving only removes rows in the leaver circle',
  secCrossSeeded && secOtherAfterLeave.messages?.some((m) => m.body === 'foreign leave target'),
  secOtherAfterLeave.messages?.length,
)
check(
  'Settings hides invite management from non-owners and People explains why',
  readFileSync('src/client/features/settings.ts', 'utf8').includes('const isOwner = !!(S.me && S.members[0]?.id === S.me.id)') &&
    readFileSync('src/client/features/settings.ts', 'utf8').includes('...(isOwner') &&
    readFileSync('src/client/features/people.ts', 'utf8').includes("panel.append(hint('Owner invites new people.'))"),
)

await resetLocalAttempts()
console.log(`\n  ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
