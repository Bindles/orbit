// M7 unit checks: toasts use one style and short text, sit above the composer
// and keyboard, and never stack more than two; push alerts route to the right
// target and honour per-room mute and quiet hours.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { toastDrop, toastLift, toastText } from '../src/client/toast.ts'
import { pushSkip } from '../src/push.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })
const appSource = readFileSync('src/client/app.ts', 'utf8')
const featureSource = readdirSync('src/client/features')
  .filter((f) => f.endsWith('.ts'))
  .map((f) => readFileSync(join('src/client/features', f), 'utf8'))
  .join('\n')
const clientSource = appSource + '\n' + featureSource
const squashedClient = clientSource.replace(/[ \n\t]+/g, ' ')
const css = (readFileSync('src/client/styles.css', 'utf8') + '\n' + readFileSync('src/client/chat.css', 'utf8') + '\n' + readFileSync('src/client/features.css', 'utf8') + '\n' + readFileSync('src/client/people.css', 'utf8')).replace(/[ \n\t]+/g, ' ')
const hasRule = (start, needle) =>
  css
    .split(start)
    .slice(1)
    .some((part) => {
      const end = part.indexOf('}')
      return end >= 0 && part.slice(0, end).includes(needle)
    })

// Short text: one line, 48 characters at most, ellipsis when cut.
const long = 'x'.repeat(70)
check(
  'toast text is one line of 48 characters or less',
  toastText('  Hi   there ') === 'Hi there' &&
    toastText('a'.repeat(48)) === 'a'.repeat(48) &&
    toastText(long).length === 48 &&
    toastText(long).endsWith('…') &&
    toastText('word '.repeat(20)).length <= 48,
  `clamped to ${toastText(long).length} chars`,
)

// At most two: a third toast drops the oldest first.
const drops = [0, 1, 2, 3, 4].map((n) => toastDrop(n))
check(
  'a third toast drops the oldest so at most two are shown',
  drops.join(',') === '0,0,1,2,3' &&
    squashedClient.includes('toastDrop(host.children.length)') &&
    squashedClient.includes('host.firstElementChild?.remove()') &&
    squashedClient.includes("el('div', { class: 'toast' }, toastText(message))"),
  `drops for 0..4 active: ${drops.join(', ')}`,
)

