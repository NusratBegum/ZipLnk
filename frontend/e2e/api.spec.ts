import { expect, test } from '@playwright/test'
import { API, WEB } from '../playwright.config'

// Direct HTTP checks against the real API process: contract, redirects, validation, privacy, CORS.
test.use({ baseURL: API })
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

test('shorten returns 201 with the documented shape', async ({ request }) => {
  const res = await request.post('/api/v1/shorten', { data: { long_url: `https://example.com/api/${uid()}` } })
  expect(res.status()).toBe(201)
  const link = await res.json()
  expect(link.short_code).toMatch(/^[0-9A-Za-z]{6}$/)
  expect(link.short_url).toBe(`${API}/${link.short_code}`)
  expect(link.click_count).toBe(0)
  expect(link.expires_at).toBeNull()
  expect(Date.parse(link.created_at)).not.toBeNaN()
})

test('redirect is a non-cached 302 and every click is counted, even concurrently', async ({ request }) => {
  const target = `https://example.com/redirect/${uid()}`
  const { short_code } = await (await request.post('/api/v1/shorten', { data: { long_url: target } })).json()
  const hop = await request.get(`/${short_code}`, { maxRedirects: 0 })
  expect(hop.status()).toBe(302)
  expect(hop.headers()['location']).toBe(target)
  expect(hop.headers()['cache-control']).toBe('no-store')
  await Promise.all(Array.from({ length: 20 }, () => request.get(`/${short_code}`, { maxRedirects: 0 })))
  const stats = await (await request.get(`/api/v1/analytics?codes=${short_code}`)).json()
  expect(stats.items[0].click_count).toBe(21)
  expect(stats.total_clicks).toBe(21)
})

test('custom alias works once, then conflicts with 409', async ({ request }) => {
  const alias = `e2e-${uid()}`
  const first = await request.post('/api/v1/shorten', { data: { long_url: 'https://example.com', custom_alias: alias } })
  expect(first.status()).toBe(201)
  expect((await first.json()).short_code).toBe(alias)
  const again = await request.post('/api/v1/shorten', { data: { long_url: 'https://example.com', custom_alias: alias } })
  expect(again.status()).toBe(409)
  expect((await again.json()).detail).toContain('already taken')
})

for (const [why, body] of [
  ['javascript: scheme', { long_url: 'javascript:alert(1)' }],
  ['ftp scheme', { long_url: 'ftp://example.com/file' }],
  ['whitespace in URL', { long_url: 'https://exa mple.com' }],
  ['URL over 2048 chars', { long_url: `https://example.com/${'a'.repeat(2100)}` }],
  ['link back to ZipLnk itself', { long_url: `${API}/abc123` }],
  ['alias with a slash', { long_url: 'https://example.com', custom_alias: 'no/slash' }],
  ['alias too short', { long_url: 'https://example.com', custom_alias: 'ab' }],
  ['reserved alias "app" (a site route)', { long_url: 'https://example.com', custom_alias: 'app' }],
  ['reserved alias "api"', { long_url: 'https://example.com', custom_alias: 'api' }],
] as const) {
  test(`rejects ${why} with 422`, async ({ request }) => {
    expect((await request.post('/api/v1/shorten', { data: body })).status()).toBe(422)
  })
}

test('privacy: analytics never lists links it was not asked about', async ({ request }) => {
  expect((await request.get('/api/v1/analytics')).status()).toBe(422)
  const { short_code } = await (await request.post('/api/v1/shorten', { data: { long_url: `https://example.com/p/${uid()}` } })).json()
  const items = (await (await request.get(`/api/v1/analytics?codes=${short_code}`)).json()).items
  expect(items.map((i: { short_code: string }) => i.short_code)).toEqual([short_code])
})

test('dead links: browsers go to the site 404 page, API clients get JSON 404', async ({ request }) => {
  const browser = await request.get('/zz9zz9', { maxRedirects: 0, headers: { Accept: 'text/html,application/xhtml+xml' } })
  expect(browser.status()).toBe(302)
  expect(browser.headers()['location']).toBe(`${WEB}/not-found?code=zz9zz9`)
  const api = await request.get('/zz9zz9', { maxRedirects: 0, headers: { Accept: 'application/json' } })
  expect(api.status()).toBe(404)
  expect((await api.json()).detail).toBe('Short link not found or expired')
})

test('CORS: only the ZipLnk frontend origin may call the API from a browser', async ({ request }) => {
  const preflight = (origin: string) =>
    request.fetch('/api/v1/shorten', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } })
  const ok = await preflight(WEB)
  expect(ok.status()).toBe(200)
  expect(ok.headers()['access-control-allow-origin']).toBe(WEB)
  const evil = await preflight('https://evil.example')
  expect(evil.headers()['access-control-allow-origin']).toBeUndefined()
  const simple = await request.get('/health', { headers: { Origin: 'https://evil.example' } })
  expect(simple.headers()['access-control-allow-origin']).toBeUndefined()
})

test('no unexpected write surface: only GET/POST are allowed cross-origin', async ({ request }) => {
  const del = await request.fetch('/api/v1/shorten', { method: 'OPTIONS', headers: { Origin: WEB, 'Access-Control-Request-Method': 'DELETE' } })
  expect(del.status()).toBe(400)
  expect((await request.delete('/api/v1/shorten')).status()).toBe(405)
})

test('OpenAPI docs and health are served', async ({ request }) => {
  expect((await request.get('/health')).status()).toBe(200)
  const spec = await (await request.get('/openapi.json')).json()
  expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(['/api/v1/shorten', '/api/v1/analytics', '/{short_code}']))
})
