import { afterEach, describe, expect, it, vi } from 'vitest'
import { errorMessage, readCodes } from './api'
import { displayUrl, expiryLabel, isExpired, looksLikeUrl, normalizeUrl, plural } from './format'

describe('format', () => {
  it('adds https:// to bare domains and leaves schemes alone', () => {
    expect(normalizeUrl('  example.com/a ')).toBe('https://example.com/a')
    expect(normalizeUrl('http://x.io')).toBe('http://x.io')
    expect(normalizeUrl('ftp://x.io')).toBe('ftp://x.io') // the server rejects it with a clear 422
    expect(normalizeUrl('   ')).toBe('')
  })

  it('pluralises and strips schemes', () => {
    expect(plural(1, 'click')).toBe('1 click')
    expect(plural(1042, 'click')).toBe(`${(1042).toLocaleString()} clicks`)
    expect(displayUrl('https://ziplnk.app/py-docs')).toBe('ziplnk.app/py-docs')
  })
})

describe('api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('maps API errors to short, fixable messages', () => {
    expect(errorMessage(409, { detail: "Alias 'py-docs' is already taken" })).toBe("Alias 'py-docs' is already taken")
    expect(errorMessage(422, { detail: [{ loc: ['body', 'custom_alias'], msg: 'x' }] })).toMatch(/^Alias:/)
    expect(errorMessage(422, { detail: [{ loc: ['body', 'long_url'], msg: 'Value error, URL is longer than 2048 characters' }] })).toBe(
      'URL is longer than 2048 characters',
    )
    expect(errorMessage(429, {})).toMatch(/Too many/)
    expect(errorMessage(500, {})).toBe('Server error. Try again.')
  })

  it('reads history defensively', () => {
    const store = (value: string | null) => vi.stubGlobal('localStorage', { getItem: () => value })
    store('["a1b2c3", 7, "py-docs"]')
    expect(readCodes()).toEqual(['a1b2c3', 'py-docs'])
    store('{not json')
    expect(readCodes()).toEqual([])
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') } })
    expect(readCodes()).toEqual([])
  })
})

describe('looksLikeUrl', () => {
  it('accepts web addresses and rejects obvious typos', () => {
    for (const ok of ['https://example.com/a?b=1', 'http://localhost:8000/x', 'https://sub.example.co.uk']) expect(looksLikeUrl(ok)).toBe(true)
    for (const bad of ['https://not a url', 'https://nodot', 'javascript:alert(1)', 'ftp://x.io/f', 'https://']) expect(looksLikeUrl(bad)).toBe(false)
  })
})

describe('expiry', () => {
  const now = Date.parse('2026-11-16T12:00:00Z')
  it('labels never, soon, later and past', () => {
    expect(expiryLabel(null, now)).toBe('Never expires')
    expect(expiryLabel('2026-11-17T00:00:00Z', now)).toBe('Expires within a day')
    expect(expiryLabel('2026-11-23T12:00:00Z', now)).toBe('Expires in 7 days')
    expect(expiryLabel('2026-11-23T12:00:30Z', now - 30_000)).toBe('Expires in 7 days') // stale clock
    expect(expiryLabel('2026-11-17T22:00:00Z', now)).toBe('Expires in 1 day')
    expect(expiryLabel('2026-11-16T11:59:59Z', now)).toBe('Expired')
    expect(isExpired(null, now)).toBe(false)
  })
})
