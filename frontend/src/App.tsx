import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'

// ---------- API contract (mirrors backend/app/schemas.py) ----------

interface ShortLink {
  long_url: string
  short_code: string
  short_url: string
  click_count: number
  created_at: string
  expires_at: string | null
}

interface AnalyticsResponse {
  items: ShortLink[]
  total_clicks: number
}

interface ValidationIssue {
  loc?: Array<string | number>
  msg?: string
}

interface ApiErrorBody {
  detail?: string | ValidationIssue[]
}

interface ShortenPayload {
  long_url: string
  custom_alias?: string
}

type Field = 'url' | 'alias'
type FieldError = { field: Field; message: string }
type LoadStatus = 'idle' | 'loading' | 'ok' | 'error'

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const STORAGE_CODES = 'ziplnk-codes'
const STORAGE_THEME = 'ziplnk-theme'
const POLL_MS = 5000
const COPY_RESET_MS = 1500
const MAX_HISTORY = 100 // backend accepts at most 100 codes per analytics call
const ALIAS_RE = /^[A-Za-z0-9_-]{3,32}$/
const SPRING: Transition = { type: 'spring', bounce: 0.1, duration: 0.45 }

// ---------- storage (wrapped: private mode / blocked storage must not break the app) ----------

function readCodes(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_CODES) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === 'string') : []
  } catch {
    return []
  }
}

function writeCodes(codes: string[]): void {
  try {
    localStorage.setItem(STORAGE_CODES, JSON.stringify(codes))
  } catch {
    /* history just won't persist */
  }
}

// ---------- API ----------

