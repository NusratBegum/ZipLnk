import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ALIAS_RE, MAX_HISTORY, apiAnalytics, apiShorten, readCodes, writeCodes, type ShortLink } from '../lib/api'
import { displayUrl, looksLikeUrl, normalizeUrl } from '../lib/format'
import { cn } from '../lib/utils'
import { AlertIcon } from '../components/icons'
import { CopyButton, LIST, LinkRow, Logo, PILL, PILL_INPUT, Route, ShortUrl, SPRING, useClipboard } from '../components/link-kit'
import { LinkSheet } from '../components/link-sheet'
import { ThemeToggle } from '../components/site'
import { Button } from '../components/ui/button'

type Field = 'url' | 'alias'
type FieldError = { field: Field; message: string }
type LoadStatus = 'idle' | 'loading' | 'ok' | 'error'
const POLL_MS = 5000
const EXPIRY: Array<[number | null, string]> = [[null, 'Never'], [1, '1 day'], [7, '7 days'], [30, '30 days']]
const UNDO_MS = 6000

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

function Header() {
  return (
    <header className="flex items-center justify-between">
      <Logo />
      <div className="flex items-center gap-2">
        <a href="/reference" className="hidden h-11 items-center rounded-full px-4 font-medium underline-offset-4 hover:underline sm:flex">API reference</a>
        <ThemeToggle />
      </div>
    </header>
  )
}

