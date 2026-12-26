// Browser end-to-end flows against the locally built app.
import { fileURLToPath } from 'node:url'
import { BASE, enterRoom, expect, messageRow, openView, request, test, visibleSheet } from './helpers.mjs'

const photoFixture = fileURLToPath(new URL('../fixtures/photo.jpg', import.meta.url))

test('sign in with a key and open the room', async ({ page, circle }) => {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.gate')).toBeVisible()
  await page.getByRole('button', { name: 'Sign in with a key' }).click()
  await expect(page.locator('#gate-key')).toBeVisible()
  await page.locator('#gate-key').fill(circle.owner.key)
  await page.locator('.gate button[type="submit"]').click()
  await expect(page.locator('.stage')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.top h1')).toHaveText(circle.circle.name)
  const token = await page.evaluate(() => localStorage.getItem('orbit.token'))
  expect(token).toBeTruthy()
  expect(token).not.toBe(circle.owner.token)
})

test('send a message in the room', async ({ page, circle }) => {
  await enterRoom(page, circle)
  const body = `Hello from Playwright ${Date.now()}`
  const textarea = page.locator('.composer textarea')
  await textarea.fill(body)
  const send = page.locator('.composer .cbtn.send')
  await expect(send).toBeVisible()
  await send.click()
  const row = messageRow(page, body)
  await expect(row).toBeVisible()
  await expect(row.locator('.bubble')).toContainText(body)
  await expect(row.locator('.meta-line')).not.toContainText('sending…')
  const history = await request('GET', '/api/messages?limit=50', { token: circle.owner.token })
  expect(history.status).toBe(200)
  expect(history.data.messages.some((m) => m.body === body)).toBe(true)
})

test('edit a message', async ({ page, circle }) => {
  const original = `Edit me ${Date.now()}`
  const changed = `${original} (edited)`
  await circle.seedMessage(original)
  await enterRoom(page, circle)
  const row = messageRow(page, original)
  await expect(row).toBeVisible()
  await row.click({ button: 'right' })
  const menu = page.locator('.menu[role="menu"]')
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.locator('.edit-strip')).toBeVisible()
  const textarea = page.locator('.composer textarea')
  await expect(textarea).toHaveValue(original)
  await textarea.fill(changed)
  await textarea.press('Enter')
  const edited = messageRow(page, changed)
  await expect(edited.locator('.bubble')).toContainText(changed)
  await expect(edited.locator('.edited')).toBeVisible()
  await expect(page.locator('.edit-strip')).toHaveCount(0)
})

test('react to a message', async ({ page, circle }) => {
  const body = `React to me ${Date.now()}`
  await circle.seedMessage(body)
  await enterRoom(page, circle)
  const row = messageRow(page, body)
  await expect(row).toBeVisible()
  await row.click({ button: 'right' })
  const menu = page.locator('.menu[role="menu"]')
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: '❤️ Love this' }).click()
  await expect(row.locator('.react')).toContainText('❤️ 1')
})

