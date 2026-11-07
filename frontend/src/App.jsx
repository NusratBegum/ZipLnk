import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const STORAGE_CODES = 'ziplnk-codes'
const STORAGE_THEME = 'ziplnk-theme'
const POLL_MS = 5000
const MAX_HISTORY = 100 // backend accepts at most 100 codes per analytics call
const ALIAS_RE = /^[A-Za-z0-9_-]{3,32}$/

// ---------- storage (wrapped: private mode / blocked storage must not break the app) ----------

function readCodes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_CODES) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((c) => typeof c === 'string') : []
  } catch {
    return []
  }
}

function writeCodes(codes) {
  try {
    localStorage.setItem(STORAGE_CODES, JSON.stringify(codes))
  } catch {
    /* history just won't persist */
  }
}

// ---------- API ----------

async function apiShorten(body) {
  let res
  try {
    res = await fetch(`${API_URL}/api/v1/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error("Can't reach ZipLnk. Check your connection and try again.")
  }
  const data = await res.json().catch(() => ({}))
  if (res.ok) return data
  throw new Error(errorMessage(res.status, data))
}

async function apiAnalytics(codes) {
  const params = new URLSearchParams({ limit: String(MAX_HISTORY) })
  codes.forEach((c) => params.append('codes', c))
  const res = await fetch(`${API_URL}/api/v1/analytics?${params}`)
  if (!res.ok) throw new Error(`analytics ${res.status}`)
  return res.json()
}

function errorMessage(status, data) {
  if (status === 409) return data.detail ?? 'That alias is already taken. Try another one.'
  if (status === 422 && Array.isArray(data.detail)) {
    const first = data.detail[0] ?? {}
    const field = first.loc?.at(-1)
    if (field === 'custom_alias') return 'Alias must be 3–32 characters: letters, numbers, - or _, and not a reserved word.'
    return (first.msg ?? 'That URL is not valid.').replace(/^Value error, /, '')
  }
  return 'Something went wrong on our side. Try again in a moment.'
}

// ---------- helpers ----------

function normalizeUrl(raw) {
  const value = raw.trim()
  if (!value) return ''
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
function relativeTime(iso, now) {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 45) return 'Just now'
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour')
  if (abs < 7 * 86400) return rtf.format(Math.round(seconds / 86400), 'day')
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const nf = new Intl.NumberFormat()
const clicksLabel = (n) => `${nf.format(n)} ${n === 1 ? 'click' : 'clicks'}`
const displayUrl = (url) => url.replace(/^https?:\/\//, '')

// ---------- icons (lucide paths, 2px stroke) ----------

function Icon({ children, size = 16, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  )
}
const LinkIcon = (p) => (
  <Icon {...p}>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </Icon>
)
// Brand mark: a Z that finishes as a forward arrow (short link → destination).
const ZMarkIcon = (p) => (
  <Icon {...p}>
    <path d="M6.5 6.5h11l-11 11h8.5" />
    <path d="m12.5 14 3 3.5-3 3.5" />
  </Icon>
)
const MoonIcon = (p) => <Icon {...p}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></Icon>
const SunIcon = (p) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </Icon>
)
const ArrowIcon = (p) => <Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
const CopyIcon = (p) => (
  <Icon {...p}>
    <rect width="14" height="14" x="8" y="8" rx="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </Icon>
)
const CheckIcon = (p) => <Icon {...p}><path d="M20 6 9 17l-5-5" /></Icon>
const AlertIcon = (p) => <Icon {...p}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></Icon>

// ---------- hooks ----------

function useTheme() {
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
function useAnalytics(codes) {
  const [links, setLinks] = useState([])
  const [status, setStatus] = useState('idle') // idle | loading | ok | error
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
    refresh()
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  return { links, status }
}

function useClipboard(announce) {
  const [copied, setCopied] = useState(null)
  const timer = useRef()
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      announce(`Copied ${displayUrl(text)}`)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(null), 1500)
    } catch {
      announce("Couldn't copy. Select the link and copy it manually.")
    }
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return [copied, copy]
}

// ---------- components ----------

const SPRING = { type: 'spring', stiffness: 420, damping: 30, mass: 0.8 }
const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function Header({ dark, onToggleTheme }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-14 max-w-[600px] items-center justify-between px-4">
        <a href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em]">
          <span className="flex size-6 items-center justify-center rounded-[5px] bg-ink text-bg">
            <ZMarkIcon size={15} className="[stroke-width:2.6]" />
          </span>
          ZipLnk
        </a>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="-mr-2 flex size-11 items-center justify-center rounded-md text-muted transition-colors hover:bg-field hover:text-ink sm:size-9"
        >
          {dark ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  )
}

/** Copy → check morph with an emerald ripple that fades out; resets after 1.5s. */
function CopyButton({ text, copied, onCopy, label }) {
  const done = copied === text
  return (
    <button
      type="button"
      onClick={() => onCopy(text)}
      aria-label={label}
      className={`relative isolate inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-md px-2.5 text-[12px] font-medium transition-colors duration-200 sm:h-8 sm:min-w-0 ${done ? 'bg-live/10 text-live' : 'text-muted hover:bg-field hover:text-ink'}`}
    >
      <AnimatePresence>
        {done && (
          <motion.span
            key="ripple"
            aria-hidden="true"
            className="absolute inset-0 -z-10 rounded-md bg-live"
            initial={{ opacity: 0.35, scale: 0.15 }}
            animate={{ opacity: 0, scale: 2.4 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        )}
      </AnimatePresence>
      <span className="relative grid size-[13px] place-items-center">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={done ? 'check' : 'copy'}
            className="grid place-items-center"
            initial={{ opacity: 0, scale: 0.4, rotate: done ? -60 : 0 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.4 }}
            transition={SPRING}
          >
            {done ? <CheckIcon size={13} className="[stroke-width:2.5]" /> : <CopyIcon size={13} />}
          </motion.span>
        </AnimatePresence>
      </span>
      <span className={done ? '' : 'sr-only sm:not-sr-only'}>{done ? 'Copied!' : 'Copy'}</span>
    </button>
  )
}

function CommandBar({ onCreated, copied, onCopy }) {
  const [url, setUrl] = useState('')
  const [alias, setAlias] = useState('')
  const [aliasOpen, setAliasOpen] = useState(false)
  const [error, setError] = useState(null) // { field: 'url' | 'alias', message }
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const urlRef = useRef(null)
  const aliasRef = useRef(null)
  const ids = useId()
  const host = displayUrl(API_URL)

  const submit = async (event) => {
    event.preventDefault()
    const longUrl = normalizeUrl(url)
    const customAlias = aliasOpen ? alias.trim() : ''

    if (!longUrl) return fail('url', 'Paste a URL to shorten.')
    if (customAlias && !ALIAS_RE.test(customAlias)) {
      return fail('alias', 'Use 3–32 characters: letters, numbers, - or _.')
    }

    setBusy(true)
    setError(null)
    try {
      const link = await apiShorten({ long_url: longUrl, ...(customAlias && { custom_alias: customAlias }) })
      setResult(link)
      setUrl('')
      setAlias('')
      onCreated(link)
    } catch (err) {
      fail(/alias/i.test(err.message) ? 'alias' : 'url', err.message)
    } finally {
      setBusy(false)
    }
  }

  function fail(field, message) {
    if (field === 'alias') setAliasOpen(true)
    setError({ field, message })
    ;(field === 'alias' ? aliasRef : urlRef).current?.focus()
  }

  const messageId = `${ids}-message`

  return (
    <form onSubmit={submit} noValidate className="relative mt-6">
      {/* z-10 + solid bg: the result tray slides out from underneath this bar */}
      <div
        className={`relative z-10 rounded-md border bg-bg transition-[border-color,box-shadow] duration-200 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent ${error ? 'border-accent ring-1 ring-accent' : 'border-line-strong'}`}
      >
        <div className="relative flex h-12 items-center gap-1 pr-1.5">
          <LinkIcon size={15} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
          <label htmlFor={`${ids}-url`} className="sr-only">Long URL</label>
          <input
            ref={urlRef}
            id={`${ids}-url`}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck="false"
            placeholder="Paste a long URL to shorten and track clicks"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value)
              if (error?.field === 'url') setError(null)
            }}
            aria-invalid={error?.field === 'url'}
            aria-describedby={error ? messageId : undefined}
            className="h-full min-w-0 flex-1 bg-transparent pl-10 text-[14px] text-ink outline-none placeholder:text-[12px] placeholder:text-faint focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={() => setAliasOpen((o) => !o)}
            aria-expanded={aliasOpen}
            aria-controls={`${ids}-alias-panel`}
            aria-label="Custom alias"
            className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-md px-2 font-mono text-[12px] transition-colors sm:h-8 ${aliasOpen ? 'bg-field text-ink' : 'text-faint hover:bg-field hover:text-ink'}`}
          >
            <span aria-hidden="true">/</span>
            <span aria-hidden="true" className="hidden sm:inline">alias</span>
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md bg-neutral-100 px-4 py-2 text-xs font-semibold text-black ring-1 ring-black/5 transition-all duration-200 hover:bg-neutral-200 active:scale-[0.97] disabled:cursor-progress disabled:opacity-60 sm:h-auto dark:ring-0 dark:hover:bg-white"
          >
            {busy ? 'Shortening' : 'Shorten'}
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
            <div className="flex h-11 items-center border-t border-line px-3.5 font-mono text-[12px]">
              <span className="text-faint" aria-hidden="true">{host}/</span>
              <label htmlFor={`${ids}-alias`} className="sr-only">Custom alias (3–32 letters, numbers, - or _)</label>
              <input
                ref={aliasRef}
                id={`${ids}-alias`}
                type="text"
                autoComplete="off"
                spellCheck="false"
                maxLength={32}
                placeholder="your-alias"
                value={alias}
                onChange={(e) => {
                  setAlias(e.target.value)
                  if (error?.field === 'alias') setError(null)
                }}
                aria-invalid={error?.field === 'alias'}
                aria-describedby={error ? messageId : undefined}
                className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-faint focus-visible:outline-none"
              />
              <span className="hidden text-[11px] text-faint sm:inline">3–32 · a–z 0–9 - _</span>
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
            className="relative z-0 mx-2 -mt-px flex items-center justify-between gap-3 rounded-b-md border border-t-0 border-line bg-field/60 py-1.5 pr-1.5 pl-3.5"
          >
            <a
              href={result.short_url}
              target="_blank"
              rel="noreferrer"
              className="min-w-0 truncate font-mono text-[13px] font-medium tracking-tight text-ink underline-offset-4 hover:underline dark:text-neutral-200"
            >
              {displayUrl(result.short_url)}
            </a>
            <CopyButton text={result.short_url} copied={copied} onCopy={onCopy} label={`Copy ${displayUrl(result.short_url)}`} />
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <p id={messageId} className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-accent">
          <AlertIcon size={13} className="shrink-0" />
          {error.message}
        </p>
      )}
    </form>
  )
}