function CommandBar({ onCreated, copied, onCopy }: { onCreated: (link: ShortLink) => void; copied: string | null; onCopy: (t: string) => void }) {
  // The landing page's final CTA submits here as /app?url=…
  const [url, setUrl] = useState(() => new URLSearchParams(window.location.search).get('url') ?? '')
  const [alias, setAlias] = useState('')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [expiry, setExpiry] = useState<number | null>(null) // days; kept between links
  const [error, setError] = useState<FieldError | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ShortLink | null>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const aliasRef = useRef<HTMLInputElement>(null)
  const ids = useId()
  const messageId = `${ids}-message`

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
    if (field === 'alias') setOptionsOpen(true)
    setResult(null) // the arrow only ever points at the link that was just made
    setError({ field, message })
    ;(field === 'alias' ? aliasRef : urlRef).current?.focus()
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const longUrl = normalizeUrl(url)
    const customAlias = optionsOpen ? alias.trim() : ''
    if (!longUrl) return fail('url', 'Paste a URL.')
    if (!looksLikeUrl(longUrl)) return fail('url', 'That doesn’t look like a web address. Try something like example.com/page.')
    if (customAlias && !ALIAS_RE.test(customAlias)) return fail('alias', 'Alias: 3–32 chars, a–z 0–9 - _')

    setBusy(true)
    setError(null)
    try {
      const days = optionsOpen ? expiry : null
      const link = await apiShorten({ long_url: longUrl, ...(customAlias ? { custom_alias: customAlias } : {}), ...(days ? { expires_in_days: days } : {}) })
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

  const message = error && (
    <p id={messageId} className="mt-3 flex items-start gap-2 px-5.5 font-medium text-error sm:px-7">
      <AlertIcon size={18} className="mt-0.75 shrink-0" />
      {error.message}
    </p>
  )

  return (
    <form onSubmit={submit} noValidate className="relative [--h:64px] sm:[--h:72px]">
      {result && <Route key={`route-${result.short_code}`} className="text-line" />}
      <div className={cn(PILL, 'border-2 bg-surface max-sm:mb-13', error?.field === 'url' ? 'border-error' : 'border-ink')}>
        <label htmlFor={`${ids}-url`} className="sr-only">Long URL</label>
        <input
          ref={urlRef}
          id={`${ids}-url`}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste a long URL"
          aria-keyshortcuts="/"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            if (error?.field === 'url') setError(null)
          }}
          aria-invalid={error?.field === 'url'}
          aria-describedby={error?.field === 'url' ? messageId : undefined}
          className={cn(PILL_INPUT, 'text-lg placeholder:text-muted sm:text-xl')}
        />
        {/* On phones it drops below the bar, where the diagonal leaves room, so the URL gets the full width. */}
        <button
          type="button"
          onClick={() => setOptionsOpen((o) => !o)}
          aria-expanded={optionsOpen}
          aria-controls={`${ids}-options`}
          aria-label="Link options"
          className="h-11 rounded-full px-4 text-lg font-semibold underline-offset-4 hover:underline aria-expanded:underline max-sm:absolute max-sm:top-full max-sm:left-1.5 max-sm:mt-1.5 sm:mr-1"
        >
          Options
        </button>
        <Button type="submit" disabled={busy} className="h-11 sm:h-12 sm:px-7 sm:text-lg">{busy ? 'Shortening…' : 'Shorten'}</Button>
      </div>
      {error?.field === 'url' && message}

      {/* grid-rows 0fr→1fr animates to the panel's natural height without measuring it */}
      <div
        id={`${ids}-options`}
        inert={!optionsOpen}
        className={cn('relative grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows] duration-300 ease-out-expo motion-reduce:transition-none', optionsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}
      >
        <div className="overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 rounded-[20px] bg-surface p-5 sm:mt-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8 sm:rounded-3xl sm:p-7">
            <div>
              <label htmlFor={`${ids}-alias`} className="text-muted">Custom alias (3–32 letters, numbers, - or _)</label>
              <div className={cn('mt-2 flex h-12 items-center rounded-full border-[1.5px] bg-bg pl-5 font-mono text-lg outline-(--focus) has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-3', error?.field === 'alias' ? 'border-error' : 'border-muted')}>
                <span aria-hidden="true">/</span>
                <input
                  ref={aliasRef}
                  id={`${ids}-alias`}
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={32}
                  placeholder="my-link"
                  value={alias}
                  onChange={(e) => {
                    setAlias(e.target.value)
                    if (error?.field === 'alias') setError(null)
                  }}
                  aria-invalid={error?.field === 'alias'}
                  aria-describedby={error?.field === 'alias' ? messageId : undefined}
                  className="h-full min-w-0 flex-1 rounded-full bg-transparent pr-5 outline-none placeholder:text-muted focus-visible:outline-none"
                />
              </div>
              {error?.field === 'alias' && message}
            </div>
            <div role="radiogroup" aria-labelledby={`${ids}-expires`}>
              <p id={`${ids}-expires`} className="text-muted">Expires</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EXPIRY.map(([days, label]) => (
                  <label key={label} className="inline-flex h-12 cursor-pointer items-center rounded-full border-[1.5px] border-line px-4 font-semibold transition-colors hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-(--focus)">
                    <input type="radio" name={`${ids}-expiry`} checked={expiry === days} onChange={() => setExpiry(days)} className="sr-only" />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {result && (
        <motion.div
          key={result.short_code}
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ ...SPRING, delay: 0.2 }}
          className="relative mt-3 flex h-(--h) w-[77%] items-center justify-between gap-3 rounded-full bg-mark pr-2 pl-5.5 text-on-mark [--focus:var(--color-on-mark)] sm:mt-16 sm:w-2/3 sm:pr-2.5 sm:pl-7"
        >
          <a
            href={result.short_url}
            target="_blank"
            rel="noreferrer"
            aria-label={displayUrl(result.short_url)}
            className="flex h-11 min-w-0 items-center rounded-full font-mono text-[19px] font-bold underline-offset-4 hover:underline sm:text-[22px]"
          >
            <ShortUrl link={result} />
          </a>
          <CopyButton text={result.short_url} copied={copied} onCopy={onCopy} className="border-on-mark bg-on-mark text-mark hover:bg-flood-visited hover:text-white sm:h-12 sm:px-7 sm:text-lg" />
        </motion.div>
      )}
    </form>
  )
}

type LinksProps = { links: ShortLink[]; status: LoadStatus; now: number; copied: string | null; onCopy: (t: string) => void; onOpen: (code: string) => void }