test('add a moment', async ({ page, circle }) => {
  await enterRoom(page, circle)
  await openView(page, 'moments')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Shared moments')
  const title = `Dinner at ours ${Date.now()}`
  await visibleSheet(page).locator('input[aria-label="What"]').fill(title)
  await visibleSheet(page).getByRole('button', { name: 'Add to the circle' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Shared moments')
  await expect(visibleSheet(page).locator('.moment')).toContainText(title)
  const moments = await request('GET', '/api/moments', { token: circle.owner.token })
  expect(moments.status).toBe(200)
  expect(moments.data.moments.some((m) => m.title === title)).toBe(true)
  const edited = `${title} (edited)`
  page.removeAllListeners('dialog')
  page.once('dialog', (dialog) => void dialog.accept(edited))
  await visibleSheet(page).getByRole('button', { name: `Edit ${title}` }).click()
  await expect(visibleSheet(page).locator('.moment')).toContainText(edited)
  page.once('dialog', (dialog) => void dialog.accept())
  await visibleSheet(page).getByRole('button', { name: `Delete ${edited}` }).click()
  await expect(visibleSheet(page).locator('.moment').filter({ hasText: edited })).toHaveCount(0)
})

test('share an invite link', async ({ page, context, circle, browserName }) => {
  // Playwright can grant clipboard permissions only in Chromium. Firefox and
  // WebKit verify the copy flow through the invite token and a real join.
  const canReadClipboard = browserName === 'chromium'
  if (canReadClipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  if (!canReadClipboard) {
    test.info().annotations.push({
      type: 'note',
      description: `${browserName}: Playwright cannot grant clipboard-read; invite verified by joining with its token`,
    })
  }
  await enterRoom(page, circle)
  await openView(page, 'people')
  await expect(visibleSheet(page).locator('h2')).toHaveText('In your orbit')
  const inviteResponse = page.waitForResponse(
    (res) => res.url() === BASE + '/api/invites' && res.request().method() === 'POST',
  )
  await visibleSheet(page).getByRole('button', { name: 'Copy one-time link' }).click()
  const inviteRes = await inviteResponse
  expect(inviteRes.status()).toBe(200)
  const invite = (await inviteRes.json()).token
  expect(invite).toBeTruthy()
  await expect(page.locator('.toast').filter({ hasText: 'Invite copied' })).toBeVisible()
  if (canReadClipboard) {
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toBe(`${BASE}/?invite=${encodeURIComponent(invite)}`)
  }
  const guest = await circle.addMember('Link Guest', { invite })
  const boot = await request('GET', '/api/boot', { token: circle.owner.token })
  expect(boot.status).toBe(200)
  expect(boot.data.members.some((m) => m.id === guest.me.id)).toBe(true)
})

test('open the settings sheets', async ({ page, circle }) => {
  await enterRoom(page, circle)

  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await expect(visibleSheet(page).getByRole('switch', { name: 'Notifications' })).toBeVisible()
  await expect(visibleSheet(page).getByText('Android and desktop alerts have Reply and Open buttons.')).toBeVisible()
  await expect(visibleSheet(page).getByRole('switch', { name: 'Tone assist' })).toBeVisible()
  await expect(visibleSheet(page).getByRole('switch', { name: 'Push previews' })).toBeVisible()

  const mute = visibleSheet(page).getByRole('switch', { name: 'Mute this room' })
  const quiet = visibleSheet(page).getByRole('switch', { name: 'Quiet hours' })
  await expect(mute).not.toBeChecked()
  await expect(quiet).not.toBeChecked()
  await expect(visibleSheet(page).getByText('Off. Alerts arrive here.')).toBeVisible()
  await expect(visibleSheet(page).getByText('Off. Alerts always arrive.')).toBeVisible()
  await mute.click()
  await expect(mute).toBeChecked()
  await expect(visibleSheet(page).getByText('On. No alerts from this room.')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('orbit.push.mute'))).toBe('on')
  await quiet.click()
  await expect(quiet).toBeChecked()
  await expect(visibleSheet(page).getByText('On. 22:00–07:00. Asks still arrive.')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('orbit.push.quiet'))).toBe('on')

  await visibleSheet(page).getByRole('button', { name: 'Manage devices' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Signed-in devices')
  await expect(visibleSheet(page).locator('.device-row')).toContainText('E2E Playwright')
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)

  await openView(page, 'settings')
  await visibleSheet(page).getByRole('button', { name: 'Run self-check' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Self-check')
  await expect(visibleSheet(page).locator('.check-list li').first()).toBeVisible()
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)

  await openView(page, 'settings')
  await visibleSheet(page).getByRole('button', { name: 'Privacy note' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Privacy note')
  await expect(visibleSheet(page).locator('.field').first()).toBeVisible()
  await expect(visibleSheet(page).getByRole('link', { name: 'Open the web page' })).toBeVisible()
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)

  await openView(page, 'settings')
  await visibleSheet(page).getByRole('button', { name: /Install|Orbit Now/ }).click()
  await expect(visibleSheet(page).locator('h2')).toContainText(/Orbit/)
  await expect(visibleSheet(page).locator('.install-share')).toBeVisible()
  await expect(visibleSheet(page).locator('.linkrow code')).toContainText(BASE)
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)
})

test('open the keyboard menu on a message', async ({ page, circle }) => {
  const body = `Keyboard menu ${Date.now()}`
  await circle.seedMessage(body)
  await enterRoom(page, circle)
  const row = messageRow(page, body)
  await expect(row).toBeVisible()
  await row.focus()
  await expect(row).toBeFocused()
  await page.keyboard.press('Enter')
  const menu = page.locator('.menu[role="menu"]')
  await expect(menu).toBeVisible()
  const first = await page.evaluate(() => document.activeElement?.textContent?.trim() || '')
  expect(first.length).toBeGreaterThan(0)
  await page.keyboard.press('ArrowDown')
  const second = await page.evaluate(() => document.activeElement?.textContent?.trim() || '')
  expect(second).not.toBe(first)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(row).toBeFocused()
})

test('close sheets with the back gesture', async ({ page, circle }) => {
  await circle.addMember('Ava')
  await enterRoom(page, circle)

  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await page.goBack()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.stage')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')

  await openView(page, 'people')
  await expect(visibleSheet(page).locator('h2')).toHaveText('In your orbit')
  await visibleSheet(page).locator('.person-main').filter({ hasText: 'Ava' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Ava')
  await page.goBack()
  await expect(visibleSheet(page).locator('h2')).toHaveText('In your orbit')
  await expect(visibleSheet(page).locator('h2')).not.toHaveText('Ava')
  await page.goBack()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.stage')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
})

test('reload in airplane mode with the cached chat', async ({ page, context, circle }) => {
  const body = `Cached chat ${Date.now()}`
  await circle.seedMessage(body)
  await enterRoom(page, circle)
  const row = messageRow(page, body)
  await expect(row).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('orbit.snap.v1') || ''))
    .toContain(body)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker?.controller), { timeout: 15_000 }).toBe(true)

  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('.stage')).toBeVisible({ timeout: 15_000 })
  await expect(messageRow(page, body).locator('.bubble')).toContainText(body)
  const offlineLine = page.locator('.offline-line')
  await expect(offlineLine).toBeVisible()
  await expect(offlineLine).toContainText('You are offline. Messages send when you are back online.')
  await expect(offlineLine.getByRole('button', { name: 'Retry' })).toBeVisible()
  await page.locator('.composer textarea').fill('Draft while offline')
  const send = page.locator('.composer .cbtn.send')
  await expect(send).toBeVisible()
  await expect(send).toBeEnabled()
  await expect(send).toHaveAttribute('aria-label', 'Send')

  await context.setOffline(false)
  await expect(offlineLine).toBeHidden()
  await expect(send).toBeEnabled()
  await expect(page.locator('.composer textarea')).toHaveValue('Draft while offline')
})