/** Neon live dot + count. The count nudges each time a new click lands. */
function ClickBadge({ count }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-live tabular-nums">
      <span className="relative flex size-1.5" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-live motion-safe:animate-[neon_1.8s_cubic-bezier(0,0,0.2,1)_infinite]" />
        <span className="relative size-1.5 rounded-full bg-live shadow-[0_0_6px_var(--live)]" />
      </span>
      <span key={count} className="inline-block motion-safe:animate-[bump_450ms_var(--ease-out-expo)]">
        {clicksLabel(count)}
      </span>
    </span>
  )
}

/** Abstract link graph: two endpoints joined by a curve, one waypoint per link (max 3). Hover draws it in. */
function LinkGraph({ count }) {
  const reduce = useReducedMotion()
  const d = 'M8 20 C 44 -4, 84 44, 124 16'
  const bez = (t) => {
    const p = [[8, 20], [44, -4], [84, 44], [124, 16]]
    const m = 1 - t
    const c = [m ** 3, 3 * m * m * t, 3 * m * t * t, t ** 3]
    return [0, 1].map((i) => c.reduce((s, k, j) => s + k * p[j][i], 0))
  }
  const waypoints = Array.from({ length: Math.min(count, 3) }, (_, i) => bez((i + 1) / (Math.min(count, 3) + 1)))
  return (
    <motion.svg
      width="132" height="36" viewBox="0 0 132 36" fill="none" aria-hidden="true"
      initial="rest" animate="rest" whileHover="hover"
      className="text-faint"
    >
      <path d={d} stroke="var(--line-strong)" strokeWidth="1" strokeDasharray="2 3" />
      <motion.path
        d={d} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"
        variants={{ rest: { pathLength: 0.32 }, hover: { pathLength: 1 } }}
        transition={{ duration: reduce ? 0 : 0.7, ease: [0.16, 1, 0.3, 1] }}
      />
      {waypoints.map(([x, y], i) => (
        <motion.circle key={i} cx={x} cy={y} r="2" fill="var(--bg)" stroke="currentColor" strokeWidth="1"
          variants={{ rest: { scale: 1 }, hover: { scale: 1.5 } }} transition={{ ...SPRING, delay: reduce ? 0 : 0.08 * i }} style={{ transformOrigin: `${x}px ${y}px` }} />
      ))}
      <circle cx="8" cy="20" r="3" fill="var(--ink)" />
      <circle cx="124" cy="16" r="3" fill="var(--ink)" />
      {!reduce && count > 0 && (
        <circle r="1.75" fill="var(--live)">
          <animateMotion dur="2.6s" repeatCount="indefinite" path={d} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.4 0 0.2 1" />
        </circle>
      )}
    </motion.svg>
  )
}

