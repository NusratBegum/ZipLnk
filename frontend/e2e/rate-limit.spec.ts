import { expect, test } from '@playwright/test'
import { API } from '../playwright.config'
import { as, newUser } from './clerk'

// The e2e API allows 40 creates per account per minute.
test.use({ baseURL: API })

test('POST /shorten is rate-limited per account with Retry-After', async ({ request }) => {
  const headers = as(newUser())
  let blocked: Awaited<ReturnType<typeof request.post>> | undefined
  for (let i = 0; i < 45 && !blocked; i++) {
    const res = await request.post('/api/v1/shorten', { headers, data: { long_url: `https://example.com/rl/${i}` } })
    if (res.status() === 429) blocked = res
    else expect(res.status()).toBe(201)
  }
  expect(blocked, 'expected a 429 within the 40/minute budget').toBeDefined()
  const retryAfter = Number(blocked!.headers()['retry-after'])
  expect(retryAfter).toBeGreaterThanOrEqual(1)
  expect(retryAfter).toBeLessThanOrEqual(60)
  const body = (await blocked!.json()) as { detail: string }
  expect(body.detail).toMatch(/Too many requests/)
  // Neither reading your links nor someone else creating one is throttled by it.
  expect((await request.get('/api/v1/links', { headers })).status()).toBe(200)
  expect((await request.post('/api/v1/shorten', { headers: as(newUser()), data: { long_url: 'https://example.com' } })).status()).toBe(201)
})