// Every static toast message and error line is 48 characters or less.
const toastLiterals = [...clientSource.matchAll(/toast\((['"])((?:(?!\1).)*)\1/g)]
  .map((m) => m[2])
  .filter((text) => !text.includes('${'))
const errorStart = clientSource.indexOf('function errorText')
const errorBlock = clientSource.slice(errorStart, clientSource.indexOf('return map[code]', errorStart))
const errorLines = [...errorBlock.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
const allShort = [...toastLiterals, ...errorLines]
const longest = allShort.reduce((best, text) => (text.length > best.length ? text : best), '')
check(
  'every toast message and error line is short',
  allShort.length > 20 && longest.length <= 48,
  `longest ${longest.length} chars: ${longest}`,
)

// Placement: above the composer dock when it is on screen, else CSS fallback.
check(
  'toasts sit above the composer dock',
  toastLift(844, 620) === 232 &&
    toastLift(844, 0) === 0 &&
    toastLift(844, 830) === 0 &&
    toastLift(844, 30) === 0 &&
    squashedClient.includes('dockEl.getBoundingClientRect().top') &&
    squashedClient.includes("host.style.bottom = lift ? `${lift}px` : ''") &&
    squashedClient.includes('placeToasts(host)'),
  'lift 232 px above a dock at 620 px; CSS fallback when no dock',
)

// One style for every toast, plus the keyboard lift and the fade class.
check(
  'toasts share one style and rise above the keyboard',
  hasRule('.toast {', 'animation: toastIn') &&
    hasRule('.toast {', 'line-height: 1.35') &&
    hasRule('.toast.out {', 'opacity: 0') &&
    hasRule(":root[data-keyboard='1'] .toasts {", '100dvh - var(--vvh, 100dvh)') &&
    squashedClient.includes("t.classList.add('out')") &&
    !squashedClient.includes("t.style.opacity = '0'"),
  'single .toast style; .toast.out fade; keyboard lift on .toasts',
)

// T29: notification routing and controls.
const workerSource = readFileSync('src/worker.ts', 'utf8')
const squashedWorker = workerSource.replace(/[ \n\t]+/g, ' ')
const squashedSw = readFileSync('src/client/sw.js', 'utf8').replace(/[ \n\t]+/g, ' ')
const sub = { endpoint: 'https://push.example/x', keys: { p256dh: 'k', auth: 'a' } }
const kinds = ['text', 'pulse', 'voice', 'photo', 'spark', 'moment']
const utc = (h, m = 0) => Date.UTC(2026, 11, 25, h, m)
check(
  'mute skips every alert for that device',
  pushSkip({ ...sub, muted: true }, 'text', utc(12)) &&
    pushSkip({ ...sub, muted: true }, 'ask', utc(12)) &&
    !pushSkip(sub, 'text', utc(12)) &&
    !pushSkip(sub, 'ask', utc(12)),
  'muted device skips messages and asks; default device gets both',
)
check(
  'quiet hours hold chat alerts from 22:00 to 07:00 and let asks through',
  kinds.every((kind) => pushSkip({ ...sub, quiet: true, tz: 0 }, kind, utc(22, 30))) &&
    kinds.every((kind) => !pushSkip({ ...sub, quiet: true, tz: 0 }, kind, utc(12))) &&
    pushSkip({ ...sub, quiet: true, tz: 0 }, 'text', utc(22, 0)) &&
    !pushSkip({ ...sub, quiet: true, tz: 0 }, 'text', utc(21, 59)) &&
    pushSkip({ ...sub, quiet: true, tz: 0 }, 'text', utc(6, 59)) &&
    !pushSkip({ ...sub, quiet: true, tz: 0 }, 'text', utc(7, 0)) &&
    !pushSkip({ ...sub, quiet: true, tz: 0 }, 'ask', utc(23, 30)) &&
    !pushSkip({ ...sub, quiet: false, tz: 0 }, 'text', utc(23, 30)) &&
    !pushSkip(sub, 'text', utc(23, 30)),
  '22:00 and 06:59 held; 21:59 and 07:00 pass; asks and quiet-off pass',
)
check(
  'quiet hours follow the device timezone and wrap past midnight',
  pushSkip({ ...sub, quiet: true, tz: -300 }, 'text', Date.UTC(2026, 11, 26, 3, 30)) &&
    !pushSkip({ ...sub, quiet: true, tz: -300 }, 'text', Date.UTC(2026, 11, 26, 12, 30)) &&
    pushSkip({ ...sub, quiet: true, tz: 540 }, 'text', utc(14, 15)) &&
    !pushSkip({ ...sub, quiet: true, tz: 540 }, 'text', utc(22, 30)),
  'UTC-5 22:30 held and 07:30 passes; UTC+9 23:15 held and 07:30 passes',
)
check(
  'push taps route to the right target',
  squashedWorker.includes("url: msg.kind === 'ask' ? '/?where=1' : msg.kind === 'spark' ? '/?view=play' : '/'") &&
    squashedWorker.includes('if (pushSkip(parsed, msg.kind)) continue') &&
    squashedSw.includes("targetUrl.search === '?view=play'") &&
    squashedSw.includes("client.postMessage({ type: reply ? 'orbit:reply' : 'orbit:open', url: targetUrl.href })") &&
    squashedClient.includes("if (params.get('view') === 'play') openPlay()") &&
    squashedClient.includes("params.get('where') === '1' && whereEl") &&
    squashedClient.includes("if (ev.data.type === 'orbit:reply') focusReply()") &&
    squashedClient.includes("focusRoom(typeof ev.data.url === 'string' ? ev.data.url : '')"),
  'message → room; ask → where cue; spark → Play; Reply → composer',
)
check(
  'push settings save mute, quiet hours and timezone offset per subscription',
  squashedWorker.includes('preview: body?.preview === true') &&
    squashedWorker.includes('muted: body?.muted === true') &&
    squashedWorker.includes('quiet: body?.quiet === true') &&
    squashedWorker.includes('Math.max(-840, Math.min(840, body?.tz | 0))') &&
    (workerSource.match(/pushSkip\(/g) || []).length === 1,
  'subscribe stores preview, muted, quiet and clamped tz; only fan-out skips (test send still goes)',
)
check(
  'Settings has mute and quiet-hours switches saved with push settings',
  squashedClient.includes("prefSwitch('Mute this room', LS.mute, 'On. No alerts from this room.', 'Off. Alerts arrive here.')") &&
    squashedClient.includes("prefSwitch('Quiet hours', LS.quiet, 'On. 22:00–07:00. Asks still arrive.', 'Off. Alerts always arrive.')") &&
    squashedClient.includes("mute: 'orbit.push.mute'") &&
    squashedClient.includes("quiet: 'orbit.push.quiet'") &&
    squashedClient.includes("input.checked = localStorage.getItem(key) === 'on'") &&
    squashedClient.includes("muted: localStorage.getItem(LS.mute) === 'on'") &&
    squashedClient.includes("quiet: localStorage.getItem(LS.quiet) === 'on'") &&
    squashedClient.includes('tz: -new Date().getTimezoneOffset()') &&
    squashedClient.includes('void savePushPrefs()') &&
    squashedClient.includes("window.Notification?.permission !== 'granted'"),
  'both switches default off in localStorage, repaint their notes and save the subscription',
)

// T30: admin dashboard. The first active member is the admin; the circle
// colour scheme is stored on the circle with a short change log.
check(
  'admin dashboard is owner-only and saves the circle colour scheme',
  squashedClient.includes("S.members[0]?.id === S.me.id") &&
    squashedClient.includes('openAdmin()') &&
    squashedClient.includes("'Admin dashboard'") &&
    squashedClient.includes("'/api/admin'") &&
    squashedClient.includes('body: { atmo: key }') &&
    squashedClient.includes('el(\'div\', { class: \'field\' }, el(\'label\', {}, \'Circle colour\'), row, note)') &&
    squashedClient.includes("toast('Circle colour saved.')") &&
    squashedWorker.includes("ORDER BY created_at ASC LIMIT 1") &&
    squashedWorker.includes("if (first?.id !== member.id) return fail('not_admin', 403)") &&
    squashedWorker.includes("if (!ATMO_KEYS.includes(atmo)) return fail('invalid_atmo')") &&
    squashedWorker.includes("UPDATE circles SET admin = ? WHERE id = ?") &&
    squashedWorker.includes("publish(env, ctx, circle.id, 'circle', { atmo })"),
  'Settings entry for the first member only; /api/admin checks role, scheme and logs every change; live circle event',
)
check(
  'circle colour is the default and each device can still override Atmosphere',
  squashedClient.includes("localStorage.getItem(LS.atmos) || S.circle?.atmo || 'midnight'") &&
    squashedClient.includes('markAtmo(atmoRow, local || S.circle?.atmo || \'midnight\')') &&
    squashedClient.includes("'Use circle'") &&
    squashedClient.includes("atmoNote.textContent = local ? `Your pick. Circle: ${name}.` : `Circle colour: ${name}.`") &&
    squashedClient.includes("case 'circle':") &&
    squashedWorker.includes('const circleOut =') &&
    (squashedWorker.match(/circle: circleOut\(/g) || []).length === 4 &&
    squashedWorker.includes('atmo: adminState(c.admin).atmo'),
  'local pick wins, circle scheme is default, Use circle clears the override; boot and me carry atmo',
)

// T31: device checkup cards. Consent is opt-in per device; the server keeps
// one sanitised card per member and only the admin sees every shared card.
const migrationsSource = readFileSync('src/migrations.ts', 'utf8')
check(
  'device checkup is off by default, asks consent and clears the card when off',
  squashedClient.includes("checkup: 'orbit.checkup'") &&
    squashedClient.includes("const checkupOn = () => localStorage.getItem(LS.checkup) === 'on'") &&
    squashedClient.includes("switchInput('Device checkup')") &&
    squashedClient.includes("askPrivacy('Share device checkup?', CHECKUP_NOTICE, () => {") &&
    squashedClient.includes("'On. Shared with the circle.'") &&
    squashedClient.includes("'Off. Not shared.'") &&
    squashedClient.includes("localStorage.setItem(LS.checkup, 'off')") &&
    squashedClient.includes("api('/api/checkup', { method: 'DELETE' })") &&
    squashedClient.includes("'Device checkup'") &&
    squashedClient.includes('openCheckup()') &&
    squashedClient.includes("'Off. Only you can see this card.'") &&
    squashedClient.includes("'Not shared.'") &&
    squashedClient.includes("'Not reported'") &&
    squashedClient.includes("const NOREAD = 'Not readable'") &&
    squashedClient.includes('nav.getBattery?.()') &&
    squashedClient.includes('navigator.storage?.estimate?.()') &&
    squashedClient.includes('c.effectiveType || c.type') &&
    squashedClient.includes("typeof Notification === 'undefined' ? 'unsupported' : Notification.permission") &&
    squashedClient.includes('Battery: ') &&
    squashedClient.includes('Storage free: ') &&
    squashedClient.includes('Connection: ') &&
    squashedClient.includes('App version: ') &&
    squashedClient.includes('Alerts: ') &&
    squashedClient.includes('Last seen: ') &&
    squashedClient.includes("el('label', {}, 'Device cards')") &&
    squashedClient.includes("api<{ cards: CheckupCard[] }>('/api/checkup')"),
  'off by default, consent sheet, DELETE on off, read-only fields with Not readable fallback, own sheet and admin Device cards',
)
check(
  'checkup API is owner/admin scoped, sanitised and rate limited; removal clears the card',
  migrationsSource.includes("name: 'device checkup'") &&
    migrationsSource.includes('ALTER TABLE members ADD COLUMN device TEXT') &&
    squashedWorker.includes("path === '/api/checkup'") &&
    squashedWorker.includes('SELECT id, name, device FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC') &&
    squashedWorker.includes('const admin = all[0]?.id === member.id') &&
    squashedWorker.includes('(admin || r.id === member.id) && r.device') &&
    squashedWorker.includes("allow(env, `checkup:${member.id}`, 30, 3600_000)") &&
    squashedWorker.includes("typeof v === 'number' && v >= 0 && v <= m ? Math.round(v) : null") &&
    squashedWorker.includes('/^[a-z0-9-]{1,12}$/') &&
    squashedWorker.includes('/^[a-z0-9._-]{1,16}$/i') &&
    squashedWorker.includes('/^(granted|denied|default|unsupported)$/') &&
    squashedWorker.includes('UPDATE members SET device = ? WHERE id = ?') &&
    squashedWorker.includes('UPDATE members SET device = NULL WHERE id = ?') &&
    squashedWorker.includes('place_label = NULL, device = NULL') &&
    !squashedWorker.includes('device: member.device'),
  'step 5 column; GET shows only own card unless admin; POST bounds each field; 30/hour on POST and DELETE; removal clears device',
)

// T32: locate cards list consenting, fresh spots newest first with label,
// person, updated time and the existing map link; sharing off hides them.
check(
  'locate cards show label, person, updated time and a map link',
  squashedClient.includes("icon: 'spot'") &&
    squashedClient.includes("openLocate()") &&
    squashedClient.includes("el('h2', {}, 'Locate')") &&
    squashedClient.includes("class: 'device-row spot-card'") &&
    squashedClient.includes("p.label || 'Shared spot'") &&
    squashedClient.includes("`Person: ${name}`") &&
    squashedClient.includes("`Updated ${seenText(p.at)}`") &&
    squashedClient.includes('href: mapsHref(p)') &&
    squashedClient.includes("'Spot label'") &&
    squashedClient.includes("toast('Spot saved')") &&
    squashedWorker.includes('body.label.trim().slice(0, 40) || null'),
  'label fallback, person, updated time, Map link, own label save; worker trims and caps labels',
)
check(
  'locate cards stay reciprocal, hide stale spots and show an off state',
  squashedClient.includes('const SPOT_MS = 1800000') &&
    squashedClient.includes('const freshPlace = (p?: Place | null): p is Place => !!p && Date.now() - p.at < SPOT_MS') &&
    squashedClient.includes('const own = S.sharing ? S.myPlace || S.me?.place : null') &&
    squashedClient.includes("if (!S.sharing) {") &&
    squashedClient.includes("'Sharing is off.'") &&
    squashedClient.includes("if (m.id !== S.me?.id && freshPlace(m.place)) spots.push([m.name, m.place, false])") &&
    squashedClient.includes('spots.sort((a, b) => b[1].at - a[1].at)') &&
    squashedClient.includes("method: 'POST', body: { lat: p.lat, lng: p.lng, acc: p.acc, label: input.value }") &&
    squashedWorker.includes('body.label.trim().slice(0, 40) || null') &&
    !squashedClient.includes('placeHistory') &&
    !squashedClient.includes('spotTrail'),
  'off hides cards, only fresh reciprocal spots show, newest first, single spot per member (no trail)',
)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM7 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)