test('reopen offline in a new page with the last room and retry', async ({ page, context, circle }) => {
  const body = `Reopened chat ${Date.now()}`
  await circle.seedMessage(body)
  await enterRoom(page, circle)
  await expect(messageRow(page, body).locator('.bubble')).toContainText(body)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orbit.snap.v1') || '')).toContain(body)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker?.controller), { timeout: 15_000 }).toBe(true)

  // Close the whole page, not just reload it: reopening offline must still get
  // the cached shell and the last room from disk.
  await context.setOffline(true)
  await page.close()
  const reopened = await context.newPage()
  try {
    await reopened.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 15_000 })
    await expect(reopened.locator('.stage')).toBeVisible({ timeout: 15_000 })
    await expect(messageRow(reopened, body).locator('.bubble')).toContainText(body)
    const offlineLine = reopened.locator('.offline-line')
    await expect(offlineLine).toBeVisible()
    await expect(offlineLine).toContainText('You are offline.')
    const retry = offlineLine.getByRole('button', { name: 'Retry' })
    await expect(retry).toBeVisible()

    // Retry while the network is still out keeps the last room and says so.
    await retry.click()
    await expect(reopened.locator('.toast').filter({ hasText: 'Still offline. Try again.' })).toBeVisible()
    await expect(offlineLine).toBeVisible()
    await expect(messageRow(reopened, body).locator('.bubble')).toContainText(body)

    // Once the network returns the offline bar hides and the room stays up.
    await context.setOffline(false)
    await expect(offlineLine).toBeHidden()
    await expect(messageRow(reopened, body).locator('.bubble')).toContainText(body)
  } finally {
    await context.setOffline(false)
    await reopened.close()
  }
})

test('leave the circle', async ({ page, circle }) => {
  const leaver = await circle.addMember('Leaver')
  await enterRoom(page, circle, leaver.token)
  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await visibleSheet(page).getByRole('button', { name: 'Leave the circle' }).click()
  await expect(page.locator('.gate')).toBeVisible()
  await expect(page.locator('#gate-name')).toBeVisible()
  await expect(page.locator('.toast').filter({ hasText: 'You left the circle.' }).first()).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('orbit.token'))).toBeNull()
  circle.markLeft(leaver.me.id)

  const gone = await request('GET', '/api/me', { token: leaver.token })
  expect(gone.status).toBe(401)
  const boot = await request('GET', '/api/boot', { token: circle.owner.token })
  expect(boot.status).toBe(200)
  expect(boot.data.members.some((m) => m.id === leaver.me.id)).toBe(false)
})

test('toasts stay short, above the composer and at most two', async ({ page, circle }) => {
  const body = `Toast stack ${Date.now()}`
  await circle.seedMessage(body)
  await enterRoom(page, circle)
  const row = messageRow(page, body)
  await expect(row).toBeVisible()
  await row.click({ button: 'right' })
  const menu = page.locator('.menu[role="menu"]')
  await expect(menu).toBeVisible()
  // Fire four toasts in one tick from the Copy text action.
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('.menu[role="menu"] button')].find((b) => b.textContent?.trim() === 'Copy text')
    for (let i = 0; i < 4; i++) button.click()
  })
  const toasts = page.locator('.toast')
  await expect(toasts).toHaveCount(2)
  for (const text of await toasts.allTextContents()) expect(text.length).toBeLessThanOrEqual(48)
  const looks = await toasts.evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = getComputedStyle(node)
      return `${style.backgroundColor}|${style.color}|${style.fontSize}|${style.borderRadius}|${style.padding}`
    }),
  )
  expect(new Set(looks).size).toBe(1)
  const bottoms = await toasts.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().bottom))
  const composer = await page.locator('.composer').boundingBox()
  const dock = await page.locator('.dock').boundingBox()
  for (const bottom of bottoms) {
    expect(bottom).toBeGreaterThan(0)
    expect(bottom).toBeLessThanOrEqual(composer.y)
    expect(bottom).toBeLessThanOrEqual(dock.y)
  }
})

test('notification taps open the right target', async ({ page, circle }) => {
  await enterRoom(page, circle)
  // Send the same message the service worker posts on a notification click.
  const tap = (type, url) =>
    page.evaluate(
      ([kind, href]) => {
        navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: kind, url: href } }))
      },
      [type, url],
    )
  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await tap('orbit:open', `${BASE}/`)
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.stage')).toBeVisible()

  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await tap('orbit:open', `${BASE}/?view=play`)
  await expect(visibleSheet(page).locator('h2')).toHaveText('A little orbit')
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)

  await tap('orbit:open', `${BASE}/?where=1`)
  await expect(page.locator('.where')).toHaveClass(/glow/)
  await expect(page.locator('.sheet')).toHaveCount(0)

  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await tap('orbit:reply', `${BASE}/`)
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.composer textarea')).toBeFocused()
})

