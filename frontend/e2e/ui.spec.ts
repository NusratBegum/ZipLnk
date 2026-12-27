import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test'
import { API, WEB } from '../playwright.config'
import { as, newUser, tokenFor, uid } from './clerk'

// Runs in two projects: desktop (1440×900) and mobile (Pixel 7 emulation, touch).
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 640

// Every test fails on any console error or uncaught exception. Expected 4xx responses that a test
// provokes on purpose (alias conflict, invalid URL) are the only allowed messages.
const EXPECTED = /Failed to load resource: the server responded with a status of (409|422)/
// Each test is its own person, signed in unless it says otherwise. Clerk itself is replaced (e2e/clerk-stub.tsx).
const test = base.extend<{ consoleErrors: string[]; signedIn: boolean; user: string }>({
  signedIn: [true, { option: true }],
  user: [
    async ({ page, signedIn }, use) => {
      const user = newUser()
      await page.addInitScript(([visitor, signedIn]) => {
        window.clerkTest = visitor
        if (signedIn) sessionStorage.setItem('signed-in', '1')
      }, [{ user, token: tokenFor(user) }, signedIn] as const)
      await use(user)
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => { if (m.type() === 'error' && !EXPECTED.test(m.text())) errors.push(m.text()) })
      await use(errors)
      expect(errors, 'console errors').toEqual([])
    },
    { auto: true },
  ],
})

// Everything is readable without scrolling first: sections once stayed blank until they were scrolled to.
async function expectNothingHidden(page: Page) {
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main :is(h1, h2, p, li, pre, table, figure)')]
      .filter((e) => e.offsetParent && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((e) => (e.textContent ?? '').trim().slice(0, 40)),
  ), 'content invisible before scrolling').toEqual([])
}

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
}

async function expectTouchTargets(page: Page) {
  if (!isMobile(page)) return
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('a, button, [role=tab], input')]
      // A visually hidden radio is tapped through its label, so measure the label.
      .map((e) => [e, (e.closest('label') ?? e).getBoundingClientRect().height] as const)
      .filter(([e, h]) => e.offsetParent && !e.closest('[inert], footer') && h < 44)
      .map(([e, h]) => `${(e.getAttribute('aria-label') ?? e.textContent ?? e.id).trim().slice(0, 24)}: ${Math.round(h)}px`),
  )
  expect(small, 'interactive elements under 44px on mobile').toEqual([])
}

// ---------------- landing ----------------

test('home: hero demo plays once, nothing hidden, layout holds', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/ZipLnk/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Short links\s*that report back\./)
  await expectNothingHidden(page)
  // The demo types a URL into the empty hero field and ends on three clicks…
  const hero = page.locator('main section').first()
  const demo = page.locator('[data-demo]')
  const first = await demo.textContent()
  const productTop = () => page.locator('#product').evaluate((e) => e.getBoundingClientRect().top + scrollY)
  const top = await productTop()
  await expect.poll(() => demo.textContent(), { timeout: 4000 }).not.toBe(first)
  await expect(hero).toContainText('3 clicks', { timeout: 6000 })
  // …without ever moving the page below it, and steps aside as soon as the field is used.
  expect(await productTop()).toBe(top)
  await hero.getByLabel('Long URL').focus()
  await expect(demo).toBeHidden()
  // The bar stays inside its panel (a content-sized grid column once pushed it past the edge on phones).
  const spill = await hero.evaluate((el) => el.querySelector('form')!.getBoundingClientRect().right - el.getBoundingClientRect().right)
  expect(spill).toBeLessThan(0)
  for (const id of ['product', 'how', 'api']) await expect(page.locator(`#${id} h2`)).toBeVisible()
  await expect(page.getByRole('figure')).toContainText('302 Found')
  await expectNoHorizontalScroll(page)
  await expectTouchTargets(page)
})

test('home: hero is a real form, and reduced motion shows the finished demo', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const hero = page.locator('main section').first()
  await expect(hero).toContainText('3 clicks', { timeout: 1000 })
  await hero.getByLabel('Long URL').fill('https://example.com/from-hero')
  await hero.getByRole('button', { name: 'Shorten' }).click()
  await expect(page).toHaveURL(/\/app\?url=/)
  await expect(page.getByLabel('Long URL')).toHaveValue('https://example.com/from-hero')
})

