import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { API_URL, type ShortLink } from '../lib/api'
import { displayUrl } from '../lib/format'
import { cn } from '../lib/utils'
import { AlertIcon, ArrowIcon, LinkIcon } from '../components/icons'
import { CopyButton, Kbd, LinkRow, Logo, NodeRail, SPRING, Telemetry } from '../components/link-kit'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { BrowserFrame, CONTAINER, CodeSamples, FlowDiagram, Footer, Navbar, Reveal, SectionHeading, appHost } from '../components/site'

const API_HOST = displayUrl(API_URL)
const DEMO_URL = 'https://docs.python.org/3/library/asyncio.html'
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const link = (code: string, url: string, clicks: number, createdMsAgo: number): ShortLink => ({
  short_code: code, long_url: url, short_url: `${API_URL}/${code}`, click_count: clicks, created_at: ago(createdMsAgo), expires_at: null,
})
// Illustrative rows for previews; the live demo and mockups never call the API.
const SAMPLE = [
  link('py-docs', DEMO_URL, 5, 0),
  link('3SFf76', 'https://github.com/nusratbegum', 1042, 2 * 3_600_000),
  link('resume', 'https://drive.example.com/file/d/1abc/view', 228, 86_400_000),
  link('k9TqZb', 'https://fastapi.tiangolo.com/tutorial/first-steps/', 12, 5 * 86_400_000),
]
const noop = () => {}

// ---------- static previews of the dashboard (decorative: aria-hidden + inert) ----------

function BarPreview({ value, caret, pressed, alias, error }: { value: string; caret?: boolean; pressed?: boolean; alias?: string; error?: boolean }) {
  return (
    <div className={cn('relative z-10 rounded-md border bg-bg', error ? 'border-accent ring-1 ring-accent' : 'border-line-strong')}>
      <div className="relative flex h-12 items-center gap-1 pr-1.5">
        <LinkIcon size={14} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
        <span className={cn('min-w-0 flex-1 truncate pl-9 font-mono text-[13px]', value ? 'text-ink' : 'text-faint')}>
          {value || 'https://'}
          {caret && <span className="ml-px inline-block h-4 w-px translate-y-[3px] bg-accent motion-safe:animate-pulse" />}
        </span>
        <span className={cn('inline-flex h-8 items-center rounded-md px-2 font-mono text-[11px]', alias !== undefined ? 'bg-field text-ink' : 'text-faint')}>/alias</span>
        <span className={cn('inline-flex h-8 items-center gap-1.5 rounded-md bg-neutral-100 px-3 text-xs font-semibold text-black ring-1 ring-black/5 transition-transform duration-150 sm:px-4 dark:ring-0', pressed && 'scale-[0.97] bg-neutral-200 dark:bg-white')}>
          <span className="hidden sm:inline">Shorten</span>
          <ArrowIcon size={13} />
        </span>
      </div>
      {alias !== undefined && (
        <div className="flex h-10 items-center border-t border-line px-3.5 font-mono text-[12px]">
          <span className="shrink-0 text-faint">{API_HOST}/</span>
          <span className="min-w-0 flex-1 truncate text-ink">{alias}</span>
          <span className="hidden text-[10px] text-faint sm:inline">[a-z0-9_-]{'{3,32}'}</span>
        </div>
      )}
    </div>
  )
}

function TrayPreview({ code, copied }: { code: string; copied: boolean }) {
  const url = `${API_URL}/${code}`
  return (
    <motion.div
      initial={{ opacity: 0, y: -18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10 }}
      transition={SPRING}
      style={{ transformOrigin: 'top center' }}
      className="relative z-0 mx-2 -mt-px flex items-center justify-between gap-3 rounded-b-md border border-t-0 border-line bg-field py-1.5 pr-1.5 pl-3.5"
    >
      <span className="flex min-w-0 items-center gap-2 font-mono text-[12px]">
        <span className="text-live">201</span>
        <span className="truncate font-medium tracking-tight text-ink dark:text-neutral-200">{displayUrl(url)}</span>
      </span>
      <CopyButton text={url} copied={copied ? url : null} onCopy={noop} />
    </motion.div>
  )
}

