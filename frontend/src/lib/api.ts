// API contract and client. Types mirror backend/app/schemas.py.

export interface ShortLink {
  long_url: string
  short_code: string
  short_url: string
  click_count: number
  created_at: string
  expires_at: string | null
}

export interface AnalyticsResponse {
  items: ShortLink[]
  total_clicks: number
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

export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
export const MAX_HISTORY = 100 // backend accepts at most 100 codes per analytics call
export const ALIAS_RE = /^[A-Za-z0-9_-]{3,32}$/
const STORAGE_CODES = 'ziplnk-codes'

// ---------- storage (wrapped: private mode / blocked storage must not break the app) ----------

export function readCodes(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_CODES) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === 'string') : []
  } catch {
    return []
  }
}

export function writeCodes(codes: string[]): void {
  try {
    localStorage.setItem(STORAGE_CODES, JSON.stringify(codes))
  } catch {
    /* history just won't persist */
  }
}

// ---------- requests ----------

export async function apiShorten(body: ShortenPayload): Promise<ShortLink> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/api/v1/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error("Can't reach ZipLnk. Check your connection.")
  }
  const data = (await res.json().catch(() => ({}))) as ShortLink & ApiErrorBody
  if (res.ok) return data
  throw new Error(errorMessage(res.status, data))
}

export async function apiAnalytics(codes: string[]): Promise<AnalyticsResponse> {
  const params = new URLSearchParams({ limit: String(MAX_HISTORY) })
  codes.forEach((c) => params.append('codes', c))
  const res = await fetch(`${API_URL}/api/v1/analytics?${params}`)
  if (!res.ok) throw new Error(`analytics ${res.status}`)
  return (await res.json()) as AnalyticsResponse
}

export function errorMessage(status: number, data: ApiErrorBody): string {
  if (status === 409) return typeof data.detail === 'string' ? data.detail : 'Alias already taken.'
  if (status === 422 && Array.isArray(data.detail)) {
    const first = data.detail[0]
    if (first?.loc?.at(-1) === 'custom_alias') return 'Alias: 3–32 chars, a–z 0–9 - _, not reserved.'
    return (first?.msg ?? 'Invalid URL.').replace(/^Value error, /, '')
  }
  if (status === 429) return 'Too many links at once. Wait a minute.'
  return 'Server error. Try again.'
}