test('home: navigation reaches each section (mobile menu opens, closes on Esc)', async ({ page }) => {
  await page.goto('/')
  if (isMobile(page)) {
    const toggle = page.getByRole('button', { name: 'Open menu' })
    await toggle.click()
    await expect(page.locator('#mobile-menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#mobile-menu')).toBeHidden()
    await expect(toggle).toBeFocused()
    await toggle.click()
    await page.locator('#mobile-menu').getByRole('link', { name: 'API' }).click()
    await expect(page.locator('#mobile-menu')).toBeHidden()
  } else {
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'API' }).click()
  }
  await expect(page).toHaveURL(/#api$/)
  await expect(page.locator('#api h2')).toBeInViewport()
})

test('home: code samples switch tabs and copy', async ({ page }) => {
  await page.goto('/#api')
  const samples = page.locator('#api')
  await samples.getByRole('tab', { name: 'fetch' }).first().click()
  await expect(samples.getByRole('tab', { name: 'fetch' }).first()).toHaveAttribute('aria-selected', 'true')
  await expect(samples.locator('pre:visible').first()).toContainText('await fetch(')
  await samples.getByRole('button', { name: 'Copy fetch sample' }).click()
  await expect(samples.getByText('Copied!').first()).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`${API}/api/v1/shorten`)
})

test('theme toggle switches and persists across reloads', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const html = page.locator('html')
  await expect(html).not.toHaveClass(/dark/)
  if (isMobile(page)) await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(html).toHaveClass(/dark/)
  await page.reload()
  await expect(html).toHaveClass(/dark/)
  // The page colour is painted on <html> (and the page wrapper), not <body>.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(11, 9, 41)')
})

// ---------------- app ----------------

