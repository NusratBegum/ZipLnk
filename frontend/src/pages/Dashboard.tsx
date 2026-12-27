import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ClerkFailed, ClerkProvider, SignIn, UserButton, useAuth } from '@clerk/react'
import { AnimatePresence, motion } from 'motion/react'
import { ALIAS_RE, MAX_LINKS, apiDelete, apiLinks, apiShorten, apiStats, apiUpdate, type LinkChanges, type ShortLink } from '../lib/api'
import { displayUrl, normalizeUrl, urlProblem } from '../lib/format'
import { cn } from '../lib/utils'
import { AlertIcon } from '../components/icons'
import { CopyButton, EXPIRY, ExpiryPicker, LIST, LinkRow, Logo, PILL, PILL_INPUT, Route, ShortUrl, SPRING, useClipboard, type Expiry } from '../components/link-kit'
import { LinkSheet } from '../components/link-sheet'
import { ThemeToggle } from '../components/site'
import { Button } from '../components/ui/button'

type Field = 'url' | 'alias'
type FieldError = { field: Field; message: string }
type LoadStatus = 'loading' | 'ok' | 'error'
const POLL_MS = 5000
const PAGE_SIZE = 100
/** The URL typed on the home page, which submits here as /app?url=… It stays in the address, so it survives signing in. */
const typedUrl = () => new URLSearchParams(window.location.search).get('url') ?? ''