function Favicon({ url }) {
  const host = hostOf(url)
  return (
    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-md border border-line bg-field font-mono text-[12px] font-semibold text-muted uppercase">
      {host.charAt(0)}
    </span>
  )
}

function LinkCard({ link, now, copied, onCopy }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={SPRING}
      title={`Created ${relativeTime(link.created_at, now).toLowerCase()}`}
      className="flex items-center gap-3 rounded-md border border-line py-2 pr-1.5 pl-2.5 transition-colors duration-200 hover:border-line-strong hover:bg-field/50"
    >
      <Favicon url={link.long_url} />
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
      <ClickBadge count={link.click_count} />
      <CopyButton text={link.short_url} copied={copied} onCopy={onCopy} label={`Copy ${displayUrl(link.short_url)}`} />
    </motion.li>
  )
}

function History({ links, status, copied, onCopy }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  const total = links.reduce((sum, l) => sum + l.click_count, 0)

  return (
    <section aria-labelledby="history-heading" className="mt-14">
      <div className="mb-3 flex items-center justify-between gap-4">
        <div>
          <h2 id="history-heading" className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Your links</h2>
          {links.length > 0 && (
            <p className="text-[11px] text-faint tabular-nums">
              {nf.format(links.length)} {links.length === 1 ? 'link' : 'links'} · {clicksLabel(total)}
            </p>
          )}
        </div>
        <LinkGraph count={links.length} />
      </div>

      {status === 'error' && (
        <p className="mb-3 inline-flex items-center gap-1.5 text-[12px] text-accent">
          <AlertIcon size={13} /> Couldn't refresh click counts. Retrying every few seconds.
        </p>
      )}

      {status === 'loading' && links.length === 0 ? (
        <ul className="space-y-2" aria-busy="true" aria-label="Loading your links">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 rounded-md border border-line p-2.5">
              <span className="size-8 rounded-md bg-field motion-safe:animate-pulse" />
              <span className="h-3 flex-1 rounded-sm bg-field motion-safe:animate-pulse" />
            </li>
          ))}
        </ul>
      ) : links.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-4 py-8 text-center text-[12px] text-faint">
          No links yet. Shortened links appear here with live click counts.
        </p>
      ) : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {links.map((link) => (
              <LinkCard key={link.short_code} link={link} now={now} copied={copied} onCopy={onCopy} />
            ))}
          </AnimatePresence>
        </ul>
      )}
      <p className="mt-4 text-[11px] text-faint">Only links created in this browser are shown.</p>
    </section>
  )
}

export default function App() {
  const [dark, toggleTheme] = useTheme()
  const [codes, setCodes] = useState(readCodes)
  const { links, status } = useAnalytics(codes) // re-fetches when codes change
  const [announcement, setAnnouncement] = useState('')
  const [copied, copy] = useClipboard(setAnnouncement)

  const onCreated = (link) => {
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
      <main className="mx-auto max-w-[600px] px-4 pt-16 pb-16 sm:pt-24">
        <h1 className="text-[32px] leading-none font-semibold tracking-[-0.04em] sm:text-[40px]">Shorten a link.</h1>
        <CommandBar onCreated={onCreated} copied={copied} onCopy={copy} />
        <History links={links} status={status} copied={copied} onCopy={copy} />
      </main>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}
