import { useCallback, useEffect, useId, useRef, useState } from 'react'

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

function Icon({ children, size = 18, className = '' }) {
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
const ChevronIcon = (p) => <Icon {...p}><path d="m6 9 6 6 6-6" /></Icon>
const CopyIcon = (p) => (
  <Icon {...p}>
    <rect width="14" height="14" x="8" y="8" rx="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </Icon>
)
const CheckIcon = (p) => <Icon {...p}><path d="M20 6 9 17l-5-5" /></Icon>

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
      timer.current = setTimeout(() => setCopied(null), 1600)
    } catch {
      announce("Couldn't copy. Select the link and copy it manually.")
    }
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return [copied, copy]
}

// ---------- components ----------

function Header({ dark, onToggleTheme }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-16 max-w-[880px] items-center justify-between px-4 sm:px-6 lg:px-0">
        <a href="/" className="flex items-center gap-2.5 rounded-lg text-lg font-semibold tracking-[-0.02em]">
          <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-on-accent">
            <ZMarkIcon size={17} className="[stroke-width:2.6]" />
          </span>
          ZipLnk
        </a>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex size-11 items-center justify-center rounded-xl border border-line text-muted transition-colors hover:bg-field hover:text-ink sm:size-9"
        >
          {dark ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  )
}

function CopyButton({ text, copied, onCopy, label }) {
  const done = copied === text
  return (
    <button
      type="button"
      onClick={() => onCopy(text)}
      aria-label={label}
      className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-medium text-ink transition-colors hover:bg-field sm:h-9"
    >
      {done ? <CheckIcon size={14} className="text-accent" /> : <CopyIcon size={14} className="text-muted" />}
      {done ? 'Copied' : 'Copy'}
    </button>
  )
}