test('app: shorten through the UI, copy, and watch a real click arrive live', async ({ page, request, user }, info) => {
  await page.goto('/app')
  const target = `example.com/ui/${info.project.name}/${uid()}`
  const input = page.getByLabel('Long URL')
  await input.fill(target)
  const [req, res] = await Promise.all([
    page.waitForRequest((r) => r.url() === `${API}/api/v1/shorten` && r.method() === 'POST'),
    page.waitForResponse((r) => r.url() === `${API}/api/v1/shorten` && r.request().method() === 'POST'),
    input.press('Enter'),
  ])
  expect(req.postDataJSON()).toEqual({ long_url: `https://${target}` }) // bare domain got https://
  expect(res.status()).toBe(201)
  const link = await res.json()

  const tray = page.locator('form').getByRole('link', { name: link.short_url.replace(/^https?:\/\//, '') })
  await expect(tray).toBeVisible()
  await expect(input).toHaveValue('')
  const row = page.locator('main li').filter({ hasText: `/${link.short_code}` })
  await expect(row).toBeVisible()
  await expect(row).toContainText('No clicks yet')

  await row.getByRole('button', { name: /^Copy / }).click()
  await expect(row.getByText('Copied!')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link.short_url)
  await expect(row.getByText('Copied!')).toBeHidden({ timeout: 3000 }) // resets after 1.5s

  // Someone opens the short link: the dashboard picks it up on its next poll, no reload.
  const hop = await request.get(link.short_url, { maxRedirects: 0 })
  expect(hop.status()).toBe(302)
  await expect(row).toContainText('1 click', { timeout: 9000 })

  // The link belongs to the account, so a reload brings it back.
  const { items } = await (await request.get(`${API}/api/v1/links`, { headers: as(user) })).json()
  expect(items.map((i: { short_code: string }) => i.short_code)).toEqual([link.short_code])
  await page.reload()
  await expect(page.locator('main li').filter({ hasText: `/${link.short_code}` })).toContainText('1 click')
  await expectNoHorizontalScroll(page)
  await expectTouchTargets(page)
})

test('app: alias conflict and invalid URL show inline, accessible errors', async ({ page, request }, info) => {
  const alias = `${info.project.name.slice(0, 3)}-${uid()}`
  await request.post(`${API}/api/v1/shorten`, { headers: as(newUser()), data: { long_url: 'https://example.com', custom_alias: alias } })
  await page.goto('/app')
  await page.getByLabel('Long URL').fill('https://example.com/taken')
  await page.getByRole('button', { name: 'Link options' }).click()
  await expect(page.getByRole('button', { name: 'Link options' })).toHaveAttribute('aria-expanded', 'true')
  const aliasInput = page.getByLabel(/Custom alias \(/)
  await aliasInput.fill(alias)
  await aliasInput.press('Enter')
  await expect(page.getByText(`Alias '${alias}' is already taken`)).toBeVisible()
  await expect(aliasInput).toHaveAttribute('aria-invalid', 'true')
  await expect(aliasInput).toBeFocused()

  await page.getByLabel('Long URL').fill('javascript:alert(1)')
  await aliasInput.fill('')
  await page.getByLabel('Long URL').press('Enter')
  await expect(page.getByLabel('Long URL')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('form p.text-error')).toBeVisible()
})

test('app: expiry option, details sheet with QR download, delete asks first', async ({ page, request }, info) => {
  await page.goto('/app')
  await page.getByLabel('Long URL').fill(`example.com/sheet/${info.project.name}/${uid()}`)
  await page.getByRole('button', { name: 'Link options' }).click()
  const week = page.getByRole('radio', { name: '7 days' })
  await week.locator('..').click() // the visible label, like a user
  await expect(week).toBeChecked()
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url() === `${API}/api/v1/shorten`),
    page.getByLabel('Long URL').press('Enter'),
  ])
  const link = await res.json()
  expect(Math.round((Date.parse(link.expires_at) - Date.now()) / 86_400_000)).toBe(7)

  // Tapping the row opens the sheet: QR, expiry, actions.
  await page.locator('main li').filter({ hasText: `/${link.short_code}` }).getByRole("button", { name: new RegExp(`^/${link.short_code}`) }).click()
  const sheet = page.getByRole('dialog', { name: `/${link.short_code}` })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('img', { name: /QR code for/ })).toBeVisible()
  await expect(sheet).toContainText('Expires in 7 days')
  const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Download QR' }).click()])
  expect(download.suggestedFilename()).toBe(`ziplnk-${link.short_code}.png`)
  await expectTouchTargets(page)

  // Delete asks first. Keeping it changes nothing and puts the focus back where it was.
  await sheet.getByRole('button', { name: 'Delete' }).click()
  const ask = page.getByRole('dialog', { name: `Delete /${link.short_code}?` })
  await expect(ask.getByRole('button', { name: 'Keep link' })).toBeFocused()
  await expectTouchTargets(page)
  await ask.getByRole('button', { name: 'Keep link' }).click()
  await expect(sheet.getByRole('button', { name: 'Delete' })).toBeFocused()
  expect((await request.get(link.short_url, { maxRedirects: 0 })).status()).toBe(302)

  await sheet.getByRole('button', { name: 'Delete' }).click()
  await ask.getByRole('button', { name: 'Delete link' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText('No links yet')).toBeVisible()
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(0) // nor does the arrow still offer the dead link
  expect((await request.get(link.short_url, { maxRedirects: 0 })).status()).toBe(404)
  await expectNoHorizontalScroll(page)
})

test('app: a link can be sent somewhere else, stopped and started again', async ({ page, request, user }) => {
  const made = await request.post(`${API}/api/v1/shorten`, { headers: as(user), data: { long_url: 'https://example.com/before', expires_in_days: 7 } })
  const { short_code: code, short_url, expires_at } = await made.json()
  const opens = async () => (await request.get(short_url, { maxRedirects: 0 })).headers()['location']
  const listed = async () => (await (await request.get(`${API}/api/v1/links`, { headers: as(user) })).json()).items[0]
  const row = page.locator('main li')
  const sheet = page.getByRole('dialog', { name: `/${code}`, exact: true })
  const form = page.getByRole('dialog', { name: `Edit /${code}` })
  const pick = (name: string) => form.getByRole('radio', { name, exact: true }).locator('..').click()
  const save = form.getByRole('button', { name: 'Save changes' })
  await page.goto('/app')
  await row.getByRole('button', { name: /^\// }).click()

  // Cancel changes nothing and puts the focus back.
  await sheet.getByRole('button', { name: 'Edit link' }).click()
  await expect(form.getByRole('heading')).toBeFocused()
  await expect(form.getByRole('radio', { name: '7 days left' })).toBeChecked()
  await expectTouchTargets(page)
  await expectNoHorizontalScroll(page)
  await form.getByLabel('Goes to').fill('https://example.com/never-saved')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(sheet.getByRole('button', { name: 'Edit link' })).toBeFocused()
  await expect(sheet).toContainText('https://example.com/before')

  // A typo is explained on the spot. Fixing it changes the address and leaves the expiry alone.
  await sheet.getByRole('button', { name: 'Edit link' }).click()
  await form.getByLabel('Goes to').fill('not a url')
  await save.click()
  await expect(form.getByRole('alert')).toContainText('doesn’t look like a web address')
  await expect(form.getByLabel('Goes to')).toBeFocused()
  await form.getByLabel('Goes to').fill('example.com/after')
  await form.getByLabel('Goes to').press('Enter')
  await expect(sheet).toContainText('https://example.com/after')
  expect(await opens()).toBe('https://example.com/after')
  expect(Date.parse((await listed()).expires_at)).toBe(Date.parse(expires_at))

  // Stop it, then start it again.
  await sheet.getByRole('button', { name: 'Edit link' }).click()
  await pick('Stop now')
  await expect(form).toContainText('Stops for everyone as soon as you save')
  await save.click()
  await expect(sheet).toContainText('Stopped')
  expect(await opens()).toBeUndefined()
  await expect(row).toContainText('Stopped')

  await sheet.getByRole('button', { name: 'Edit link' }).click()
  await expect(form.getByRole('radio', { name: 'Stopped' })).toBeChecked()
  await expect(form.getByRole('radio', { name: 'Stop now' })).toHaveCount(0)
  await pick('Never')
  await expect(form).toContainText('Starts working again as soon as you save')
  await save.click()
  await expect(sheet).toContainText('Never expires')
  expect(await opens()).toBe('https://example.com/after')
})

test('app: a failed edit says so and keeps what was typed', async ({ page, request, user, consoleErrors }) => {
  await request.post(`${API}/api/v1/shorten`, { headers: as(user), data: { long_url: 'https://example.com/keep' } })
  await page.goto('/app')
  await page.route(`${API}/api/v1/links/*`, (route) => (route.request().method() === 'PATCH' ? route.abort() : route.continue()))
  await page.locator('main li').getByRole('button', { name: /^\// }).click()
  await page.getByRole('button', { name: 'Edit link' }).click()
  await page.getByLabel('Goes to').fill('https://example.com/new')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('alert')).toContainText('Can’t reach ZipLnk')
  await expect(page.getByLabel('Goes to')).toHaveValue('https://example.com/new')
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  expect(consoleErrors.splice(0).every((e) => e.includes('ERR_FAILED'))).toBe(true)
})

test('app: a failed delete says so and keeps the link', async ({ page, request, user, consoleErrors }) => {
  await request.post(`${API}/api/v1/shorten`, { headers: as(user), data: { long_url: 'https://example.com/keep' } })
  await page.goto('/app')
  await page.route(`${API}/api/v1/links/*`, (route) => (route.request().method() === 'DELETE' ? route.abort() : route.continue()))
  await page.locator('main li').getByRole('button', { name: /^\// }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Delete link' }).click()
  await expect(page.getByRole('alert')).toContainText('Can’t reach ZipLnk')
  await page.getByRole('button', { name: 'Keep link' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('main li')).toHaveCount(1)
  expect(consoleErrors.splice(0).every((e) => e.includes('ERR_FAILED'))).toBe(true)
})

test('app: a session token that ran out is renewed without the person noticing', async ({ page, request, user, consoleErrors }) => {
  await request.post(`${API}/api/v1/shorten`, { headers: as(user), data: { long_url: 'https://example.com/renewed' } })
  await page.addInitScript((visitor) => { window.clerkTest = visitor }, { user, token: tokenFor(user, -30), fresh: tokenFor(user) })
  await page.goto('/app')
  await expect(page.locator('main li').filter({ hasText: 'example.com/renewed' })).toBeVisible()
  await expect(page.getByText(/Can’t reach/)).toHaveCount(0)
  expect(consoleErrors.splice(0).every((e) => e.includes('401'))).toBe(true) // the refused first tries
})

test('app: more than 100 links are offered, never cut off silently', async ({ page }) => {
  const all = Array.from({ length: 130 }, (_, i) => ({ short_code: `many-${i}`, short_url: `${API}/many-${i}`, long_url: `https://example.com/${i}`, click_count: 0, created_at: '2026-12-01T00:00:00Z', expires_at: null }))
  await page.route(`${API}/api/v1/links?*`, (route) => route.fulfill({ json: { items: all.slice(0, Number(new URL(route.request().url()).searchParams.get('limit'))) }, headers: { 'Access-Control-Allow-Origin': WEB } }))
  await page.goto('/app')
  await expect(page.locator('main li')).toHaveCount(100)
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(page.locator('main li')).toHaveCount(130)
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0)
})

test.describe('signed out', () => {
  test.use({ signedIn: false })

  test('app: asks to sign in, then carries on with the URL typed on the home page', async ({ page }) => {
    const target = `https://example.com/carry?a=1&b=${'x'.repeat(300)}`
    await page.goto('/')
    const hero = page.locator('main section').first()
    await hero.getByLabel('Long URL').fill(target)
    await hero.getByRole('button', { name: 'Shorten' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Sign in\s*to shorten\./)
    await expect(page.getByText(target)).toBeVisible()
    await expect(page.getByLabel('Long URL')).toHaveCount(0)
    await expectNoHorizontalScroll(page)
    await expectTouchTargets(page)
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await expect(page.getByLabel('Long URL')).toHaveValue(target)
  })

  test('app: says so when the sign-in form cannot load', async ({ page, user }) => {
    await page.addInitScript((visitor) => { window.clerkTest = visitor }, { user, token: '', down: true })
    await page.goto('/app')
    await expect(page.getByRole('alert')).toContainText('sign-in form didn’t load')
  })
})

test('app: landing CTA hands its URL to the app, "/" focuses the bar', async ({ page }) => {
  await page.goto('/')
  const cta = page.locator('form[action="/app"]').last()
  await cta.getByLabel('Long URL').fill('https://example.com/from-landing')
  await cta.getByRole('button', { name: /Shorten/ }).click()
  await expect(page).toHaveURL(/\/app\?url=/)
  await expect(page.getByLabel('Long URL')).toHaveValue('https://example.com/from-landing')
  if (!isMobile(page)) {
    await page.locator('h1').click()
    await page.keyboard.press('/')
    await expect(page.getByLabel('Long URL')).toBeFocused()
  }
})

// ---------------- statistics ----------------

const PHONE = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36'
const LAPTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'

/** A link of your own, opened on its statistics. `clicks` are [User-Agent, Referer] pairs made first. */
async function openStatistics(page: Page, request: APIRequestContext, user: string, clicks: Array<[string, string?]> = []) {
  const made = await request.post(`${API}/api/v1/shorten`, { headers: as(user), data: { long_url: 'https://example.com/counted' } })
  const { short_code: code, short_url } = await made.json()
  for (const [agent, referer] of clicks) {
    const hop = await request.get(short_url, { maxRedirects: 0, headers: { 'User-Agent': agent, ...(referer && { Referer: referer }) } })
    expect(hop.status()).toBe(302)
  }
  await page.goto('/app')
  await page.locator('main li').getByRole('button', { name: /^\// }).click()
  const details = page.getByRole('dialog', { name: `/${code}`, exact: true })
  await details.getByRole('button', { name: 'Statistics' }).click()
  return { code, details, stats: page.getByRole('dialog', { name: `Statistics /${code}` }) }
}

const expectSheetFits = async (page: Page) =>
  expect(await page.getByRole('dialog').evaluate((e) => e.scrollWidth - e.clientWidth), 'sideways scroll in the sheet').toBeLessThanOrEqual(0)

test('app: statistics show days, sites and devices', async ({ page, request, user }) => {
  const phone: [string, string] = [PHONE, 'https://www.linkedin.com/']
  const { details, stats } = await openStatistics(page, request, user, [phone, phone, phone, [LAPTOP]])
  await expect(stats.getByRole('heading', { name: /^Statistics/ })).toBeFocused()
  await expect(stats.locator('p:text-is("Last 30 days") + p')).toHaveText('4 clicks')
  await expect(stats.getByRole('list', { name: 'Came from' }).getByRole('listitem')).toHaveText(['linkedin.com3', 'Direct or unknown1'])
  await expect(stats.getByRole('list', { name: 'Devices' }).getByRole('listitem')).toHaveText(['Phone3', 'Computer1'])
  const rows = stats.getByRole('table').locator('tbody tr')
  await expect(rows).toHaveCount(30)
  await expect(rows.last().getByRole('cell')).toHaveText('4')

  // One tab stop; the keys walk the days, and the tooltip stays inside the sheet at both ends.
  const chart = stats.getByRole('img', { name: /Clicks per day/ })
  const tooltip = stats.getByTestId('tooltip')
  const inside = async () => {
    const [tip, sheet] = [await tooltip.boundingBox(), await stats.boundingBox()]
    expect(tip!.x).toBeGreaterThanOrEqual(sheet!.x)
    expect(tip!.x + tip!.width).toBeLessThanOrEqual(sheet!.x + sheet!.width)
  }
  await expect(tooltip).toHaveCount(0)
  await chart.focus()
  await page.keyboard.press('Home')
  await expect(tooltip).toContainText('0 clicks')
  await inside()
  await page.keyboard.press('End')
  await expect(tooltip).toContainText('4 clicks')
  await inside()
  await page.keyboard.press('ArrowLeft')
  await expect(tooltip).toContainText('0 clicks')
  await page.keyboard.press('ArrowRight')
  await expect(tooltip).toContainText('4 clicks')

  // A tap or the pointer picks the nearest day.
  await chart.blur()
  await expect(tooltip).toHaveCount(0)
  const box = (await chart.boundingBox())!
  const at = { x: box.width - 2, y: box.height / 2 }
  if (isMobile(page)) await chart.tap({ position: at })
  else await chart.hover({ position: at })
  await expect(tooltip).toContainText('4 clicks')

  await expectTouchTargets(page)
  await expectNoHorizontalScroll(page)
  await expectSheetFits(page)
  await stats.getByRole('button', { name: 'Back' }).click()
  await expect(details.getByRole('button', { name: 'Statistics' })).toBeFocused()
  await expectTouchTargets(page)
})

test('app: a link without clicks says so', async ({ page, request, user }) => {
  const { stats } = await openStatistics(page, request, user)
  await expect(stats.getByText('No clicks', { exact: true })).toBeVisible()
  await expect(stats).toContainText('Share the link and its clicks show up here, day by day.')
  await expect(stats.getByRole('img')).toHaveCount(0)
  await expect(stats.getByRole('table')).toHaveCount(0)
})

test('app: statistics that fail to load can be tried again', async ({ page, request, user, consoleErrors }) => {
  let failed = false
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route(`${API}/api/v1/links/*/stats`, async (route) => {
    if (failed) return route.continue()
    failed = true
    await held
    await route.fulfill({ status: 500, json: {}, headers: { 'Access-Control-Allow-Origin': WEB } })
  })
  const { stats } = await openStatistics(page, request, user, [[LAPTOP]])
  await expect(stats.getByText('Loading…')).toBeVisible()
  await expect(stats.getByRole('button', { name: 'Back' })).toBeEnabled()
  release()
  await expect(stats.getByRole('alert')).toHaveText('Server error. Try again.')
  await stats.getByRole('button', { name: 'Try again' }).click()
  await expect(stats.getByRole('list', { name: 'Devices' })).toContainText('Computer')
  await expect(stats.getByRole('alert')).toHaveCount(0)
  await expect(stats.getByRole('heading', { name: /^Statistics/ })).toBeFocused()
  expect(consoleErrors.splice(0).every((e) => e.includes('500'))).toBe(true)
})

test('app: a very long site name fits a small phone', async ({ page, request, user }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const host = `${'a'.repeat(41)}.${'b'.repeat(40)}.example`
  const { details, stats } = await openStatistics(page, request, user, [[PHONE, `https://${host}/`]])
  await expect(stats.getByTitle(host)).toBeVisible()
  await expectSheetFits(page)
  await expectNoHorizontalScroll(page)
  await stats.getByRole('button', { name: 'Back' }).click()
  // The three actions share one row at full height.
  const boxes = await Promise.all(['Statistics', 'Edit link', 'Delete'].map((name) => details.getByRole('button', { name }).boundingBox()))
  expect(new Set(boxes.map((b) => b!.y)).size).toBe(1)
  for (const b of boxes) expect(b!.height).toBeGreaterThanOrEqual(44)
  await expectSheetFits(page)
})

// Made-up link and numbers: what these check hangs on the day a link was made and the day the window starts.
const SINCE_NOTE = 'Daily counts began on 27 Dec. Earlier clicks are only in “All time”.'
const made = (code: string, created_at: string) => ({ long_url: 'https://example.com/mocked', short_code: code, short_url: `${API}/${code}`, click_count: 20000, created_at, expires_at: null })

/** 30 days from `from`, all of the clicks on day `peak`. */
function statsFrom(from: string, clicks = 0, peak = 29) {
  const days = Array.from({ length: 30 }, (_, i) => ({ day: new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10), clicks: i === peak ? clicks : 0 }))
  const all = clicks ? [{ name: 'direct', clicks }] : []
  return { clicks, days, sources: clicks > 1 ? [...all, { name: 'other', clicks: 1 }] : all, devices: all }
}

/** Serves these links and numbers, and opens the first link's details. */
async function mockStatistics(page: Page, links: ReturnType<typeof made>[], numbers: ReturnType<typeof statsFrom>) {
  const headers = { 'Access-Control-Allow-Origin': WEB }
  await page.route(`${API}/api/v1/links?*`, (route) => route.fulfill({ json: { items: links }, headers }))
  await page.route(`${API}/api/v1/links/*/stats`, (route) => route.fulfill({ json: numbers, headers }))
  await page.goto('/app')
  await openDetails(page, links[0]!.short_code)
}

async function openDetails(page: Page, code: string) {
  await page.locator('main li', { hasText: code }).getByRole('button', { name: /^\// }).click()
}

async function openMocked(page: Page, created: string, numbers: ReturnType<typeof statsFrom>) {
  await mockStatistics(page, [made('mocked', created)], numbers)
  await page.getByRole('button', { name: 'Statistics' }).click()
  return page.getByRole('dialog', { name: 'Statistics /mocked' })
}

for (const clicks of [0, 3]) {
  test(`app: a link older than the daily counts says when they began (${clicks} clicks)`, async ({ page }) => {
    const stats = await openMocked(page, '2026-12-26T23:59:00Z', statsFrom('2026-11-28', clicks))
    await expect(stats.getByText(SINCE_NOTE)).toBeVisible()
  })
}

for (const [name, created, from] of [
  ['a link made once counting had begun', '2026-12-27T00:00:00Z', '2026-11-28'],
  ['a window that starts later', '2026-12-01T00:00:00Z', '2026-12-28'],
] as const) {
  test(`app: ${name} has no note about when counting began`, async ({ page }) => {
    const stats = await openMocked(page, created, statsFrom(from, 3))
    await expect(stats).toContainText('Days are in UTC. Known link previews and bots aren’t counted.')
    await expect(stats).not.toContainText('Daily counts began')
  })
}

test('app: big numbers are written the site’s way and stay inside the chart', async ({ page }) => {
  for (const peak of [0, 29]) {
    await page.unrouteAll()
    const stats = await openMocked(page, '2026-12-27T00:00:00Z', statsFrom('2026-11-28', 11990, peak))
    const chart = stats.getByRole('img', { name: /Clicks per day/ })
    const label = chart.getByText('11,990', { exact: true })
    const [number, box] = [await label.boundingBox(), await chart.boundingBox()]
    expect(number!.x).toBeGreaterThanOrEqual(box!.x)
    expect(number!.x + number!.width).toBeLessThanOrEqual(box!.x + box!.width)
    await expect(stats.getByRole('list', { name: 'Came from' }).getByRole('listitem')).toHaveText(['Direct or unknown11,990', 'Other1'])
    await expect(stats.getByRole('list', { name: 'Devices' }).getByRole('listitem')).toHaveText(['Direct or unknown11,990'])
    const sliver = await stats.getByRole('list', { name: 'Came from' }).locator('li [aria-hidden]').last().boundingBox()
    expect(sliver!.width).toBeGreaterThanOrEqual(4)

    // The tooltip on that bar says the same, so the number steps aside.
    await chart.focus()
    await page.keyboard.press(peak ? 'End' : 'Home')
    await expect(label).toHaveCount(0)
    await page.keyboard.press(peak ? 'ArrowLeft' : 'ArrowRight')
    await expect(label).toBeVisible()
  }
})

test('app: the chart leaves browser shortcuts alone and forgets a cancelled touch', async ({ page }) => {
  const stats = await openMocked(page, '2026-12-27T00:00:00Z', statsFrom('2026-11-28', 3))
  const chart = stats.getByRole('img', { name: /Clicks per day/ })
  const tooltip = stats.getByTestId('tooltip')
  await chart.focus()
  await expect(tooltip).toContainText('3 clicks')
  for (const held of ['altKey', 'ctrlKey', 'metaKey']) {
    const swallowed = await chart.evaluate((el, held) => {
      const press = new KeyboardEvent('keydown', { key: 'ArrowLeft', [held]: true, bubbles: true, cancelable: true })
      el.dispatchEvent(press)
      return press.defaultPrevented
    }, held)
    expect(swallowed, held).toBe(false)
  }
  await expect(tooltip).toContainText('3 clicks')
  await chart.dispatchEvent('pointercancel')
  await expect(tooltip).toHaveCount(0)
})

test.describe('west of Greenwich', () => {
  test.use({ timezoneId: 'America/Los_Angeles' })
  test('app: the chart’s dates are still the UTC ones', async ({ page }) => {
    const stats = await openMocked(page, '2026-12-27T00:00:00Z', statsFrom('2026-11-28', 3))
    for (const date of ['28 Nov', '27 Dec']) await expect(stats.locator('span', { hasText: new RegExp(`^${date}$`) }).first()).toBeVisible()
  })
})

test('app: leaving statistics while they load does not follow you to another link', async ({ page, consoleErrors }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  await mockStatistics(page, [made('first', '2026-12-27T00:00:00Z'), made('second', '2026-12-27T00:00:00Z')], statsFrom('2026-11-28', 3))
  await page.route(`${API}/api/v1/links/first/stats`, async (route) => {
    await held
    await route.fulfill({ status: 500, json: {}, headers: { 'Access-Control-Allow-Origin': WEB } })
  })
  const first = page.getByRole('dialog', { name: '/first', exact: true })
  await first.getByRole('button', { name: 'Statistics' }).click()
  const loading = page.getByRole('dialog', { name: 'Statistics /first' })
  await expect(loading.getByText('Loading…')).toBeVisible()
  await loading.getByRole('button', { name: 'Back' }).click()
  await first.getByRole('button', { name: 'Close' }).click()
  await openDetails(page, 'second')
  const second = page.getByRole('dialog', { name: '/second', exact: true })
  await expect(second).toBeVisible()
  const late = page.waitForResponse(`${API}/api/v1/links/first/stats`)
  release()
  await late
  await expect(second).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await second.getByRole('button', { name: 'Statistics' }).click()
  await expect(page.getByRole('dialog', { name: 'Statistics /second' })).toContainText('3 clicks')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(consoleErrors.splice(0).every((e) => e.includes('500'))).toBe(true)
})

// ---------------- reference + 404 ----------------

test('reference: endpoints, rules and errors are documented', async ({ page }) => {
  await page.goto('/reference')
  await expect(page.getByRole('heading', { level: 1, name: 'API reference' })).toBeVisible()
  await expectNothingHidden(page)
  for (const name of ['Sign-in and keys', 'POST /api/v1/shorten', 'GET /api/v1/links', 'GET /api/v1/links/{short_code}/stats', 'PATCH /api/v1/links/{short_code}', 'DELETE /api/v1/links/{short_code}', 'GET /{short_code}', 'Errors']) {
    await expect(page.getByRole('heading', { level: 2, name: new RegExp(`${name.replace(/[{}/]/g, '\\$&')}$`) })).toBeVisible()
  }
  for (const status of ['401', '429']) await expect(page.getByRole('cell', { name: status })).toBeVisible()
  if (!isMobile(page)) {
    await page.getByRole('navigation', { name: 'API reference' }).getByRole('link', { name: 'Errors' }).click()
    await expect(page).toHaveURL(/#errors$/)
  }
  await expectNoHorizontalScroll(page)
  await expectTouchTargets(page)
})

test.describe('a newcomer', () => {
  test.use({ signedIn: false })

  test('privacy: reachable from the footer, and the public pages keep its promises', async ({ page }) => {
    const elsewhere: string[] = []
    page.on('request', (r) => { if (!r.url().startsWith(WEB) && !r.url().startsWith('data:')) elsewhere.push(r.url()) })
    await page.goto('/reference')
    await page.goto('/')
    await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click()
    await expect(page).toHaveURL(`${WEB}/privacy`)
    await expect(page).toHaveTitle('Privacy · ZipLnk')
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible()
    for (const name of ['What is kept', 'When someone opens your link', 'Who can see it', 'Deleting it', 'Questions']) {
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible()
    }
    await expect(page.locator('dl > div', { has: page.getByText('Clicks', { exact: true }) })).toContainText('phone, tablet or computer')
    await expect(page.getByRole('main').getByRole('link', { name: 'Open app' })).toHaveAttribute('href', '/app')
    await expect(page.getByRole('link', { name: 'Open an issue' })).toHaveAttribute('href', /github\.com\/NusratBegum\/ZipLnk\/issues$/)
    await expectNothingHidden(page)
    await expectNoHorizontalScroll(page)
    await expectTouchTargets(page)
    // What the page says about cookies and trackers, checked rather than trusted.
    expect(await page.context().cookies()).toEqual([])
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
    expect(elsewhere).toEqual([])
  })
})

test('404: a dead short link opened in the browser lands on the branded page', async ({ page }) => {
  await page.goto(`${API}/dead${uid().slice(0, 4)}`)
  await expect(page).toHaveURL(new RegExp(`^${WEB}/not-found\\?code=dead`))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/This link doesn’t\s*go anywhere\./)
  await expect(page.getByText(/404 · \/dead/)).toBeVisible()
  await page.getByRole('link', { name: 'Go home' }).click()
  await expect(page).toHaveURL(`${WEB}/`)
})

test('404: unknown site paths render the not-found page', async ({ page }) => {
  await page.goto('/no/such/page')
  await expect(page).toHaveTitle(/Link not found/)
  await expect(page.getByText('404 · /no/such/page')).toBeVisible()
  await expectNoHorizontalScroll(page)
  await expectTouchTargets(page)
})