function LinksPreview({ links, total }: { links: ShortLink[]; total: number }) {
  return (
    <>
      <div className="mb-3 flex items-center gap-3">
        <span className="shrink-0 text-[13px] font-semibold tracking-tight">Links</span>
        <NodeRail nodes={links.length} />
        <Telemetry count={total} unit="click" />
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
        <AnimatePresence initial={false}>
          {links.map((l) => <LinkRow key={l.short_code} link={l} now={Date.now()} copied={null} onCopy={noop} />)}
        </AnimatePresence>
      </ul>
    </>
  )
}

/** Scripted loop: type → press → tray springs out → Copied! → clicks tick. Runs only while visible. */
function LiveDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { amount: 0.4 })
  const reduce = useReducedMotion()
  const [s, set] = useState({ typed: DEMO_URL.length, pressed: false, result: true, copied: false, clicks: 3 })

  useEffect(() => {
    if (!inView || reduce) return
    let alive = true
    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
    const run = async () => {
      while (alive) {
        set({ typed: 0, pressed: false, result: false, copied: false, clicks: 0 })
        await wait(600)
        for (let i = 1; i <= DEMO_URL.length && alive; i++) {
          set((p) => ({ ...p, typed: i }))
          await wait(28)
        }
        await wait(300)
        set((p) => ({ ...p, pressed: true }))
        await wait(150)
        set((p) => ({ ...p, pressed: false, result: true }))
        await wait(800)
        set((p) => ({ ...p, copied: true }))
        await wait(1500)
        set((p) => ({ ...p, copied: false }))
        for (const clicks of [1, 2, 3]) {
          await wait(900)
          set((p) => ({ ...p, clicks }))
        }
        await wait(1800)
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [inView, reduce])

  const rows = s.result ? [{ ...SAMPLE[0]!, click_count: s.clicks }, SAMPLE[1]!] : [SAMPLE[1]!]
  return (
    <div className="w-full shrink-0 rounded-md border border-line bg-bg p-3 sm:p-4 lg:w-[480px]">
      <p className="sr-only">Demo: a long URL is typed and shortened, the short link is copied, and its click count rises live.</p>
      {/* Both layers share one grid cell: the invisible final state fixes the height, so the loop never shifts the page. */}
      <div ref={ref} aria-hidden="true" inert className="grid grid-cols-1 *:col-start-1 *:row-start-1 *:self-start">
        <div className="invisible">
          <DemoFrame bar={<BarPreview value="" caret={false} pressed={false} />} tray={<TrayPreview code="py-docs" copied={false} />} rows={[SAMPLE[0]!, SAMPLE[1]!]} />
        </div>
        <DemoFrame
          bar={<BarPreview value={s.result ? '' : DEMO_URL.slice(0, s.typed)} caret={!s.result} pressed={s.pressed} />}
          tray={<AnimatePresence>{s.result && <TrayPreview code="py-docs" copied={s.copied} />}</AnimatePresence>}
          rows={rows}
        />
      </div>
    </div>
  )
}

function DemoFrame({ bar, tray, rows }: { bar: ReactNode; tray: ReactNode; rows: ShortLink[] }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-faint">try it</span>
        <Badge variant="live">live</Badge>
      </div>
      <div>
        {bar}
        {tray}
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
        <AnimatePresence initial={false}>
          {rows.map((l) => <LinkRow key={l.short_code} link={l} now={Date.now()} copied={null} onCopy={noop} />)}
        </AnimatePresence>
      </ul>
    </div>
  )
}

/** The dashboard inside a browser frame; tilts flat as it scrolls in. */
function ProductMockup() {
  return (
    <div style={{ perspective: 1200 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, rotateX: 8 }}
        whileInView={{ opacity: 1, scale: 1, rotateX: 0 }}
        viewport={{ once: true, margin: '-120px' }}
        transition={{ ...SPRING, duration: 0.7 }}
        style={{ transformOrigin: 'top center' }}
      >
        <BrowserFrame url={`${appHost()}/app`}>
          <div aria-hidden="true" inert className="h-[480px] overflow-hidden sm:h-[560px]">
            <div className="flex h-12 items-center justify-between border-b border-line px-4 sm:px-6">
              <Logo href="/app" />
              <span className="hidden font-mono text-[11px] text-faint sm:inline">{API_HOST}</span>
            </div>
            <div className="mx-auto max-w-[640px] px-4 pt-10 sm:pt-14">
              <p className="mb-6 text-[32px] leading-none font-bold tracking-tighter sm:text-[40px]">Shorten a link.</p>
              <BarPreview value="" />
              <TrayPreview code="py-docs" copied />
              <div className="mt-2 flex min-h-5 items-center justify-between font-mono text-[11px] text-faint">
                <span>302 · tracked</span>
                <span className="hidden items-center gap-1.5 sm:inline-flex"><Kbd>/</Kbd> focus <Kbd>↵</Kbd> shorten</span>
              </div>
              <div className="mt-12"><LinksPreview links={SAMPLE} total={1287} /></div>
            </div>
          </div>
        </BrowserFrame>
      </motion.div>
    </div>
  )
}

function Feature({ title, body, children, delay = 0, className }: { title: string; body: string; children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <Reveal delay={delay} className={cn('flex min-w-0 flex-col rounded-md border border-line p-5 sm:p-7', className)}>
      <h3 className="text-base font-semibold tracking-[-0.02em]">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
      <div className="mt-5 min-w-0">{children}</div>
    </Reveal>
  )
}

function Step({ index, title, body, delay }: { index: string; title: string; body: string; delay: number }) {
  return (
    <Reveal delay={delay}>
      <motion.span
        aria-hidden="true"
        className="block h-px origin-left bg-line-strong"
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay }}
      />
      <p className="mt-5 font-mono text-[11px] text-faint">{index}</p>
      <h3 className="mt-2 text-base font-semibold tracking-[-0.02em]">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
    </Reveal>
  )
}