function Links({ links, status, now, copied, onCopy, onOpen }: LinksProps) {
  return (
    <section aria-labelledby="links-heading" className="mt-12 sm:mt-14">
      <div className="mb-3 flex items-baseline justify-between gap-3 sm:mb-4">
        <h2 id="links-heading" className="text-2xl font-extrabold tracking-[-0.015em] font-stretch-108% sm:text-[26px]">Links</h2>
        <p className="text-[15px] text-muted sm:text-base">Saved in this browser only</p>
      </div>

      {status === 'error' && (
        <p className="mb-3 flex items-start gap-2 font-medium text-error">
          <AlertIcon size={18} className="mt-0.75 shrink-0" /> Can’t reach the server, so click counts may be out of date. Trying again every few seconds.
        </p>
      )}

      {status === 'loading' && links.length === 0 ? (
        <ul className={LIST} aria-busy="true" aria-label="Loading links">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex h-24 flex-col justify-center gap-2.5 px-4.5 sm:h-20 sm:px-7">
              <span className="h-4 w-28 rounded-full bg-line motion-safe:animate-pulse" />
              <span className="h-3 w-3/5 rounded-full bg-line motion-safe:animate-pulse" />
            </li>
          ))}
        </ul>
      ) : links.length === 0 ? status !== 'error' && ( // offline, "none yet" would be a guess
        <div className="rounded-[20px] bg-surface px-6 py-10 sm:rounded-3xl sm:px-7">
          <p className="text-xl font-bold">No links yet</p>
          <p className="mt-1.5 max-w-[46ch] text-muted">Paste a long URL above. Its short link lands here in blue, and turns purple on its first click.</p>
        </div>
      ) : (
        <motion.ul layout transition={SPRING} className={LIST}>
          <AnimatePresence initial={false}>
            {links.map((link) => (
              <LinkRow key={link.short_code} link={link} now={now} copied={copied} onCopy={onCopy} onOpen={onOpen} />
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </section>
  )
}

export default function Dashboard() {
  const [codes, setCodes] = useState<string[]>(readCodes)
  const { links, status } = useAnalytics(codes) // re-fetches when codes change
  const [announcement, setAnnouncement] = useState('')
  const [copied, copy] = useClipboard(setAnnouncement)
  const [now, setNow] = useState(() => Date.now())
  const [openCode, setOpenCode] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ code: string; index: number } | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  useEffect(() => {
    if (!undo) return
    const id = window.setTimeout(() => setUndo(null), UNDO_MS)
    return () => window.clearTimeout(id)
  }, [undo])

  const saveCodes = (next: string[]) => {
    setCodes(next)
    writeCodes(next)
  }
  const remove = (code: string) => {
    setOpenCode(null)
    saveCodes(codes.filter((c) => c !== code))
    setUndo({ code, index: codes.indexOf(code) })
    setAnnouncement(`Removed /${code} from your list`)
  }
  const restore = () => {
    if (!undo) return
    saveCodes([...codes.slice(0, undo.index), undo.code, ...codes.slice(undo.index)])
    setAnnouncement(`Restored /${undo.code}`)
    setUndo(null)
  }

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
      <div className="mx-auto max-w-[1000px] px-5 pt-4 pb-24 sm:pt-5">
      <Header />
      <main className="pt-7 sm:pt-12">
        <h1 className="display mb-7 text-[min(10.2vw,56px)] sm:mb-8">Shorten a link.</h1>
        <CommandBar onCreated={onCreated} copied={copied} onCopy={(t) => void copy(t)} />
        <Links links={links} status={status} now={now} copied={copied} onCopy={(t) => void copy(t)} onOpen={setOpenCode} />
      </main>
      </div>
      <LinkSheet
        link={links.find((l) => l.short_code === openCode) ?? null}
        now={now}
        copied={copied}
        onCopy={(t) => void copy(t)}
        onClose={() => setOpenCode(null)}
        onRemove={remove}
        announce={setAnnouncement}
      />
      <AnimatePresence>
        {undo && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={SPRING}
            className="on-dark fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-[400px] items-center justify-between gap-3 rounded-full bg-night py-1.5 pr-1.5 pl-6 text-lg dark:bg-line"
          >
            <span className="truncate">Removed <span className="font-mono">/{undo.code}</span></span>
            <Button variant="mark" onClick={restore}>Undo</Button>
          </motion.div>
        )}
      </AnimatePresence>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}