async function apiShorten(body: ShortenPayload): Promise<ShortLink> {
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

async function apiAnalytics(codes: string[]): Promise<AnalyticsResponse> {
  const params = new URLSearchParams({ limit: String(MAX_HISTORY) })
  codes.forEach((c) => params.append('codes', c))
  const res = await fetch(`${API_URL}/api/v1/analytics?${params}`)
  if (!res.ok) throw new Error(`analytics ${res.status}`)
  return (await res.json()) as AnalyticsResponse
}

function errorMessage(status: number, data: ApiErrorBody): string {
  if (status === 409) return typeof data.detail === 'string' ? data.detail : 'Alias already taken.'
  if (status === 422 && Array.isArray(data.detail)) {
    const first = data.detail[0]
    if (first?.loc?.at(-1) === 'custom_alias') return 'Alias: 3–32 chars, a–z 0–9 - _, not reserved.'
    return (first?.msg ?? 'Invalid URL.').replace(/^Value error, /, '')
  }
  return 'Server error. Try again.'
}

// ---------- helpers ----------

function normalizeUrl(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
}

/** Compact, telemetry-style age: now, 4m, 3h, 2d, Nov 2. */
function age(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 45) return 'now'
  if (s < 3600) return `${Math.round(s / 60)}m`
  if (s < 86400) return `${Math.round(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const nf = new Intl.NumberFormat()
const plural = (n: number, word: string) => `${nf.format(n)} ${word}${n === 1 ? '' : 's'}`
const displayUrl = (url: string) => url.replace(/^https?:\/\//, '')
const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// ---------- icons (lucide geometry, 2px stroke) ----------

function Icon({ children, size = 16, className = '' }: { children: ReactNode; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  )
}
type IconProps = { size?: number; className?: string }
const LinkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </Icon>
)
// Brand mark: a Z that finishes as a forward arrow (short link → destination).
const ZMarkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.5 6.5h11l-11 11h8.5" />
    <path d="m12.5 14 3 3.5-3 3.5" />
  </Icon>
)
const MoonIcon = (p: IconProps) => <Icon {...p}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></Icon>
const SunIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </Icon>
)
const ArrowIcon = (p: IconProps) => <Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
const CopyIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect width="14" height="14" x="8" y="8" rx="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </Icon>
)
const CheckIcon = (p: IconProps) => <Icon {...p}><path d="M20 6 9 17l-5-5" /></Icon>
const AlertIcon = (p: IconProps) => <Icon {...p}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></Icon>

// ---------- hooks ----------

function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem(STORAGE_THEME, dark ? 'dark' : 'light')
    } catch {
      /* preference just won't persist */
    }
  }, [dark])
  return [dark, () => setDark((d) => !d)]
}

/** Keeps click counts live: polls while the tab is visible, refreshes immediately on return. */
function useAnalytics(codes: string[]): { links: ShortLink[]; status: LoadStatus } {
  const [links, setLinks] = useState<ShortLink[]>([])
  const [status, setStatus] = useState<LoadStatus>('idle')
  const key = codes.join(',')

  const refresh = useCallback(async () => {
    if (!key) {
      setLinks([])
      setStatus('ok')
      return
    }
    try {
      const data = await apiAnalytics(key.split(','))
      setLinks(data.items)
      setStatus('ok')
    } catch {
      setStatus('error')
    }
  }, [key])

  useEffect(() => {
    setStatus((s) => (s === 'idle' ? 'loading' : s))
    void refresh()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  return { links, status }
}

function useClipboard(announce: (message: string) => void): [string | null, (text: string) => Promise<void>] {
  const [copied, setCopied] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      announce(`Copied ${displayUrl(text)}`)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(null), COPY_RESET_MS)
    } catch {
      announce("Couldn't copy. Select the link and copy it manually.")
    }
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return [copied, copy]
}

// ---------- primitives ----------

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-[4px] border border-line px-1 font-mono text-[10px] text-muted">
      {children}
    </kbd>
  )
}

/** Live telemetry: a pulsing node next to a monospace count. */
function Telemetry({ count, unit }: { count: number; unit: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-live tabular-nums">
      <span className="relative flex size-1.5" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-live motion-safe:animate-[neon_1.8s_cubic-bezier(0,0,0.2,1)_infinite]" />
        <span className="relative size-1.5 rounded-full bg-live shadow-[0_0_6px_var(--live)]" />
      </span>
      <span key={count} className="inline-block motion-safe:animate-[bump_450ms_var(--ease-out-expo)]">
        {plural(count, unit)}
      </span>
    </span>
  )
}

/** Copy morphs into a "Copied!" validation badge (width animates via layout), then resets. */
function CopyButton({ text, copied, onCopy }: { text: string; copied: string | null; onCopy: (t: string) => void }) {
  const done = copied === text
  return (
    <motion.button
      layout
      transition={SPRING}
      type="button"
      onClick={() => onCopy(text)}
      aria-label={`Copy ${displayUrl(text)}`}
      className={`relative isolate inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-md border px-2.5 font-mono text-[11px] transition-colors duration-200 sm:h-7 sm:min-w-0 ${done ? 'border-live/40 bg-live/10 text-live' : 'border-transparent text-muted hover:border-line hover:bg-field hover:text-ink'}`}
    >
      <AnimatePresence>
        {done && (
          <motion.span
            key="ripple"
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-live"
            initial={{ opacity: 0.35, scale: 0.15 }}
            animate={{ opacity: 0, scale: 2.4 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={done ? 'done' : 'idle'}
          className="inline-flex items-center gap-1.5"
          initial={{ opacity: 0, y: done ? 6 : -6, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: done ? -6 : 6, filter: 'blur(2px)' }}
          transition={SPRING}
        >
          {done ? <CheckIcon size={12} className="[stroke-width:2.75]" /> : <CopyIcon size={12} />}
          <span className={done ? '' : 'sr-only sm:not-sr-only'}>{done ? 'Copied!' : 'copy'}</span>
        </motion.span>
      </AnimatePresence>
    </motion.button>
  )
}

/** File glyph with a folded corner and the host initial: structural geometry, no network fetch. */
function FileGlyph({ url }: { url: string }) {
  const initial = hostOf(url).charAt(0).toUpperCase()
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden="true" className="shrink-0">
      <path d="M3.5 1.5h13l7 7v18a2 2 0 0 1-2 2h-18a2 2 0 0 1-2-2v-23a2 2 0 0 1 2-2Z" fill="var(--field)" stroke="var(--line-strong)" />
      <path d="M16.5 1.5v5a2 2 0 0 0 2 2h5" fill="none" stroke="var(--line-strong)" />
      <text x="12.5" y="21" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fontWeight="600" fill="var(--muted)">
        {initial}
      </text>
    </svg>
  )
}

/** Section transition: a node rail. One node per link (max 4) and a live packet travelling along it. */
function NodeRail({ nodes }: { nodes: number }) {
  const reduce = useReducedMotion()
  const n = Math.min(nodes, 4)
  return (
    <div className="group relative h-4 min-w-12 flex-1" aria-hidden="true">
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line transition-colors duration-300 group-hover:bg-line-strong" />
      {Array.from({ length: n + 2 }, (_, i) => {
        const edge = i === 0 || i === n + 1
        return (
          <span
            key={i}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-300 ease-out-expo group-hover:scale-125 ${edge ? 'size-[5px] bg-faint' : 'size-[5px] border border-line-strong bg-bg'}`}
            style={{ left: `${(i / (n + 1)) * 100}%` }}
          />
        )
      })}
      {!reduce && n > 0 && (
        <span className="absolute inset-0 animate-[travel_3.2s_cubic-bezier(0.65,0,0.35,1)_infinite]">
          <span className="absolute top-1/2 left-0 size-1 -translate-y-1/2 rounded-full bg-live shadow-[0_0_6px_var(--live)]" />
        </span>
      )}
    </div>
  )
}