function ShortenCard({ onCreated, copied, onCopy }) {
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
      const isAlias = /alias/i.test(err.message)
      fail(isAlias ? 'alias' : 'url', err.message)
    } finally {
      setBusy(false)
    }
  }

  function fail(field, message) {
    if (field === 'alias') setAliasOpen(true)
    setError({ field, message })
    ;(field === 'alias' ? aliasRef : urlRef).current?.focus()
  }

  const urlError = error?.field === 'url' ? error.message : null
  const aliasError = error?.field === 'alias' ? error.message : null

  return (
    <form
      onSubmit={submit}
      noValidate
      className="mt-7 rounded-2xl border border-line bg-surface p-4 sm:mt-8 shadow-[0_1px_2px_rgb(28_25_23/0.04),0_8px_24px_-12px_rgb(28_25_23/0.12)] sm:p-5 dark:shadow-none"
    >
      <label htmlFor={`${ids}-url`} className="sr-only">Long URL</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div
          className={`flex h-13 items-center gap-2.5 sm:flex-1 rounded-xl border bg-field px-4 transition-colors focus-within:border-ink/40 ${urlError ? 'border-danger' : 'border-line'}`}
        >
          <LinkIcon className="shrink-0 text-faint" />
          <input
            ref={urlRef}
            id={`${ids}-url`}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck="false"
            placeholder="Paste a long URL"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value)
              if (urlError) setError(null)
            }}
            aria-invalid={Boolean(urlError)}
            aria-describedby={urlError ? `${ids}-url-error` : undefined}
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-faint focus-visible:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="h-13 rounded-xl bg-btn px-6 text-[15px] font-semibold text-btn-ink transition-opacity hover:opacity-90 disabled:cursor-progress disabled:opacity-60"
        >
          {busy ? 'Shortening…' : 'Shorten'}
        </button>
      </div>
      {urlError && (
        <p id={`${ids}-url-error`} className="mt-2 text-sm text-danger">{urlError}</p>
      )}

      <button
        type="button"
        onClick={() => setAliasOpen((o) => !o)}
        aria-expanded={aliasOpen}
        aria-controls={`${ids}-alias-panel`}
        className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-muted transition-colors hover:text-ink sm:min-h-9"
      >
        Custom alias
        <ChevronIcon size={16} className={`transition-transform duration-200 motion-reduce:transition-none ${aliasOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* grid-rows 0fr→1fr animates to the panel's natural height without measuring it */}
      <div
        id={`${ids}-alias-panel`}
        inert={!aliasOpen}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${aliasOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <div className="overflow-hidden">
          <div className="pt-2">
            <label htmlFor={`${ids}-alias`} className="sr-only">Custom alias</label>
            <div
              className={`flex h-11 overflow-hidden rounded-[10px] border transition-colors focus-within:border-ink/40 ${aliasError ? 'border-danger' : 'border-line'}`}
            >
              <span className="flex items-center border-r border-line bg-field px-3 font-mono text-sm text-faint">
                {host}/
              </span>
              <input
                ref={aliasRef}
                id={`${ids}-alias`}
                type="text"
                autoComplete="off"
                spellCheck="false"
                maxLength={32}
                placeholder="spring-sale"
                value={alias}
                onChange={(e) => {
                  setAlias(e.target.value)
                  if (aliasError) setError(null)
                }}
                aria-invalid={Boolean(aliasError)}
                aria-describedby={`${ids}-alias-hint`}
                className="min-w-0 flex-1 bg-surface px-3 font-mono text-sm text-ink outline-none placeholder:text-faint focus-visible:outline-none"
              />
            </div>
            <p id={`${ids}-alias-hint`} className={`mt-1.5 text-[13px] ${aliasError ? 'text-danger' : 'text-faint'}`}>
              {aliasError ?? '3–32 characters: letters, numbers, - and _'}
            </p>
          </div>
        </div>
      </div>

      {result && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line py-2.5 pr-2.5 pl-4">
          <a
            href={result.short_url}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 truncate font-mono text-[15px] font-medium underline-offset-4 hover:underline"
          >
            {displayUrl(result.short_url)}
          </a>
          <CopyButton text={result.short_url} copied={copied} onCopy={onCopy} label={`Copy ${displayUrl(result.short_url)}`} />
        </div>
      )}
    </form>
  )
}

function ClickBadge({ count }) {
  // Re-keying on count replays the bump animation each time a new click lands.
  return (
    <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full border border-line px-2.5 text-[13px] font-medium text-ink tabular-nums">
      <span className="relative flex size-1.5">
        <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-40 motion-reduce:hidden [animation-iteration-count:1]" key={`p${count}`} />
        <span className="relative size-1.5 rounded-full bg-accent" />
      </span>
      <span key={count} className="inline-block motion-safe:animate-[bump_400ms_cubic-bezier(0.16,1,0.3,1)]">
        {clicksLabel(count)}
      </span>
    </span>
  )
}

function LinkCard({ link, now, copied, onCopy }) {
  return (
    <li className="flex min-w-0 flex-col gap-1.5 rounded-[14px] border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <a
          href={link.short_url}
          target="_blank"
          rel="noreferrer"
          className="min-w-0 truncate font-mono text-[15px] font-medium underline-offset-4 hover:underline"
        >
          /{link.short_code}
        </a>
        <CopyButton text={link.short_url} copied={copied} onCopy={onCopy} label={`Copy ${displayUrl(link.short_url)}`} />
      </div>
      <p className="truncate text-sm text-muted" title={link.long_url}>{link.long_url}</p>
      <div className="mt-2 flex items-center justify-between text-[13px] text-faint">
        <time dateTime={link.created_at}>{relativeTime(link.created_at, now)}</time>
        <ClickBadge count={link.click_count} />
      </div>
    </li>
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
    <section aria-labelledby="history-heading" className="mt-12 sm:mt-16">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="history-heading" className="text-[22px] font-semibold tracking-[-0.02em]">Your links</h2>
        {links.length > 0 && (
          <p className="text-sm text-muted tabular-nums">
            {nf.format(links.length)} {links.length === 1 ? 'link' : 'links'} · {clicksLabel(total)}
          </p>
        )}
      </div>

      {status === 'error' && (
        <p className="mt-3 text-sm text-danger">Couldn't refresh click counts. Retrying every few seconds.</p>
      )}

      {status === 'loading' && links.length === 0 ? (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2" aria-busy="true" aria-label="Loading your links">
          {[0, 1].map((i) => (
            <li key={i} className="h-[118px] animate-pulse rounded-[14px] border border-line bg-surface motion-reduce:animate-none" />
          ))}
        </ul>
      ) : links.length === 0 ? (
        <div className="mt-5 rounded-[14px] border border-dashed border-line px-6 py-10 text-center">
          <p className="font-medium">No links yet</p>
          <p className="mt-1 text-sm text-muted">Shorten one above and it shows up here with a live click count.</p>
        </div>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {links.map((link) => (
            <LinkCard key={link.short_code} link={link} now={now} copied={copied} onCopy={onCopy} />
          ))}
        </ul>
      )}
      <p className="mt-4 text-[13px] text-faint">Only links created in this browser are shown.</p>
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
      <main className="mx-auto max-w-[880px] px-4 pt-10 pb-12 sm:px-6 sm:pt-[72px] sm:pb-20 lg:px-0">
        <h1 className="text-4xl leading-[1.1] font-semibold tracking-[-0.035em] text-balance sm:text-[44px]">
          Shorten a link.
        </h1>
        <p className="mt-3 text-[17px] text-muted">Paste a long URL and get a short one that counts every click.</p>
        <ShortenCard onCreated={onCreated} copied={copied} onCopy={copy} />
        <History links={links} status={status} copied={copied} onCopy={copy} />
      </main>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}
