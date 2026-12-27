// API contract and client. Types mirror backend/app/schemas.py.

export interface ShortLink {
  long_url: string
  short_code: string
  short_url: string
  click_count: number
  created_at: string
  expires_at: string | null
}

interface ValidationIssue {
  loc?: Array<string | number>
  msg?: string
}

export interface ApiErrorBody {
  detail?: string | ValidationIssue[]
}

export interface ShortenPayload {
  long_url: string
  custom_alias?: string
  expires_in_days?: number
}

/** Only the fields that are sent change. 0 days stops the link, null means it never expires. */
export interface LinkChanges {
  long_url?: string
  expires_in_days?: number | null
}

interface NamedClicks {
  name: string
  clicks: number
}

/** The last 30 days, UTC, oldest first. */
export interface LinkStats {
  clicks: number
  days: Array<{ day: string; clicks: number }>
  sources: NamedClicks[]
  devices: NamedClicks[]
}

export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
export const MAX_LINKS = 500 // the most one GET /links call returns
export const ALIAS_RE = /^[A-Za-z0-9_-]{3,32}$/

export type GetToken = (options?: { skipCache?: boolean }) => Promise<string | null>

/** Session tokens last a minute, so every request asks Clerk for the current one. A 401 gets one try with a fresh token. */
async function request(getToken: GetToken, path: string, init: RequestInit = {}): Promise<Response> {
  const send = async (skipCache: boolean) =>
    fetch(`${API_URL}/api/v1${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken({ skipCache })}` } })
  let res: Response
  try {
    res = await send(false)
    if (res.status === 401) res = await send(true)
  } catch {
    throw new Error('Can’t reach ZipLnk. Check your connection.')
  }
  if (res.ok) return res
  throw new Error(errorMessage(res.status, (await res.json().catch(() => ({}))) as ApiErrorBody))
}

export async function apiShorten(getToken: GetToken, body: ShortenPayload): Promise<ShortLink> {
  return (await (await request(getToken, '/shorten', { method: 'POST', body: JSON.stringify(body) })).json()) as ShortLink
}

/** Your links, newest first. */
export async function apiLinks(getToken: GetToken, limit: number): Promise<ShortLink[]> {
  return ((await (await request(getToken, `/links?limit=${limit}`)).json()) as { items: ShortLink[] }).items
}

export async function apiStats(getToken: GetToken, code: string): Promise<LinkStats> {
  return (await (await request(getToken, `/links/${code}/stats`)).json()) as LinkStats
}

export async function apiUpdate(getToken: GetToken, code: string, changes: LinkChanges): Promise<void> {
  await request(getToken, `/links/${code}`, { method: 'PATCH', body: JSON.stringify(changes) })
}

export async function apiDelete(getToken: GetToken, code: string): Promise<void> {
  await request(getToken, `/links/${code}`, { method: 'DELETE' })
}

export function errorMessage(status: number, data: ApiErrorBody): string {
  if (status === 401) return 'Your session ended. Reload the page and sign in again.'
  if (status === 404) return 'That link is already gone.'
  if (status === 409) return typeof data.detail === 'string' ? data.detail : 'Alias already taken.'
  if (status === 422 && Array.isArray(data.detail)) {
    const first = data.detail[0]
    if (first?.loc?.at(-1) === 'custom_alias') return 'Alias: 3–32 chars, a–z 0–9 - _, not reserved.'
    return (first?.msg ?? 'Invalid URL.').replace(/^Value error, /, '')
  }
  if (status === 429) return 'Too many links at once. Wait a minute.'
  return 'Server error. Try again.'
}