// ---------- sections ----------

function Header({ dark, onToggleTheme }: { dark: boolean; onToggleTheme: () => void }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-12 max-w-[640px] items-center justify-between px-4">
        <a href="/" className="flex items-center gap-2 text-[14px] font-semibold tracking-tight">
          <span className="flex size-5 items-center justify-center rounded-[4px] bg-ink text-bg">
            <ZMarkIcon size={13} className="[stroke-width:2.75]" />
          </span>
          ZipLnk
        </a>
        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-[11px] text-faint sm:inline">{displayUrl(API_URL)}</span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="-mr-2 flex size-11 items-center justify-center rounded-md text-muted transition-colors hover:bg-field hover:text-ink sm:size-8"
          >
            {dark ? <SunIcon size={15} /> : <MoonIcon size={15} />}
          </button>
        </div>
      </div>
    </header>
  )
}

function CommandBar({ onCreated, copied, onCopy }: { onCreated: (link: ShortLink) => void; copied: string | null; onCopy: (t: string) => void }) {
  const [url, setUrl] = useState('')
  const [alias, setAlias] = useState('')
  const [aliasOpen, setAliasOpen] = useState(false)
  const [error, setError] = useState<FieldError | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ShortLink | null>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const aliasRef = useRef<HTMLInputElement>(null)
  const ids = useId()
  const messageId = `${ids}-message`
  const host = displayUrl(API_URL)

  // "/" focuses the bar from anywhere, like a command palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key !== '/' || e.metaKey || e.ctrlKey || t?.closest('input, textarea, [contenteditable="true"]')) return
      e.preventDefault()
      urlRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function fail(field: Field, message: string) {
    if (field === 'alias') setAliasOpen(true)
    setError({ field, message })
    ;(field === 'alias' ? aliasRef : urlRef).current?.focus()
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const longUrl = normalizeUrl(url)
    const customAlias = aliasOpen ? alias.trim() : ''
    if (!longUrl) return fail('url', 'Paste a URL.')
    if (customAlias && !ALIAS_RE.test(customAlias)) return fail('alias', 'Alias: 3–32 chars, a–z 0–9 - _')

    setBusy(true)
    setError(null)
    try {
      const link = await apiShorten({ long_url: longUrl, ...(customAlias ? { custom_alias: customAlias } : {}) })
      setResult(link)
      setUrl('')
      setAlias('')
      onCreated(link)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Server error. Try again.'
      fail(/alias/i.test(message) ? 'alias' : 'url', message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="relative">
      {/* z-10 + solid bg: the result tray slides out from underneath this bar */}
      <div
        className={`relative z-10 rounded-md border bg-bg transition-[border-color,box-shadow] duration-200 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent ${error ? 'border-accent ring-1 ring-accent' : 'border-line-strong'}`}
      >
        <div className="relative flex h-12 items-center gap-1 pr-1.5">
          <LinkIcon size={14} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
          <label htmlFor={`${ids}-url`} className="sr-only">Long URL</label>
          <input
            ref={urlRef}
            id={`${ids}-url`}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value)
              if (error?.field === 'url') setError(null)
            }}
            aria-invalid={error?.field === 'url'}
            aria-describedby={error ? messageId : undefined}
            className="h-full min-w-0 flex-1 bg-transparent pl-9 font-mono text-[13px] text-ink outline-none placeholder:text-faint focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={() => setAliasOpen((o) => !o)}
            aria-expanded={aliasOpen}
            aria-controls={`${ids}-alias-panel`}
            aria-label="Custom alias"
            className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-md px-2 font-mono text-[11px] transition-colors sm:h-8 ${aliasOpen ? 'bg-field text-ink' : 'text-faint hover:bg-field hover:text-ink'}`}
          >
            /alias
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md bg-neutral-100 px-4 py-2 text-xs font-semibold text-black ring-1 ring-black/5 transition-all duration-200 hover:bg-neutral-200 active:scale-[0.97] disabled:cursor-progress disabled:opacity-60 sm:h-8 dark:ring-0 dark:hover:bg-white"
          >
            <span className="hidden sm:inline">{busy ? 'Shortening' : 'Shorten'}</span>
            <span className="sr-only sm:hidden">Shorten</span>
            <ArrowIcon size={13} className={busy ? 'motion-safe:animate-pulse' : ''} />
          </button>
        </div>

        {/* grid-rows 0fr→1fr animates to the panel's natural height without measuring it */}
        <div
          id={`${ids}-alias-panel`}
          inert={!aliasOpen}
          className={`grid transition-[grid-template-rows] duration-300 ease-out-expo motion-reduce:transition-none ${aliasOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
        >
          <div className="overflow-hidden">
            <div className="flex h-10 items-center border-t border-line px-3.5 font-mono text-[12px]">
              <span className="text-faint" aria-hidden="true">{host}/</span>
              <label htmlFor={`${ids}-alias`} className="sr-only">Custom alias (3–32 letters, numbers, - or _)</label>
              <input
                ref={aliasRef}
                id={`${ids}-alias`}
                type="text"
                autoComplete="off"
                spellCheck={false}
                maxLength={32}
                placeholder="alias"
                value={alias}
                onChange={(e) => {
                  setAlias(e.target.value)
                  if (error?.field === 'alias') setError(null)
                }}
                aria-invalid={error?.field === 'alias'}
                aria-describedby={error ? messageId : undefined}
                className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-faint focus-visible:outline-none"
              />
              <span className="text-[10px] text-faint">[a-z0-9_-]{'{3,32}'}</span>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence mode="popLayout">
        {result && (
          <motion.div
            key={result.short_code}
            initial={{ opacity: 0, y: -18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={SPRING}
            style={{ transformOrigin: 'top center' }}
            className="relative z-0 mx-2 -mt-px flex items-center justify-between gap-3 rounded-b-md border border-t-0 border-line bg-field py-1.5 pr-1.5 pl-3.5"
          >
            <span className="flex min-w-0 items-center gap-2 font-mono text-[12px]">
              <span className="text-live" aria-hidden="true">201</span>
              <a
                href={result.short_url}
                target="_blank"
                rel="noreferrer"
                className="truncate font-medium tracking-tight text-ink underline-offset-4 hover:underline dark:text-neutral-200"
              >
                {displayUrl(result.short_url)}
              </a>
            </span>
            <CopyButton text={result.short_url} copied={copied} onCopy={onCopy} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-2 flex min-h-5 items-center justify-between gap-3 font-mono text-[11px] text-faint">
        {error ? (
          <p id={messageId} className="inline-flex items-center gap-1.5 text-accent">
            <AlertIcon size={12} className="shrink-0" />
            {error.message}
          </p>
        ) : (
          <span>302 · tracked</span>
        )}
        <span className="hidden items-center gap-1.5 sm:inline-flex" aria-hidden="true">
          <Kbd>/</Kbd> focus <Kbd>↵</Kbd> shorten
        </span>
      </div>
    </form>
  )
}

function LinkRow({ link, now, copied, onCopy }: { link: ShortLink; now: number; copied: string | null; onCopy: (t: string) => void }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={SPRING}
      className="flex items-center gap-3 bg-bg py-2 pr-1.5 pl-3 transition-colors duration-150 hover:bg-field"
    >
      <FileGlyph url={link.long_url} />
      <div className="min-w-0 flex-1">
        <a
          href={link.short_url}
          target="_blank"
          rel="noreferrer"
          className="block truncate font-mono text-[13px] font-medium tracking-tight text-ink underline-offset-4 hover:underline dark:text-neutral-200"
        >
          /{link.short_code}
        </a>
        <span className="block truncate text-[12px] text-neutral-500 dark:text-faint" title={link.long_url}>
          {displayUrl(link.long_url)}
        </span>
      </div>
      <time dateTime={link.created_at} className="hidden w-10 shrink-0 text-right font-mono text-[11px] text-faint sm:block">
        {age(link.created_at, now)}
      </time>
      <Telemetry count={link.click_count} unit="click" />
      <CopyButton text={link.short_url} copied={copied} onCopy={onCopy} />
    </motion.li>
  )
}

function Links({ links, status, copied, onCopy }: { links: ShortLink[]; status: LoadStatus; copied: string | null; onCopy: (t: string) => void }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  const total = links.reduce((sum, l) => sum + l.click_count, 0)

  return (
    <section aria-labelledby="links-heading" className="mt-12">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="links-heading" className="shrink-0 text-[13px] font-semibold tracking-tight">Links</h2>
        <NodeRail nodes={links.length} />
        <span className="shrink-0 font-mono text-[11px] text-faint tabular-nums">
          {links.length > 0 ? <Telemetry count={total} unit="click" /> : 'local'}
        </span>
      </div>

      {status === 'error' && (
        <p className="mb-2 inline-flex items-center gap-1.5 font-mono text-[11px] text-accent">
          <AlertIcon size={12} /> telemetry offline · retrying
        </p>
      )}

      {status === 'loading' && links.length === 0 ? (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line" aria-busy="true" aria-label="Loading links">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2.5">
              <span className="h-[30px] w-[26px] rounded-[3px] bg-field motion-safe:animate-pulse" />
              <span className="h-2.5 flex-1 rounded-sm bg-field motion-safe:animate-pulse" />
            </li>
          ))}
        </ul>
      ) : links.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-md border border-dashed border-line py-8 font-mono text-[11px] text-faint">
          <span className="size-[5px] rounded-full bg-faint" aria-hidden="true" />
          0 links
        </div>
      ) : (
        <motion.ul layout transition={SPRING} className="divide-y divide-line overflow-hidden rounded-md border border-line">
          <AnimatePresence initial={false}>
            {links.map((link) => (
              <LinkRow key={link.short_code} link={link} now={now} copied={copied} onCopy={onCopy} />
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </section>
  )
}

export default function App() {
  const [dark, toggleTheme] = useTheme()
  const [codes, setCodes] = useState<string[]>(readCodes)
  const { links, status } = useAnalytics(codes) // re-fetches when codes change
  const [announcement, setAnnouncement] = useState('')
  const [copied, copy] = useClipboard(setAnnouncement)

  const onCreated = (link: ShortLink) => {
    setAnnouncement(`Short link created: ${displayUrl(link.short_url)}`)
    setCodes((prev) => {
      const next = [link.short_code, ...prev.filter((c) => c !== link.short_code)].slice(0, MAX_HISTORY)
      writeCodes(next)
      return next
    })
  }

  return (
    <div className="min-h-dvh bg-bg font-sans text-ink">
      <Header dark={dark} onToggleTheme={toggleTheme} />
      <main className="mx-auto max-w-[640px] px-4 pt-16 pb-16 sm:pt-24">
        <h1 className="mb-6 text-[32px] leading-none font-semibold tracking-tighter sm:text-[40px]">Shorten a link.</h1>
        <CommandBar onCreated={onCreated} copied={copied} onCopy={(t) => void copy(t)} />
        <Links links={links} status={status} copied={copied} onCopy={(t) => void copy(t)} />
      </main>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}
