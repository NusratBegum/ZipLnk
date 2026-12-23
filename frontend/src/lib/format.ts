export function normalizeUrl(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
}

/** Catches obvious typos before a round trip (http/https, no spaces, a host with a dot). The server still validates. */
export function looksLikeUrl(url: string): boolean {
  if (/\s/.test(url)) return false
  try {
    const { protocol, hostname } = new URL(url)
    return (protocol === 'http:' || protocol === 'https:') && (hostname.includes('.') || hostname === 'localhost')
  } catch {
    return false
  }
}

export const isExpired = (expiresAt: string | null, now: number) => expiresAt !== null && Date.parse(expiresAt) <= now

export function expiryLabel(expiresAt: string | null, now: number): string {
  if (!expiresAt) return 'Never expires'
  if (isExpired(expiresAt, now)) return 'Expired'
  const ms = Date.parse(expiresAt) - now
  // Round, not ceil: `now` can trail the real time by up to 30s, and a 7-day link must not read "8 days".
  return ms < 86_400_000 ? 'Expires within a day' : `Expires in ${plural(Math.round(ms / 86_400_000), 'day')}`
}

const nf = new Intl.NumberFormat()
export const plural = (n: number, word: string) => `${nf.format(n)} ${word}${n === 1 ? '' : 's'}`
export const displayUrl = (url: string) => url.replace(/^https?:\/\//, '')
