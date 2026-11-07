export function normalizeUrl(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
}

/** Compact, telemetry-style age: now, 4m, 3h, 2d, Nov 2. */
export function age(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 45) return 'now'
  if (s < 3600) return `${Math.round(s / 60)}m`
  if (s < 86400) return `${Math.round(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const nf = new Intl.NumberFormat()
export const plural = (n: number, word: string) => `${nf.format(n)} ${word}${n === 1 ? '' : 's'}`
export const displayUrl = (url: string) => url.replace(/^https?:\/\//, '')
export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
