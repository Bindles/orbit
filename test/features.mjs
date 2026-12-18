import { Database } from 'bun:sqlite'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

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

/** Local-only test helper: age a reserved seat in the local D1 file. */
async function backdateReservation(memberId, removedAt) {
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of sqliteFiles('dev/.wrangler')) {
      try {
        const db = new Database(file)
        db.exec('PRAGMA busy_timeout = 1000')
        const result = db.query('UPDATE members SET removed_at = ? WHERE id = ?').run(removedAt, memberId)
        db.close()
        if (result.changes > 0) return true
      } catch {
        /* another database file or a short lock: try again */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  return false
}

/** Local-only test helper: set a message's raw meta JSON in the local D1 file. */
async function setMessageMeta(messageId, meta) {
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of sqliteFiles('dev/.wrangler')) {
      try {
        const db = new Database(file)
        db.exec('PRAGMA busy_timeout = 1000')
        const result = db.query('UPDATE messages SET meta = ? WHERE id = ?').run(meta, messageId)
        db.close()
        if (result.changes > 0) return true
      } catch {
        /* another database file or a short lock: try again */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  return false
}

/** Local-only test helper: clear local rate limits before the smoke suite runs next. */
async function resetLocalAttempts() {
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of sqliteFiles('dev/.wrangler')) {
      try {
        const db = new Database(file)
        db.exec('PRAGMA busy_timeout = 1000')
        db.exec('DELETE FROM attempts')
        db.close()
        return
      } catch {
        /* another database file or a short lock: try again */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}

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

await resetLocalAttempts()
console.log(`\n  ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
