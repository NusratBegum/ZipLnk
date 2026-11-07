import { expect, test } from '@playwright/test'
import { API } from '../playwright.config'

// Runs last (see playwright.config.ts): the e2e API allows 40 creates per client per minute.
test.use({ baseURL: API })

test('POST /shorten is rate-limited per client with Retry-After', async ({ request }) => {
  let blocked: Awaited<ReturnType<typeof request.post>> | undefined
  for (let i = 0; i < 45 && !blocked; i++) {
    const res = await request.post('/api/v1/shorten', { data: { long_url: `https://example.com/rl/${i}` } })
    if (res.status() === 429) blocked = res
    else expect(res.status()).toBe(201)
  }
  expect(blocked, 'expected a 429 within the 40/minute budget').toBeDefined()
  const retryAfter = Number(blocked!.headers()['retry-after'])
  expect(retryAfter).toBeGreaterThanOrEqual(1)
  expect(retryAfter).toBeLessThanOrEqual(60)
  const body = (await blocked!.json()) as { detail: string }
  expect(body.detail).toMatch(/Too many requests/)
  // Reads and redirects are not throttled by the create limit.
  expect((await request.get('/health')).status()).toBe(200)
})