/** Keeps the list and its click counts live: polls while the tab is visible, refreshes immediately on return. */
function useLinks(limit: number): { links: ShortLink[]; status: LoadStatus; refresh: () => Promise<void> } {
  const { getToken } = useAuth()
  const [links, setLinks] = useState<ShortLink[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')
  const sent = useRef(0)
  const shown = useRef(0)

  const refresh = useCallback(async () => {
    const mine = ++sent.current
    const next = await apiLinks(getToken, limit).catch(() => null)
    if (mine < shown.current) return // a slow answer must not undo a newer one
    shown.current = mine
    if (next) setLinks(next)
    setStatus(next ? 'ok' : 'error')
  }, [getToken, limit])

  useEffect(() => {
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

  return { links, status, refresh }
}

// ---------- sections ----------

function Header({ account = false }: { account?: boolean }) {
  return (
    <header className="flex items-center justify-between">
      <Logo />
      <div className="flex items-center gap-2">
        <a href="/reference" className="hidden h-11 items-center rounded-full px-4 font-medium underline-offset-4 hover:underline sm:flex">API reference</a>
        <ThemeToggle />
        {account && <UserButton />}
      </div>
    </header>
  )
}

function CommandBar({ deleted, onCreated, copied, onCopy }: { deleted: string | null; onCreated: (link: ShortLink) => void; copied: string | null; onCopy: (t: string) => void }) {
  const { getToken } = useAuth()
  const [url, setUrl] = useState(typedUrl)
  const [alias, setAlias] = useState('')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [expiry, setExpiry] = useState<Expiry>(null) // kept between links
  const [error, setError] = useState<FieldError | null>(null)
  const [busy, setBusy] = useState(false)
  const [made, setResult] = useState<ShortLink | null>(null)
  const result = made?.short_code === deleted ? null : made // never point at a link that is gone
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
    const problem = urlProblem(longUrl)
    if (problem) return fail('url', problem)
    if (customAlias && !ALIAS_RE.test(customAlias)) return fail('alias', 'Alias: 3–32 chars, a–z 0–9 - _')

    setBusy(true)
    setError(null)
    try {
      const days = optionsOpen ? expiry : null
      const link = await apiShorten(getToken, { long_url: longUrl, ...(customAlias ? { custom_alias: customAlias } : {}), ...(days ? { expires_in_days: days } : {}) })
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
            <ExpiryPicker options={EXPIRY} value={expiry} onChange={setExpiry} />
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

type LinksProps = { links: ShortLink[]; status: LoadStatus; now: number; copied: string | null; onCopy: (t: string) => void; onOpen: (code: string) => void; limit: number; onMore: () => void }

function Links({ links, status, now, copied, onCopy, onOpen, limit, onMore }: LinksProps) {
  return (
    <section aria-labelledby="links-heading" className="mt-12 sm:mt-14">
      <div className="mb-3 flex items-baseline justify-between gap-3 sm:mb-4">
        <h2 id="links-heading" className="text-2xl font-extrabold tracking-[-0.015em] font-stretch-108% sm:text-[26px]">Links</h2>
        <p className="text-[15px] text-muted sm:text-base">Only you can see these</p>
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
      {/* shortcut: the newest 500 links at most, page with `offset` if an account ever needs more here */}
      {links.length === limit && (limit < MAX_LINKS
        ? <Button variant="outline" className="mx-auto mt-5 flex" onClick={onMore}>Show more</Button>
        : <p className="mt-5 text-center text-muted">Showing your newest {MAX_LINKS} links. The API lists the rest.</p>)}
    </section>
  )
}

function Shell({ account, children }: { account?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg font-sans text-ink">
      <div className="mx-auto max-w-[1000px] px-5 pt-4 pb-24 sm:pt-5">
        <Header account={account} />
        <main className="pt-7 sm:pt-12">{children}</main>
      </div>
    </div>
  )
}

function YourLinks() {
  const { getToken } = useAuth()
  const [limit, setLimit] = useState(PAGE_SIZE)
  const { links, status, refresh } = useLinks(limit)
  const [announcement, setAnnouncement] = useState('')
  const [copied, copy] = useClipboard(setAnnouncement)
  const [now, setNow] = useState(() => Date.now())
  const [openCode, setOpenCode] = useState<string | null>(null)
  const [deleted, setDeleted] = useState<string | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const onCreated = (link: ShortLink) => {
    setAnnouncement(`Short link created: ${displayUrl(link.short_url)}`)
    void refresh()
  }
  const onSave = async (code: string, changes: LinkChanges) => {
    await apiUpdate(getToken, code, changes)
    setAnnouncement(`Saved /${code}`)
    await refresh() // so the details already show the change when they come back
  }
  const onDelete = async (code: string) => {
    await apiDelete(getToken, code)
    setOpenCode(null)
    setDeleted(code)
    setAnnouncement(`Deleted /${code}`)
    void refresh()
  }

  return (
    <Shell account>
      <h1 className="display mb-7 text-[min(10.2vw,56px)] sm:mb-8">Shorten a link.</h1>
      <CommandBar deleted={deleted} onCreated={onCreated} copied={copied} onCopy={(t) => void copy(t)} />
      <Links links={links} status={status} now={now} copied={copied} onCopy={(t) => void copy(t)} onOpen={setOpenCode} limit={limit} onMore={() => setLimit((l) => l + PAGE_SIZE)} />
      <LinkSheet
        link={links.find((l) => l.short_code === openCode) ?? null}
        now={now}
        copied={copied}
        onCopy={(t) => void copy(t)}
        onClose={() => setOpenCode(null)}
        onSave={onSave}
        onDelete={onDelete}
        onStats={(code) => apiStats(getToken, code)}
        announce={setAnnouncement}
      />
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </Shell>
  )
}

function SignInScreen() {
  const url = typedUrl()
  const here = `/app${window.location.search}`
  return (
    <Shell>
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-6 sm:pt-4 lg:grid-cols-[minmax(0,420px)_minmax(0,460px)] lg:justify-between lg:gap-16">
        <div className="space-y-4 sm:space-y-6">
          <h1 className="display text-[min(10.2vw,56px)]">Sign in <br />to shorten.</h1>
          <p className="max-w-[46ch] text-[17px] leading-normal sm:text-xl">Links belong to your account, so only you can delete them or see their clicks. It’s free.</p>
          {url && (
            <div className="space-y-2">
              <p className="text-muted">Ready to shorten</p>
              <p className="truncate rounded-full border-2 border-ink bg-surface px-6 py-3 font-mono sm:text-[17px]">{url}</p>
            </div>
          )}
        </div>
        {/* One form for both: an address Clerk doesn't know gets an account. */}
        <SignIn withSignUp forceRedirectUrl={here} signUpForceRedirectUrl={here} appearance={{ elements: SIGN_IN_FORM }} />
      </div>
    </Shell>
  )
}

function Gate() {
  const { isLoaded, isSignedIn, userId } = useAuth()
  if (isSignedIn) return <YourLinks key={userId} /> // a different account starts with an empty page
  if (isLoaded) return <SignInScreen />
  return (
    <Shell>
      <ClerkFailed>
        <p role="alert" className="flex items-start gap-2 text-lg font-medium text-error">
          <AlertIcon size={20} className="mt-1 shrink-0" /> The sign-in form didn’t load. Check your connection or ad blocker, then reload the page.
        </p>
      </ClerkFailed>
    </Shell>
  )
}

// Clerk draws the sign-in form and the account panel. These put them in our colours, in both themes.
const CLERK_LOOK = {
  cssLayerName: 'clerk', // declared in index.css, below our utilities
  options: { privacyPageUrl: '/privacy' },
  variables: {
    colorPrimary: 'var(--link)',
    colorPrimaryForeground: 'var(--surface)',
    colorBackground: 'var(--surface)',
    colorForeground: 'var(--ink)',
    colorMuted: 'var(--bg)',
    colorMutedForeground: 'var(--muted)',
    colorNeutral: 'var(--ink)',
    colorInput: 'var(--bg)',
    colorInputForeground: 'var(--ink)',
    colorDanger: 'var(--error)',
    colorRing: 'var(--focus)',
    fontFamily: 'inherit',
    fontSize: '1rem',
    borderRadius: '1rem',
  },
  elements: {
    userButtonTrigger: 'rounded-full',
    userButtonAvatarBox: 'size-11 bg-visited **:text-surface',
  },
}

const CLERK_FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(--focus)'
/** Only the sign-in form: a flat panel with our pills, like the bar it stands in for. */
const SIGN_IN_FORM = {
  rootBox: 'w-full',
  cardBox: 'w-full max-w-none rounded-3xl shadow-none sm:rounded-[32px]',
  card: 'rounded-none border-0 shadow-none',
  footer: 'bg-surface bg-none',
  socialButtonsBlockButton: `h-12 rounded-full border-[1.5px] border-line shadow-none hover:border-ink ${CLERK_FOCUS}`,
  socialButtonsBlockButtonText: 'text-[17px] font-bold text-ink',
  formFieldInput: `h-12 max-h-none rounded-full border-[1.5px] border-muted px-5.5 text-[17px] shadow-none ${CLERK_FOCUS}`,
  otpCodeFieldInput: 'border-[1.5px] border-muted',
  formButtonPrimary: `h-12 rounded-full bg-link bg-none text-[17px] font-bold shadow-none after:hidden hover:bg-visited ${CLERK_FOCUS}`,
}

/** Clerk's own text says some data may be kept. Here nothing is: the API deletes the links once the account is gone. */
const CLERK_WORDS = {
  userProfile: {
    deletePage: {
      messageLine1: 'This deletes your account and all your links.',
      messageLine2: 'Links you’ve shared will stop working for everyone. You can’t undo this.',
    },
  },
}

export default function Dashboard() {
  return (
    <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY} appearance={CLERK_LOOK} localization={CLERK_WORDS}>
      <Gate />
    </ClerkProvider>
  )
}
