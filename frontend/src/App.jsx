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
const PlusIcon = (p) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>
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
      timer.current = setTimeout(() => setCopied(null), 1600)
    } catch {
      announce("Couldn't copy. Select the link and copy it manually.")
    }
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return [copied, copy]
}

// ---------- components ----------

const MICRO = 'text-[11px] font-medium uppercase tracking-wider'

function Header({ dark, onToggleTheme }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-14 max-w-[960px] items-center justify-between px-4 sm:px-8">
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
          className="flex size-11 items-center justify-center rounded-md text-muted transition-colors hover:bg-field hover:text-ink sm:size-9"
        >
          {dark ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  )
}

function CopyButton({ text, copied, onCopy, label, className = '' }) {
  const done = copied === text
  return (
    <button
      type="button"
      onClick={() => onCopy(text)}
      aria-label={label}
      className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-field hover:text-ink sm:h-8 ${className}`}
    >
      {done ? <CheckIcon size={13} className="text-ink" /> : <CopyIcon size={13} />}
      <span className={done ? 'text-ink' : ''}>{done ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

function Hero() {
  return (
    <div className="grid gap-6 sm:grid-cols-12 sm:items-end">
      <h1 className="text-[48px] leading-[0.92] font-semibold tracking-[-0.04em] sm:col-span-8 sm:text-[80px]">
        Shorten
        <br />
        a link.
      </h1>
      <div className={`${MICRO} space-y-3 leading-relaxed text-muted sm:col-span-4 sm:pb-2`}>
        <p className="max-w-[260px]">Paste a long URL. Get a short one that counts every click.</p>
        <p className="text-faint">302 redirect · Live clicks · No signup</p>
      </div>
    </div>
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
  const hint = error?.message ?? (aliasOpen ? '3–32 characters: letters, numbers, - and _' : 'Press Enter to shorten')

  return (
    <form onSubmit={submit} noValidate className="mt-12 sm:mt-16">
      {/* One bar: the accent line marks focus and errors, nothing else. */}
      <div
        className={`rounded-md border transition-[border-color,box-shadow] duration-150 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent ${error ? 'border-accent ring-1 ring-accent' : 'border-line-strong'}`}
      >
        <div className="flex h-14 items-center gap-3 pr-1.5 pl-4">
          <LinkIcon className="shrink-0 text-faint" />
          <label htmlFor={`${ids}-url`} className="sr-only">Long URL</label>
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
              if (error?.field === 'url') setError(null)
            }}
            aria-invalid={error?.field === 'url'}
            aria-describedby={messageId}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            aria-label="Shorten"
            className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-[4px] bg-btn text-[13px] font-medium text-btn-ink transition-opacity hover:opacity-85 disabled:cursor-progress disabled:opacity-50 sm:h-10 sm:w-auto sm:px-3.5"
          >
            <span className="hidden sm:inline">{busy ? 'Shortening' : 'Shorten'}</span>
            <ArrowIcon size={15} className={busy ? 'motion-safe:animate-pulse' : ''} />
          </button>
        </div>

        {/* grid-rows 0fr→1fr animates to the panel's natural height without measuring it */}
        <div
          id={`${ids}-alias-panel`}
          inert={!aliasOpen}
          className={`grid transition-[grid-template-rows] duration-300 ease-out-expo motion-reduce:transition-none ${aliasOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
        >
          <div className="overflow-hidden">
            <div className="flex h-12 items-center border-t border-line pr-4 pl-4 font-mono text-[13px]">
              <span className="text-faint" aria-hidden="true">{host}/</span>
              <label htmlFor={`${ids}-alias`} className="sr-only">Custom alias</label>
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
                aria-describedby={messageId}
                className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-faint focus-visible:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
        <button
          type="button"
          onClick={() => setAliasOpen((o) => !o)}
          aria-expanded={aliasOpen}
          aria-controls={`${ids}-alias-panel`}
          className={`${MICRO} -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-muted transition-colors hover:text-ink sm:min-h-8`}
        >
          <PlusIcon size={12} className={`transition-transform duration-200 ease-out-expo motion-reduce:transition-none ${aliasOpen ? 'rotate-45' : ''}`} />
          Custom alias
        </button>
        <p
          id={messageId}
          className={error ? 'inline-flex items-center gap-1.5 text-[12px] text-accent' : `${MICRO} text-faint ${aliasOpen ? '' : 'hidden sm:block'}`}
        >
          {error && <AlertIcon size={13} className="shrink-0" />}
          {hint}
        </p>
      </div>

      {result && (
        <div className="mt-8 flex items-center justify-between gap-3 border-y border-line py-3">
          <div className="min-w-0">
            <p className={`${MICRO} text-faint`}>Your short link</p>
            <a
              href={result.short_url}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block truncate font-mono text-[15px] font-medium text-ink underline-offset-4 hover:underline"
            >
              {displayUrl(result.short_url)}
            </a>
          </div>
          <CopyButton text={result.short_url} copied={copied} onCopy={onCopy} label={`Copy ${displayUrl(result.short_url)}`} />
        </div>
      )}
    </form>
  )
}

function Clicks({ count }) {
  // Re-keying on count replays the bump each time a new click lands.
  return (
    <span key={count} className="inline-block font-mono text-[13px] font-semibold text-ink tabular-nums motion-safe:animate-[bump_450ms_var(--ease-out-expo)]">
      {nf.format(count)}
    </span>
  )
}

const REVEAL =
  'can-hover:opacity-0 can-hover:translate-x-1 can-hover:group-hover:opacity-100 can-hover:group-hover:translate-x-0 can-hover:group-focus-within:opacity-100 can-hover:group-focus-within:translate-x-0 transition-[opacity,transform] duration-200 ease-out-expo will-change-transform motion-reduce:transition-none'

function LinksTable({ links, now, copied, onCopy }) {
  return (
    <table className="hidden w-full table-fixed border-collapse sm:table">
      <caption className="sr-only">Your shortened links with click counts</caption>
      <thead>
        <tr className={`${MICRO} border-b border-line text-left text-faint`}>
          <th scope="col" className="w-[28%] py-2.5 pr-4 font-medium">Short link</th>
          <th scope="col" className="py-2.5 pr-4 font-medium">Destination</th>
          <th scope="col" className="w-[13%] py-2.5 pr-4 font-medium">Created</th>
          <th scope="col" className="w-[9%] py-2.5 pr-4 text-right font-medium">Clicks</th>
          <th scope="col" className="w-[88px] py-2.5"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {links.map((link) => (
          <tr key={link.short_code} className="group border-b border-line transition-colors duration-150 hover:bg-field/70">
            <td className="py-3 pr-4">
              <a href={link.short_url} target="_blank" rel="noreferrer" className="block truncate font-mono text-[14px] font-medium text-ink underline-offset-4 hover:underline">
                /{link.short_code}
              </a>
            </td>
            <td className="truncate py-3 pr-4 text-[13px] text-muted" title={link.long_url}>{displayUrl(link.long_url)}</td>
            <td className="py-3 pr-4 text-[12px] text-faint"><time dateTime={link.created_at}>{relativeTime(link.created_at, now)}</time></td>
            <td className="py-3 pr-4 text-right"><Clicks count={link.click_count} /></td>
            <td className="py-2 text-right">
              <CopyButton text={link.short_url} copied={copied} onCopy={onCopy} label={`Copy ${displayUrl(link.short_url)}`}
                className={copied === link.short_url ? '' : REVEAL} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LinksList({ links, now, copied, onCopy }) {
  return (
    <ul className="border-t border-line sm:hidden">
      {links.map((link) => (
        <li key={link.short_code} className="border-b border-line py-3">
          <div className="flex items-baseline justify-between gap-3">
            <a href={link.short_url} target="_blank" rel="noreferrer" className="min-w-0 truncate font-mono text-[14px] font-medium text-ink">
              /{link.short_code}
            </a>
            <span className="shrink-0 text-[12px] text-faint"><Clicks count={link.click_count} /> {link.click_count === 1 ? 'click' : 'clicks'}</span>
          </div>
          <p className="mt-1 truncate text-[13px] text-muted" title={link.long_url}>{displayUrl(link.long_url)}</p>
          <div className="-mb-1.5 flex items-center justify-between">
            <time dateTime={link.created_at} className={`${MICRO} text-faint`}>{relativeTime(link.created_at, now)}</time>
            <CopyButton text={link.short_url} copied={copied} onCopy={onCopy} label={`Copy ${displayUrl(link.short_url)}`} className="-mr-2.5" />
          </div>
        </li>
      ))}
    </ul>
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
    <section aria-labelledby="history-heading" className="mt-20 sm:mt-28">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="history-heading" className={`${MICRO} text-ink`}>Your links</h2>
        {links.length > 0 && (
          <p className={`${MICRO} text-muted tabular-nums`}>
            {nf.format(links.length)} {links.length === 1 ? 'link' : 'links'} · {clicksLabel(total)}
          </p>
        )}
      </div>

      {status === 'error' && (
        <p className="mb-3 inline-flex items-center gap-1.5 text-[12px] text-accent">
          <AlertIcon size={13} /> Couldn't refresh click counts. Retrying every few seconds.
        </p>
      )}

      {status === 'loading' && links.length === 0 ? (
        <div className="border-t border-line" aria-busy="true" aria-label="Loading your links">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-6 border-b border-line py-4">
              <span className="h-3 w-24 rounded-sm bg-field motion-safe:animate-pulse" />
              <span className="h-3 flex-1 rounded-sm bg-field motion-safe:animate-pulse" />
            </div>
          ))}
        </div>
      ) : links.length === 0 ? (
        <div className="border-y border-line py-12">
          <p className="text-[14px] font-medium text-ink">No links yet</p>
          <p className="mt-1 text-[13px] text-muted">Shorten one above and it shows up here with a live click count.</p>
        </div>
      ) : (
        <>
          <LinksTable links={links} now={now} copied={copied} onCopy={onCopy} />
          <LinksList links={links} now={now} copied={copied} onCopy={onCopy} />
        </>
      )}
      <p className={`${MICRO} mt-4 text-faint`}>Only links created in this browser are shown</p>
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
      <main className="mx-auto max-w-[960px] px-4 pt-14 pb-16 sm:px-8 sm:pt-24 sm:pb-24">
        <Hero />
        <CommandBar onCreated={onCreated} copied={copied} onCopy={copy} />
        <History links={links} status={status} copied={copied} onCopy={copy} />
      </main>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}
