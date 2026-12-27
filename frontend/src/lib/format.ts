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

/** What to say about an address that can't be shortened, or '' when it looks fine. */
export function urlProblem(url: string): string {
  if (!url) return 'Paste a URL.'
  return looksLikeUrl(url) ? '' : 'That doesn’t look like a web address. Try something like example.com/page.'
}

export const isExpired = (expiresAt: string | null, now: number) => expiresAt !== null && Date.parse(expiresAt) <= now

const DAY_MS = 86_400_000
/** 0 means under a day. Round, not ceil: `now` can trail the real time by up to 30s, and a 7-day link must not read "8 days". */
function daysLeft(expiresAt: string, now: number): number {
  const ms = Date.parse(expiresAt) - now
  return ms < DAY_MS ? 0 : Math.round(ms / DAY_MS)
}

export function expiryLabel(expiresAt: string | null, now: number): string {
  if (!expiresAt) return 'Never expires'
  if (isExpired(expiresAt, now)) return 'Stopped'
  const days = daysLeft(expiresAt, now)
  return days ? `Expires in ${plural(days, 'day')}` : 'Expires within a day'
}

/** The same, short enough for the "leave it as it is" chip. */
export function timeLeft(expiresAt: string, now: number): string {
  if (isExpired(expiresAt, now)) return 'Stopped'
  const days = daysLeft(expiresAt, now)
  return days ? `${plural(days, 'day')} left` : 'Under a day left'
}

export const nf = new Intl.NumberFormat()
export const plural = (n: number, word: string) => `${nf.format(n)} ${word}${n === 1 ? '' : 's'}`
export const displayUrl = (url: string) => url.replace(/^https?:\/\//, '')