const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } }
const rise = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: SPRING } }
const SECTION = 'scroll-mt-20 pt-18 sm:pt-32'

export default function Home() {
  const inputId = useId()
  return (
    <div className="min-h-dvh bg-bg font-sans text-ink">
      <Navbar />
      <main>
        <section className={cn(CONTAINER, 'pt-14 sm:pt-30')}>
          <div className="flex flex-col gap-12 lg:flex-row lg:items-end lg:gap-16">
            <motion.div initial="hidden" animate="show" variants={stagger} className="min-w-0 flex-1 space-y-6 sm:space-y-7">
              <motion.h1 variants={rise} className="text-[44px] leading-none font-bold tracking-tighter sm:text-7xl sm:leading-[0.95]">
                Short links
                <br />
                that report back.
              </motion.h1>
              <motion.p variants={rise} className="max-w-[520px] text-lg leading-relaxed text-muted">
                Paste a URL, get a 6-character link, and watch every click land as it happens. No account. No tracking pixels. Just a 302 and a counter.
              </motion.p>
              <motion.div variants={rise} className="flex flex-col gap-2.5 sm:flex-row sm:gap-3">
                <Button asChild size="lg"><a href="/app">Shorten a link <ArrowIcon size={16} /></a></Button>
                <Button asChild size="lg" variant="outline"><a href="#api">Read the API</a></Button>
              </motion.div>
              <motion.p variants={rise} className="font-mono text-[11px] leading-relaxed text-faint">
                302 redirect · 56.8B possible codes · 1 query per click · history stays in your browser
              </motion.p>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: 0.24 }}>
              <LiveDemo />
            </motion.div>
          </div>
          <div className="mt-14 sm:mt-18"><ProductMockup /></div>
        </section>

        <section id="product" className={cn(CONTAINER, SECTION)}>
          <SectionHeading title={'Everything a link needs.\nNothing it doesn’t.'} lead="Four things ZipLnk does, and does without an account, a pixel, or a dashboard you have to learn." />
          <div className="mt-12 grid gap-4 lg:grid-cols-[1fr_420px]">
            <Feature title="Clicks, as they happen." body="Each redirect increments its counter in the same query that finds the destination. The list re-polls every 5 seconds while the tab is open.">
              <div aria-hidden="true" inert><LinksPreview links={SAMPLE.slice(0, 3)} total={1275} /></div>
            </Feature>
            <Feature delay={0.08} title="Your words, not random ones." body="Pick 3–32 characters. Taken aliases are caught by a unique index and answered with a clear 409, never a silent overwrite.">
              <div aria-hidden="true" inert>
                <BarPreview value={DEMO_URL} alias="py-docs" error />
                <p className="mt-2 inline-flex items-center gap-1.5 font-mono text-[11px] text-accent"><AlertIcon size={12} /> Alias 'py-docs' is already taken</p>
              </div>
            </Feature>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[420px_1fr]">
            <Feature title="Nothing to sign up for." body="Your history is a list of codes in this browser’s storage. The server only answers for the codes you ask about.">
              <div aria-hidden="true" className="space-y-2 rounded-md border border-line bg-field px-4 py-3.5 font-mono text-[11px]">
                <p><span className="text-faint">localStorage</span> <span className="text-muted">ziplnk-codes</span></p>
                <p className="text-ink">["py-docs", "3SFf76", "resume"]</p>
                <p className="truncate"><span className="text-faint">GET</span> <span className="text-muted">/api/v1/analytics?codes=…</span></p>
              </div>
            </Feature>
            <Feature delay={0.08} title="An API from day one." body="The app is a client of the same endpoints you can call. JSON in, JSON out, OpenAPI docs at /docs.">
              <CodeSamples samples={['curl', 'fetch']} />
            </Feature>
          </div>
        </section>

        <section id="how" className={cn(CONTAINER, SECTION)}>
          <SectionHeading title={'From paste to 302\nin one round trip.'} lead="Shortening is one insert. Every click after that is one indexed update that also returns where to go." />
          <div className="mt-12 grid gap-8 sm:grid-cols-3">
            <Step index="01" title="Paste" body="Drop any http(s) URL into the bar. Add an alias if you want words instead of random characters." delay={0} />
            <Step index="02" title="Share" body="Copy the link. It answers with a 302, which browsers don’t cache, so every visit reaches the counter." delay={0.08} />
            <Step index="03" title="Watch" body="Clicks show up in your list within seconds. No refresh, no export, no account." delay={0.16} />
          </div>
          <Reveal className="mt-12"><FlowDiagram /></Reveal>
        </section>

        <section id="api" className={cn(CONTAINER, SECTION)}>
          <SectionHeading title="Script it." lead="One POST to create, one GET to read, one GET to redirect." />
          <Reveal className="mt-8 flex flex-col gap-2 font-mono text-[12px] text-muted sm:flex-row sm:gap-6">
            <span>POST /api/v1/shorten</span>
            <span>GET /api/v1/analytics</span>
            <span>GET /{'{short_code}'} → 302</span>
          </Reveal>
          <Reveal className="mt-6 grid gap-4 lg:grid-cols-2">
            <CodeSamples samples={['curl', 'fetch']} />
            <CodeSamples samples={['response']} />
          </Reveal>
          <Button asChild variant="link" className="mt-5 min-h-11 sm:min-h-0"><a href="/reference">Full API reference <ArrowIcon size={14} /></a></Button>
        </section>

        <section className={cn(CONTAINER, 'pt-18 pb-18 sm:pt-32 sm:pb-32')}>
          <Reveal className="mx-auto flex max-w-[608px] flex-col items-center gap-6">
            <h2 className="text-center text-[28px] leading-[1.1] font-bold tracking-[-0.04em] sm:text-4xl">Shorten your first link.</h2>
            {/* A real form: hands the URL to the app, which prefills its bar from ?url= */}
            <form action="/app" method="get" className="w-full">
              <div className="relative flex h-12 items-center gap-1 rounded-md border border-line-strong bg-bg pr-1.5 transition-[border-color,box-shadow] duration-200 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent">
                <LinkIcon size={14} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
                <label htmlFor={inputId} className="sr-only">Long URL</label>
                <input id={inputId} name="url" type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://"
                  className="h-full min-w-0 flex-1 bg-transparent pl-9 font-mono text-[13px] text-ink outline-none placeholder:text-faint focus-visible:outline-none" />
                <button type="submit" className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md bg-neutral-100 px-4 py-2 text-xs font-semibold text-black ring-1 ring-black/5 transition-all duration-200 hover:bg-neutral-200 active:scale-[0.97] sm:h-8 dark:ring-0 dark:hover:bg-white">
                  Shorten <ArrowIcon size={13} />
                </button>
              </div>
              <p className="mt-2 font-mono text-[11px] text-faint">302 · tracked</p>
            </form>
          </Reveal>
        </section>
      </main>
      <Footer />
    </div>
  )
}
