import { expect, test } from '@playwright/test'
import { API, WEB } from '../playwright.config'
import { as, newUser, tokenFor, uid } from './clerk'

// Direct HTTP checks against the real API process: contract, sign-in, redirects, validation, ownership, CORS.
test.use({ baseURL: API })

test('shorten returns 201 with the documented shape', async ({ request }) => {
  const res = await request.post('/api/v1/shorten', { headers: as(newUser()), data: { long_url: `https://example.com/api/${uid()}` } })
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
  const headers = as(newUser())
  const { short_code } = await (await request.post('/api/v1/shorten', { headers, data: { long_url: target } })).json()
  const hop = await request.get(`/${short_code}`, { maxRedirects: 0 })
  expect(hop.status()).toBe(302)
  expect(hop.headers()['location']).toBe(target)
  expect(hop.headers()['cache-control']).toBe('no-store')
  await Promise.all(Array.from({ length: 20 }, () => request.get(`/${short_code}`, { maxRedirects: 0 })))
  const { items } = await (await request.get('/api/v1/links', { headers })).json()
  expect(items[0].click_count).toBe(21)
})

test('a visit shows up in the statistics of its owner', async ({ request }) => {
  const headers = as(newUser())
  const { short_code } = await (await request.post('/api/v1/shorten', { headers, data: { long_url: 'https://example.com' } })).json()
  await request.get(`/${short_code}`, { maxRedirects: 0, headers: { Referer: 'https://www.linkedin.com/feed/' } })
  const stats = await (await request.get(`/api/v1/links/${short_code}/stats`, { headers })).json()
  expect(stats.clicks).toBe(1)
  expect(stats.days).toHaveLength(30)
  expect(stats.sources).toEqual([{ name: 'linkedin.com', clicks: 1 }])
  expect(stats.devices).toEqual([{ name: 'computer', clicks: 1 }])
})

test('custom alias works once, then conflicts with 409', async ({ request }) => {
  const alias = `e2e-${uid()}`
  const first = await request.post('/api/v1/shorten', { headers: as(newUser()), data: { long_url: 'https://example.com', custom_alias: alias } })
  expect(first.status()).toBe(201)
  expect((await first.json()).short_code).toBe(alias)
  const again = await request.post('/api/v1/shorten', { headers: as(newUser()), data: { long_url: 'https://example.com', custom_alias: alias } })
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
    expect((await request.post('/api/v1/shorten', { headers: as(newUser()), data: body })).status()).toBe(422)
  })
}

test('signed out: nothing can be created, listed, edited or deleted, and expired or altered tokens do not help', async ({ request }) => {
  const [head, , signature] = tokenFor('user_a').split('.')
  const altered = [head, tokenFor('user_b').split('.')[1], signature].join('.')
  for (const headers of [{}, { Authorization: `Bearer ${tokenFor('user_a', -30)}` }, { Authorization: `Bearer ${altered}` }] as Array<Record<string, string>>) {
    expect((await request.post('/api/v1/shorten', { headers, data: { long_url: 'https://example.com' } })).status()).toBe(401)
    expect((await request.get('/api/v1/links', { headers })).status()).toBe(401)
    expect((await request.get('/api/v1/links/abc123/stats', { headers })).status()).toBe(401)
    expect((await request.patch('/api/v1/links/abc123', { headers, data: {} })).status()).toBe(401)
    expect((await request.delete('/api/v1/links/abc123', { headers })).status()).toBe(401)
  }
})

test('ownership: nobody else can list, edit or delete a link, and a deleted code is never handed out again', async ({ request }) => {
  const [ana, bo] = [as(newUser()), as(newUser())]
  const alias = `own-${uid()}`
  await request.post('/api/v1/shorten', { headers: ana, data: { long_url: 'https://example.com/ana', custom_alias: alias } })
  expect((await (await request.get('/api/v1/links', { headers: bo })).json()).items).toEqual([])
  expect((await request.patch(`/api/v1/links/${alias}`, { headers: bo, data: { long_url: 'https://example.com/bo' } })).status()).toBe(404)
  expect((await request.delete(`/api/v1/links/${alias}`, { headers: bo })).status()).toBe(404)
  expect((await request.get(`/api/v1/links/${alias}/stats`, { headers: bo })).status()).toBe(404)
  expect((await request.get(`/${alias}`, { maxRedirects: 0 })).status()).toBe(302)

  expect((await request.delete(`/api/v1/links/${alias}`, { headers: ana })).status()).toBe(204)
  expect((await request.get(`/${alias}`, { maxRedirects: 0 })).status()).toBe(404)
  const retake = await request.post('/api/v1/shorten', { headers: bo, data: { long_url: 'https://example.com/bo', custom_alias: alias } })
  expect(retake.status()).toBe(409)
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
  const preflight = (origin: string, method = 'POST') =>
    request.fetch('/api/v1/shorten', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': 'authorization,content-type' } })
  for (const method of ['POST', 'PATCH', 'DELETE']) {
    const ok = await preflight(WEB, method)
    expect(ok.status()).toBe(200)
    expect(ok.headers()['access-control-allow-origin']).toBe(WEB)
  }
  expect((await preflight(WEB, 'PUT')).status()).toBe(400)
  const evil = await preflight('https://evil.example')
  expect(evil.headers()['access-control-allow-origin']).toBeUndefined()
  const simple = await request.get('/health', { headers: { Origin: 'https://evil.example' } })
  expect(simple.headers()['access-control-allow-origin']).toBeUndefined()
})

test('OpenAPI docs and health are served', async ({ request }) => {
  expect((await request.get('/health')).status()).toBe(200)
  const spec = await (await request.get('/openapi.json')).json()
  expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(['/api/v1/shorten', '/api/v1/links', '/api/v1/links/{short_code}', '/{short_code}']))
})
