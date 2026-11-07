import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ALIAS_RE, API_URL, MAX_HISTORY, apiAnalytics, apiShorten, readCodes, writeCodes, type ShortLink } from '../lib/api'
import { displayUrl, looksLikeUrl, normalizeUrl } from '../lib/format'
import { useTheme } from '../lib/theme'
import { AlertIcon, ArrowIcon, LinkIcon, MoonIcon, SunIcon } from '../components/icons'
import { CopyButton, Kbd, LinkRow, Logo, NodeRail, SPRING, Telemetry, useClipboard } from '../components/link-kit'

type Field = 'url' | 'alias'
type FieldError = { field: Field; message: string }
type LoadStatus = 'idle' | 'loading' | 'ok' | 'error'
const POLL_MS = 5000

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

// ---------- sections ----------

function Header({ dark, onToggleTheme }: { dark: boolean; onToggleTheme: () => void }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-12 max-w-[640px] items-center justify-between px-4">
        <Logo />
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
  // The landing page's final CTA submits here as /app?url=…
  const [url, setUrl] = useState(() => new URLSearchParams(window.location.search).get('url') ?? '')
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
    if (!looksLikeUrl(longUrl)) return fail('url', 'That doesn’t look like a web address. Try something like example.com/page.')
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
              <span className="hidden text-[10px] text-faint sm:inline">[a-z0-9_-]{'{3,32}'}</span>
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
                className="inline-flex min-h-11 min-w-0 items-center truncate font-medium tracking-tight text-ink underline-offset-4 hover:underline sm:min-h-0 dark:text-neutral-200"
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
        <div className="rounded-md border border-dashed border-line px-6 py-8 text-center">
          <p className="text-sm font-medium">No links yet</p>
          <p className="mx-auto mt-1 max-w-[320px] text-[13px] leading-relaxed text-muted">
            Paste a long URL above. Its short link lands here with a live click count, saved in this browser only.
          </p>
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

export default function Dashboard() {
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
        <h1 className="mb-6 text-[32px] leading-none font-bold tracking-tighter sm:text-[40px]">Shorten a link.</h1>
        <CommandBar onCreated={onCreated} copied={copied} onCopy={(t) => void copy(t)} />
        <Links links={links} status={status} copied={copied} onCopy={(t) => void copy(t)} />
      </main>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}
