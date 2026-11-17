import { expect, test as base, type Page } from '@playwright/test'
import { API, WEB } from '../playwright.config'

// Runs in two projects: desktop (1440×900) and mobile (Pixel 7 emulation, touch).
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 640

// Every test fails on any console error or uncaught exception. Expected 4xx responses that a test
// provokes on purpose (alias conflict, invalid URL) are the only allowed messages.
const EXPECTED = /Failed to load resource: the server responded with a status of (409|422)/
const test = base.extend<{ consoleErrors: string[] }>({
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

// Scroll like a reader: instant steps (the site uses smooth scrolling) with a pause so reveals fire.
async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y <= document.documentElement.scrollHeight; y += 300) {
      window.scrollTo({ top: y, behavior: 'instant' })
      await new Promise((r) => setTimeout(r, 120))
    }
  })
  await page.waitForTimeout(700) // let the last springs settle
}

// toBeVisible() treats opacity:0 as visible, so check scroll reveals explicitly.
async function expectNothingLeftHidden(page: Page) {
  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main [style*="opacity"]')]
      .filter((e) => !e.closest('[inert]') && Number(getComputedStyle(e).opacity) < 0.99)
      .map((e) => (e.textContent ?? '').trim().slice(0, 40)),
  )
  expect(hidden, 'content still invisible after scrolling').toEqual([])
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

test('home: hero, live demo, sections reveal, layout holds', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/ZipLnk/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Short links\s*that report back\./)
  await expect(page.getByRole('link', { name: /Shorten a link/ }).first()).toHaveAttribute('href', '/app')
  // The scripted demo types into its bar: its text must change over time (the .invisible layer only reserves space)…
  const demo = page.locator('[inert] > :not(.invisible) .truncate').first()
  const first = await demo.textContent()
  const productTop = () => page.locator('#product').evaluate((e) => e.getBoundingClientRect().top + scrollY)
  const top = await productTop()
  await expect.poll(() => demo.textContent(), { timeout: 4000 }).not.toBe(first)
  // …without ever moving the page below it (that shift made menu jumps land under the header).
  for (let i = 0; i < 6; i++, await page.waitForTimeout(700)) expect(await productTop()).toBe(top)
  // The demo's layers stay inside their card (a content-sized grid column once pushed them ~8px past it).
  const spill = await page.locator('[inert]').first().evaluate((el) => {
    const card = el.parentElement!.getBoundingClientRect()
    return Math.max(...[...el.querySelectorAll('*')].map((e) => e.getBoundingClientRect().right)) - card.right
  })
  expect(spill).toBeLessThanOrEqual(0)
  await scrollThrough(page)
  await expectNothingLeftHidden(page)
  for (const id of ['product', 'how', 'api']) await expect(page.locator(`#${id} h2`)).toBeVisible()
  await expect(page.getByRole('figure')).toContainText('302 Found')
  await expectNoHorizontalScroll(page)
  await expectTouchTargets(page)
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
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(9, 9, 11)')
})

// ---------------- app ----------------

test('app: shorten through the UI, copy, and watch a real click arrive live', async ({ page, request }, info) => {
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
  await expect(row).toContainText('0 clicks')

  await row.getByRole('button', { name: /^Copy / }).click()
  await expect(row.getByText('Copied!')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link.short_url)
  await expect(row.getByText('Copied!')).toBeHidden({ timeout: 3000 }) // resets after 1.5s

  // Someone opens the short link: the dashboard picks it up on its next poll, no reload.
  const hop = await request.get(link.short_url, { maxRedirects: 0 })
  expect(hop.status()).toBe(302)
  await expect(row).toContainText('1 click', { timeout: 9000 })

  // History lives in this browser and survives a reload.
  await page.reload()
  await expect(page.locator('main li').filter({ hasText: `/${link.short_code}` })).toContainText('1 click')
  await expectNoHorizontalScroll(page)
  await expectTouchTargets(page)
})

test('app: alias conflict and invalid URL show inline, accessible errors', async ({ page, request }, info) => {
  const alias = `${info.project.name.slice(0, 3)}-${uid()}`
  await request.post(`${API}/api/v1/shorten`, { data: { long_url: 'https://example.com', custom_alias: alias } })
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
  await expect(page.locator('form p.text-accent')).toBeVisible()
})

test('app: expiry option, details sheet with QR download, remove and undo', async ({ page }, info) => {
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

  // Remove clears it from this browser only; Undo brings it back in place.
  await sheet.getByRole('button', { name: 'Remove' }).click()
  await expect(sheet).toBeHidden()
  const row = page.locator('main li').filter({ hasText: `/${link.short_code}` })
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row).toBeVisible()
  await page.reload()
  await expect(row).toBeVisible()
  await expectNoHorizontalScroll(page)
})

test('app: landing CTA hands its URL to the app, "/" focuses the bar', async ({ page }) => {
  await page.goto('/')
  await scrollThrough(page)
  const cta = page.locator('form[action="/app"]')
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

// ---------------- reference + 404 ----------------

test('reference: endpoints, rules and errors are documented', async ({ page }) => {
  await page.goto('/reference')
  await expect(page.getByRole('heading', { level: 1, name: 'API reference' })).toBeVisible()
  await scrollThrough(page)
  await expectNothingLeftHidden(page)
  for (const name of ['/api/v1/shorten', '/api/v1/analytics', '/{short_code}', 'Errors']) {
    await expect(page.getByRole('heading', { level: 2, name: new RegExp(name.replace(/[{}/]/g, '\\$&')) })).toBeVisible()
  }
  await expect(page.getByRole('cell', { name: '429' })).toBeVisible()
  if (!isMobile(page)) {
    await page.getByRole('navigation', { name: 'API reference' }).getByRole('link', { name: 'Errors' }).click()
    await expect(page).toHaveURL(/#errors$/)
  }
  await expectNoHorizontalScroll(page)
  await expectTouchTargets(page)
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