test('admin dashboard sets the circle colour and members can override', async ({ page, circle, browser }) => {
  const ava = await circle.addMember('Ava')
  await enterRoom(page, circle)
  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await visibleSheet(page).getByRole('button', { name: 'Admin dashboard' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Admin dashboard')
  await expect(visibleSheet(page).getByText('No changes yet.')).toBeVisible()
  await expect(visibleSheet(page).getByText('Circle colour: Midnight. Members can override.')).toBeVisible()
  await visibleSheet(page).getByRole('button', { name: 'Dawn atmosphere' }).click()
  await expect(page.locator('.toast').filter({ hasText: 'Circle colour saved.' })).toBeVisible()
  await expect(visibleSheet(page).getByText('Circle colour: Dawn. Members can override.')).toBeVisible()
  await expect(visibleSheet(page).locator('.privacy-list li').first()).toContainText('Colour: Dawn · E2E Owner ·')
  await expect(page.locator('html')).toHaveAttribute('data-atmos', 'dawn')
  const boot = await request('GET', '/api/boot', { token: circle.owner.token })
  expect(boot.data?.circle?.atmo).toBe('dawn')

  // The admin device can still pick its own Atmosphere and return to the circle scheme.
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await openView(page, 'settings')
  await expect(visibleSheet(page).getByText('Circle colour: Dawn.')).toBeVisible()
  await visibleSheet(page).getByRole('button', { name: 'Tide atmosphere' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-atmos', 'tide')
  await expect(visibleSheet(page).getByText('Your pick. Circle: Dawn.')).toBeVisible()
  await visibleSheet(page).getByRole('button', { name: 'Use circle' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-atmos', 'dawn')
  await expect(visibleSheet(page).getByText('Circle colour: Dawn.')).toBeVisible()
  await expect(visibleSheet(page).getByRole('button', { name: 'Use circle' })).toBeHidden()

  // A member sees no admin entry, gets 403, follows the circle colour and can override it.
  const ctx = await browser.newContext()
  const memberPage = await ctx.newPage()
  try {
    const denied = await request('GET', '/api/admin', { token: ava.token })
    expect(denied.status).toBe(403)
    await enterRoom(memberPage, circle, ava.token)
    await expect(memberPage.locator('html')).toHaveAttribute('data-atmos', 'dawn')
    await openView(memberPage, 'settings')
    await expect(visibleSheet(memberPage).locator('h2')).toHaveText('Settings')
    await expect(visibleSheet(memberPage).getByRole('button', { name: 'Admin dashboard' })).toHaveCount(0)
    await expect(visibleSheet(memberPage).getByText('Circle colour: Dawn.')).toBeVisible()
    await visibleSheet(memberPage).getByRole('button', { name: 'Grove atmosphere' }).click()
    await expect(memberPage.locator('html')).toHaveAttribute('data-atmos', 'grove')
    await expect(visibleSheet(memberPage).getByText('Your pick. Circle: Dawn.')).toBeVisible()
  } finally {
    await ctx.close()
  }
})

test('device checkup cards ask consent and show admin and own cards', async ({ page, circle, browser }) => {
  const ava = await circle.addMember('Ava')
  await enterRoom(page, circle)
  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  const ckSwitch = visibleSheet(page).getByRole('switch', { name: 'Device checkup' })
  await expect(ckSwitch).not.toBeChecked()
  await expect(visibleSheet(page).getByText('Off. Not shared.')).toBeVisible()

  // Own card while sharing is off: local fields show, note says only you can see it.
  await visibleSheet(page).getByRole('button', { name: 'Device checkup' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Device checkup')
  await expect(visibleSheet(page).locator('.device-row')).toContainText('E2E Owner')
  await expect(visibleSheet(page).locator('.device-row')).toContainText('App version: 0.9.0')
  await expect(visibleSheet(page).getByText('Off. Only you can see this card.')).toBeVisible()
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)

  // Turning sharing on asks consent and posts the card once agreed.
  await openView(page, 'settings')
  const ckSwitchOn = visibleSheet(page).getByRole('switch', { name: 'Device checkup' })
  await ckSwitchOn.click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Share device checkup?')
  const ownerPost = page.waitForResponse(
    (res) => res.url() === BASE + '/api/checkup' && res.request().method() === 'POST',
  )
  await visibleSheet(page).getByRole('button', { name: 'Agree and turn on' }).click()
  expect((await ownerPost).status()).toBe(200)
  await expect(ckSwitchOn).toBeChecked()
  await expect(visibleSheet(page).getByText('On. Shared with the circle.')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('orbit.checkup'))).toBe('on')

  // Admin dashboard lists active members' cards; Ava has not shared yet.
  await visibleSheet(page).getByRole('button', { name: 'Admin dashboard' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Admin dashboard')
  await expect(visibleSheet(page).locator('.device-row').filter({ hasText: 'E2E Owner' })).toContainText('App version: 0.9.0')
  await expect(visibleSheet(page).locator('.device-row').filter({ hasText: 'Ava' })).toContainText('Not shared.')

  // A member has no admin entry, sees only their own card, and can share after consent.
  const ctx = await browser.newContext()
  const memberPage = await ctx.newPage()
  try {
    await enterRoom(memberPage, circle, ava.token)
    await openView(memberPage, 'settings')
    await expect(visibleSheet(memberPage).locator('h2')).toHaveText('Settings')
    await expect(visibleSheet(memberPage).getByRole('button', { name: 'Admin dashboard' })).toHaveCount(0)
    const avaSwitch = visibleSheet(memberPage).getByRole('switch', { name: 'Device checkup' })
    await expect(avaSwitch).not.toBeChecked()
    await visibleSheet(memberPage).getByRole('button', { name: 'Device checkup' }).click()
    await expect(visibleSheet(memberPage).getByText('Off. Only you can see this card.')).toBeVisible()
    await expect(visibleSheet(memberPage).locator('.device-row')).toContainText('Ava')
    await expect(visibleSheet(memberPage).locator('.device-row')).toContainText('App version: 0.9.0')
    await visibleSheet(memberPage).locator('.close').click()
    await expect(memberPage.locator('.sheet')).toHaveCount(0)
    expect((await request('GET', '/api/checkup', { token: ava.token })).data.cards).toEqual([])

    await openView(memberPage, 'settings')
    const avaSwitchOn = visibleSheet(memberPage).getByRole('switch', { name: 'Device checkup' })
    await avaSwitchOn.click()
    await expect(visibleSheet(memberPage).locator('h2')).toHaveText('Share device checkup?')
    const avaPost = memberPage.waitForResponse(
      (res) => res.url() === BASE + '/api/checkup' && res.request().method() === 'POST',
    )
    await visibleSheet(memberPage).getByRole('button', { name: 'Agree and turn on' }).click()
    expect((await avaPost).status()).toBe(200)
    await expect(visibleSheet(memberPage).getByText('On. Shared with the circle.')).toBeVisible()
    const shared = await request('GET', '/api/checkup', { token: ava.token })
    expect(shared.data.cards.length).toBe(1)
    expect(shared.data.cards[0].id).toBe(ava.me.id)
    const adminCards = await request('GET', '/api/checkup', { token: circle.owner.token })
    expect(adminCards.data.cards.length).toBe(2)
    expect(adminCards.data.cards.map((c) => c.name).sort()).toEqual(['Ava', 'E2E Owner'])

    // Reopen the owner dashboard to load Ava's shared card.
    await visibleSheet(page).locator('.close').click()
    await expect(page.locator('.sheet')).toHaveCount(0)
    await openView(page, 'settings')
    await visibleSheet(page).getByRole('button', { name: 'Admin dashboard' }).click()
    await expect(visibleSheet(page).locator('h2')).toHaveText('Admin dashboard')
    await expect(visibleSheet(page).locator('.device-row').filter({ hasText: 'Ava' })).toContainText('App version: 0.9.0')
    await expect(visibleSheet(page).locator('.device-row').filter({ hasText: 'E2E Owner' })).toContainText('App version: 0.9.0')

    // Turning sharing off deletes Ava's server card, and the dashboard shows Not shared.
    await avaSwitchOn.click()
    await expect(visibleSheet(memberPage).getByText('Off. Not shared.')).toBeVisible()
    await expect
      .poll(async () => (await request('GET', '/api/checkup', { token: ava.token })).data.cards.length)
      .toBe(0)
    const adminAfterOff = await request('GET', '/api/checkup', { token: circle.owner.token })
    expect(adminAfterOff.data.cards.length).toBe(1)
    expect(adminAfterOff.data.cards.some((c) => c.id === ava.me.id)).toBe(false)
    await visibleSheet(page).locator('.close').click()
    await expect(page.locator('.sheet')).toHaveCount(0)
    await openView(page, 'settings')
    await visibleSheet(page).getByRole('button', { name: 'Admin dashboard' }).click()
    await expect(visibleSheet(page).locator('.device-row').filter({ hasText: 'Ava' })).toContainText('Not shared.')

    // Ava can still read her own local card while sharing is off; Settings is still open.
    await expect(visibleSheet(memberPage).locator('h2')).toHaveText('Settings')
    await visibleSheet(memberPage).getByRole('button', { name: 'Device checkup' }).click()
    await expect(visibleSheet(memberPage).locator('.device-row')).toContainText('App version: 0.9.0')
    await expect(visibleSheet(memberPage).getByText('Off. Only you can see this card.')).toBeVisible()
  } finally {
    await ctx.close()
  }
})

test('locate cards list shared spots with labels and turn off', async ({ page, circle }) => {
  // Deterministic geolocation for every browser.
  await page.addInitScript(() => {
    const pos = { coords: { latitude: 52.3676, longitude: 4.9041, accuracy: 20 }, timestamp: Date.now() }
    const geo = {
      watchPosition(ok) {
        setTimeout(() => ok(pos), 20)
        return 1
      },
      clearWatch() {},
      getCurrentPosition(ok) {
        setTimeout(() => ok(pos), 20)
      },
    }
    Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true })
  })
  const ava = await circle.addMember('Ava')
  await enterRoom(page, circle)

  // Sharing off: Locate shows the off state and no spot cards.
  await page.locator('.where').getByRole('button', { name: 'Locate' }).click()
  await expect(visibleSheet(page).locator('h2')).toHaveText('Locate')
  await expect(visibleSheet(page).getByText('Sharing is off.')).toBeVisible()
  await expect(visibleSheet(page).locator('.spot-card')).toHaveCount(0)

  // Start sharing from Locate; the stub fix posts the owner's spot.
  const ownPost = page.waitForResponse((res) => res.url() === BASE + '/api/place' && res.request().method() === 'POST')
  const ownRefresh = page.waitForResponse((res) => res.url() === BASE + '/api/me' && res.request().method() === 'GET')
  await visibleSheet(page).getByRole('button', { name: 'Share my spot' }).click()
  expect((await ownPost).status()).toBe(200)
  await ownRefresh
  await expect(page.locator('.sheet')).toHaveCount(0)

  await page.locator('.where').getByRole('button', { name: 'Locate' }).click()
  await expect(visibleSheet(page).locator('.spot-card')).toHaveCount(1)
  const ownCard = visibleSheet(page).locator('.spot-card').first()
  await expect(ownCard).toContainText('Shared spot')
  await expect(ownCard).toContainText('Person: You')
  await expect(ownCard).toContainText('Updated')
  await expect(ownCard.locator('a')).toHaveAttribute('href', /destination=52\.36/)

  // Name the owner's spot; the card and the server both keep the label.
  await visibleSheet(page).getByLabel('Spot label').fill('Corner cafe')
  const savePost = page.waitForResponse((res) => res.url() === BASE + '/api/place' && res.request().method() === 'POST')
  await visibleSheet(page).getByRole('button', { name: 'Save' }).click()
  expect((await savePost).status()).toBe(200)
  await expect(visibleSheet(page).locator('.spot-card').filter({ hasText: 'Corner cafe' })).toContainText('Person: You')
  const savedMe = await request('GET', '/api/me', { token: circle.owner.token })
  expect(savedMe.data.me.place.label).toBe('Corner cafe')

  // A newer spot from Ava appears first; cards order newest first.
  const avaSeen = page.waitForResponse(async (res) => {
    if (res.url() !== BASE + '/api/me' || res.request().method() !== 'GET') return false
    const body = await res.json().catch(() => null)
    return body?.members?.find((m) => m.id === ava.me.id)?.place?.label === 'Park bench'
  })
  await request('POST', '/api/place', { token: ava.token, body: { lat: 52.36, lng: 4.9, label: 'Park bench' } })
  await avaSeen
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await page.locator('.where').getByRole('button', { name: 'Locate' }).click()
  const cards = visibleSheet(page).locator('.spot-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(0)).toContainText('Park bench')
  await expect(cards.nth(0)).toContainText('Person: Ava')
  await expect(cards.nth(0).locator('a')).toHaveAttribute('href', /destination=52\.36,4\.9/)
  await expect(cards.nth(1)).toContainText('Corner cafe')
  await expect(cards.nth(1)).toContainText('Person: You')

  // Turning sharing off hides every spot and clears the server copy.
  await visibleSheet(page).locator('.close').click()
  const ownDel = page.waitForResponse((res) => res.url() === BASE + '/api/place' && res.request().method() === 'DELETE')
  await page.locator('.where').getByRole('button', { name: 'Sharing my spot' }).click()
  expect((await ownDel).status()).toBe(200)
  await page.locator('.where').getByRole('button', { name: 'Locate' }).click()
  await expect(visibleSheet(page).getByText('Sharing is off.')).toBeVisible()
  await expect(visibleSheet(page).locator('.spot-card')).toHaveCount(0)
})

test('failed photo upload keeps file and caption for offline retry', async ({ page, context, circle }) => {
  // Fail the first media upload in the page itself so the test works when the
  // service worker sits in front of the network (WebKit).
  await page.addInitScript(() => {
    const realFetch = window.fetch.bind(window)
    let fail = true
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (fail && url.includes('/api/media')) {
        fail = false
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return realFetch(input, init)
    }
  })
  await enterRoom(page, circle)
  const caption = `Retry me ${Date.now()}`
  await page.locator('.composer textarea').fill(caption)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.cbtn[aria-label="Add photo"]').click()
  await (await chooser).setFiles(photoFixture)
  const row = page.locator('.msg.own').filter({ hasText: caption }).last()
  const bubble = row.locator('.bubble.photo')
  await expect(bubble).toBeVisible({ timeout: 15_000 })
  await expect(row.locator('.meta-line')).toContainText('Upload failed')
  await expect(bubble.locator('.cap')).toHaveText(caption)
  await expect(bubble.locator('img')).toHaveAttribute('src', /^blob:/)
  await expect(bubble.getByRole('button', { name: 'Retry' })).toBeVisible()

  // The failed upload survives closing a sheet.
  await openView(page, 'settings')
  await expect(visibleSheet(page).locator('h2')).toHaveText('Settings')
  await visibleSheet(page).locator('.close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(bubble.locator('.cap')).toHaveText(caption)
  await expect(bubble.locator('img')).toHaveAttribute('src', /^blob:/)
  await expect(bubble.getByRole('button', { name: 'Retry' })).toBeVisible()

  // Offline Retry keeps the failed bubble; online Retry uploads it once.
  await context.setOffline(true)
  await expect(page.locator('.offline-line')).toBeVisible()
  await bubble.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.toast').filter({ hasText: 'Offline. Try later.' })).toBeVisible()
  await expect(row.locator('.meta-line')).toContainText('Upload failed')
  await context.setOffline(false)
  await expect(page.locator('.offline-line')).toBeHidden()
  const posted = page.waitForResponse((res) => res.url() === BASE + '/api/messages' && res.request().method() === 'POST')
  await bubble.getByRole('button', { name: 'Retry' }).click()
  expect((await posted).status()).toBe(200)
  await expect(bubble.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  await expect(row.locator('.meta-line')).not.toContainText('Upload failed')
  await expect(bubble.locator('.cap')).toHaveText(caption)
  await expect(bubble.locator('img')).toHaveAttribute('src', /\/api\/t\/m\//)
  const history = await request('GET', '/api/messages?limit=50', { token: circle.owner.token })
  expect(history.data.messages.some((m) => m.kind === 'photo' && m.body === caption)).toBe(true)
})

test('offline text survives reload and sends once on reconnect', async ({ page, context, circle }) => {
  // Fail the first POST in the page so WebKit service-worker routing cannot hide it.
  await page.addInitScript(() => {
    const realFetch = window.fetch.bind(window)
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
      if (method === 'POST' && url.includes('/api/messages') && !sessionStorage.getItem('orbit.test.failMsg')) {
        sessionStorage.setItem('orbit.test.failMsg', '1')
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'server_error' }), {
            status: 500,
            headers: { 'content-type': 'application/json' },
          }),
        )
      }
      return realFetch(input, init)
    }
  })
  await enterRoom(page, circle)

  // A failed send has a clear state and Retry; Retry sends it once.
  const failText = `Fail once ${Date.now()}`
  await page.locator('.composer textarea').fill(failText)
  await page.locator('.composer .cbtn.send').click()
  const sendError = page.locator('.send-error')
  await expect(sendError).toBeVisible()
  await expect(sendError.getByRole('button', { name: 'Retry' })).toBeVisible()
  await expect(page.locator('.composer textarea')).toHaveValue(failText)
  const retried = page.waitForResponse((res) => res.url() === BASE + '/api/messages' && res.request().method() === 'POST')
  await sendError.getByRole('button', { name: 'Retry' }).click()
  expect((await retried).status()).toBe(200)
  await expect(sendError).toBeHidden()
  const failedRow = messageRow(page, failText)
  await expect(failedRow.locator('.bubble')).toContainText(failText)
  await expect(failedRow.locator('.meta-line')).not.toContainText('sending…')
  await expect(page.locator('.composer textarea')).toHaveValue('')

  // Offline send waits in the transcript, survives reload and sends once.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orbit.snap.v1') || '')).toContain(failText)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker?.controller), { timeout: 15_000 }).toBe(true)
  await context.setOffline(true)
  await expect(page.locator('.offline-line')).toBeVisible()
  const queued = `Queue me ${Date.now()}`
  await page.locator('.composer textarea').fill(queued)
  const send = page.locator('.composer .cbtn.send')
  await expect(send).toBeEnabled()
  await send.click()
  const pending = page.locator('.msg.own').filter({ hasText: queued }).last()
  await expect(pending.locator('.meta-line')).toContainText('sending…')
  const key = await pending.getAttribute('data-key')
  expect(key).toBeTruthy()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orbit.snap.v1') || '')).toContain(queued)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('.stage')).toBeVisible({ timeout: 15_000 })
  const restored = page.locator('.msg.own').filter({ hasText: queued }).last()
  await expect(restored.locator('.bubble')).toContainText(queued)
  await expect(restored.locator('.meta-line')).toContainText('sending…')
  await expect(restored).toHaveAttribute('data-key', key)

  const posted = page.waitForResponse((res) => res.url() === BASE + '/api/messages' && res.request().method() === 'POST')
  await context.setOffline(false)
  expect((await posted).status()).toBe(200)
  const sentRow = page.locator('.msg.own').filter({ hasText: queued }).last()
  await expect(sentRow.locator('.meta-line')).not.toContainText('sending…')
  const history = await request('GET', '/api/messages?limit=50', { token: circle.owner.token })
  const sent = history.data.messages.filter((m) => m.kind === 'text' && m.body === queued)
  expect(sent).toHaveLength(1)
  expect(sent[0].clientId).toBe(key)
  // The same clientId returns the same row, never a duplicate.
  const again = await request('POST', '/api/messages', { token: circle.owner.token, body: { kind: 'text', body: queued, clientId: key } })
  expect(again.status).toBe(200)
  expect(again.data.message.id).toBe(sent[0].id)
  const after = await request('GET', '/api/messages?limit=50', { token: circle.owner.token })
  expect(after.data.messages.filter((m) => m.kind === 'text' && m.body === queued)).toHaveLength(1)
})

test('admin backup screens fit a phone and show clear saved-copy and restore wording', async ({ page, circle }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enterRoom(page, circle)

  // Settings switches fit at phone width and headings have space above them.
  await openView(page, 'settings')
  const settings = visibleSheet(page)
  const switches = settings.getByRole('switch')
  await expect(switches.first()).toBeVisible()
  const boxes = await switches.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect()
      return { left: r.left, right: r.right, width: r.width }
    }),
  )
  expect(boxes.length).toBeGreaterThanOrEqual(2)
  for (const b of boxes) {
    expect(b.left).toBeGreaterThanOrEqual(0)
    expect(b.right).toBeLessThanOrEqual(390)
    expect(b.width).toBeLessThanOrEqual(54)
  }
  const gap = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.sheet .row.mt14')].find((r) => r.textContent.includes('Admin dashboard'))
    const label = [...document.querySelectorAll('.sheet .field > label')].find((l) => l.textContent === 'This device')
    return label.getBoundingClientRect().top - row.getBoundingClientRect().bottom
  })
  expect(gap).toBeGreaterThanOrEqual(8)

  // The Admin empty state explains how copies are made; a colour change refreshes the list.
  await settings.getByRole('button', { name: 'Admin dashboard' }).click()
  const admin = visibleSheet(page)
  await expect(admin.locator('h2')).toHaveText('Admin dashboard')
  await expect(
    admin.getByText('No saved copies yet. A copy is saved before a restore, rollback, colour change or Delete my data.'),
  ).toBeVisible()
  await admin.getByRole('button', { name: 'Dawn atmosphere' }).click()
  await expect(admin.locator('.privacy-list li').first()).toContainText('Colour: Dawn · E2E Owner ·')
  await expect(admin.getByText(/Settings · Colour: Midnight to Dawn ·/)).toBeVisible()
  for (const [button, name] of [
    ['Grove atmosphere', 'Grove'],
    ['Tide atmosphere', 'Tide'],
    ['Midnight atmosphere', 'Midnight'],
  ]) {
    await admin.getByRole('button', { name: button }).click()
    await expect(admin.getByText(`Circle colour: ${name}. Members can override.`)).toBeVisible()
  }
  await expect(admin.locator('.copy-row')).toHaveCount(4)
  const layout = await page.evaluate(() => {
    const sheet = document.querySelector('.sheet')
    return {
      docW: document.documentElement.scrollWidth,
      rows: [...sheet.querySelectorAll('.copy-row')].map((row) => {
        const label = row.querySelector('span').getBoundingClientRect()
        const btn = row.querySelector('button').getBoundingClientRect()
        return {
          top: row.getBoundingClientRect().top,
          bottom: row.getBoundingClientRect().bottom,
          labelRight: label.right,
          btnLeft: btn.left,
          btnRight: btn.right,
          btnWidth: btn.width,
        }
      }),
    }
  })
  expect(layout.docW).toBeLessThanOrEqual(390)
  for (const row of layout.rows) {
    expect(row.btnWidth).toBeLessThanOrEqual(100)
    expect(row.labelRight).toBeLessThanOrEqual(row.btnLeft)
    expect(row.btnRight).toBeLessThanOrEqual(390)
  }
  for (let i = 1; i < layout.rows.length; i++) {
    expect(layout.rows[i].top - layout.rows[i - 1].bottom).toBeGreaterThanOrEqual(4)
  }

  // A restore into a non-empty circle explains the refusal in plain words.
  await circle.seedMessage('phone restore check')
  const backup = await fetch(BASE + '/api/backup', { headers: { authorization: `Bearer ${circle.owner.token}` } })
  expect(backup.status).toBe(200)
  const backupBytes = Buffer.from(await backup.arrayBuffer())
  page.removeAllListeners('dialog')
  let restoreDialog = ''
  page.once('dialog', (dialog) => {
    restoreDialog = dialog.message()
    void dialog.accept()
  })
  const chooser = page.waitForEvent('filechooser')
  await admin.getByRole('button', { name: 'Restore backup' }).click()
  await (await chooser).setFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: backupBytes })
  await expect(
    page.locator('.toast').filter({ hasText: 'Circle is not empty. Use an empty circle.' }),
  ).toBeVisible()
  expect(restoreDialog).toBe(
    'Restore this backup? This replaces messages, moments and media. It only works in an empty circle.',
  )
})

test('delete my data and invite wording name the whole action', async ({ page, circle }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enterRoom(page, circle)
  await openView(page, 'settings')
  const settings = visibleSheet(page)
  const deleteBtn = settings.getByRole('button', { name: 'Delete my data' })
  await deleteBtn.scrollIntoViewIfNeeded()
  page.removeAllListeners('dialog')
  let deleteDialog = ''
  page.once('dialog', (dialog) => {
    deleteDialog = dialog.message()
    void dialog.accept()
  })
  await deleteBtn.click()
  await expect(page.locator('.toast').filter({ hasText: 'Your data is deleted.' })).toBeVisible()
  expect(deleteDialog).toBe(
    'Delete all your messages, photos, voice notes and moments? This cannot be undone.',
  )
  await settings.locator('.close').click()
  await openView(page, 'people')
  await expect(visibleSheet(page).getByText('Links last 24 hours or work once.')).toBeVisible()
})
