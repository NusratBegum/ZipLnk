import { useEffect, useId, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'motion/react'
import { API_URL, type ShortLink } from '../lib/api'
import { plural } from '../lib/format'
import { cn } from '../lib/utils'
import { LIST, LinkRow, PILL, PILL_INPUT, Route } from '../components/link-kit'
import { CodeSamples, Footer, Navbar, PAGE, PANEL, SectionHeading } from '../components/site'
import { Button } from '../components/ui/button'

const DEMO_URL = 'https://docs.python.org/3/library/asyncio.html'
const link = (code: string, url: string, clicks: number): ShortLink => ({
  short_code: code, long_url: url, short_url: `${API_URL}/${code}`, click_count: clicks, created_at: '2026-11-07T05:14:45Z', expires_at: null,
})
// Illustrative rows; the landing page never calls the API.
const SAMPLE = [
  link('py-docs', DEMO_URL, 3),
  link('3SFf76', 'https://github.com/nusratbegum', 1042),
  link('k9TqZb', 'https://drive.example.com/file/d/1abc/view', 12),
  link('resume', 'https://drive.example.com/resume.pdf', 0),
]
const noop = () => {}

// ---------- the Z: long URL → diagonal → short link ----------

type Frame = { typed: number; pressed: boolean; clicks: number | null }
const DONE: Frame = { typed: DEMO_URL.length, pressed: false, clicks: 3 }
const TYPED_AT = 400 + DEMO_URL.length * 22
/** Under 5 seconds and never loops, so nothing keeps moving beside the text. */
const TIMELINE: Array<[number, Frame]> = [
  ...Array.from({ length: DEMO_URL.length }, (_, i): [number, Frame] => [400 + (i + 1) * 22, { typed: i + 1, pressed: false, clicks: null }]),
  [TYPED_AT + 250, { ...DONE, pressed: true, clicks: null }],
  ...[0, 1, 2, 3].map((clicks): [number, Frame] => [TYPED_AT + 400 + clicks * 600, { ...DONE, clicks }]),
]

function useDemo(): Frame {
  const reduce = useReducedMotion()
  const [frame, setFrame] = useState<Frame>(reduce ? DONE : { typed: 0, pressed: false, clicks: null })
  useEffect(() => {
    if (reduce) return setFrame(DONE)
    const timers = TIMELINE.map(([at, next]) => window.setTimeout(() => setFrame(next), at))
    return () => timers.forEach(window.clearTimeout)
  }, [reduce])
  return frame
}

/** The bottom bar of the Z, finished as an arrow. */
function ArrowBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('relative flex h-(--h) w-[79%] items-center justify-between gap-3 rounded-full pr-4 pl-5.5 whitespace-nowrap min-[360px]:pr-6 sm:w-[73.5%] sm:pr-9 sm:pl-8', className)}>
      <svg viewBox="0 0 118 192" aria-hidden="true" className="absolute top-1/2 left-full -ml-[calc(var(--h)*0.71)] h-[calc(var(--h)*2.08)] -translate-y-1/2">
        <path d="M22 22 96 96 22 170" fill="none" stroke="var(--arrow)" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </div>
  )
}

/** A real form: hands the URL to the app, which prefills its bar from ?url=. `demo` types over the empty field until it is used. */
function UrlForm({ className, variant, pressed, demo }: { className?: string; variant?: 'night'; pressed?: boolean; demo?: string }) {
  const id = useId()
  return (
    <form action="/app" method="get" noValidate className={cn(PILL, className)}>
      <label htmlFor={id} className="sr-only">Long URL</label>
      <input id={id} name="url" type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="Paste a long URL"
        className={cn(PILL_INPUT, 'peer text-lg placeholder:text-current/70 sm:text-xl', demo !== undefined && 'placeholder:text-transparent focus:placeholder:text-current/70')} />
      {demo !== undefined && (
        <span aria-hidden="true" data-demo className="pointer-events-none absolute right-34 left-5.5 truncate font-mono peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden sm:right-44 sm:left-8 sm:text-[21px]">{demo}</span>
      )}
      <Button type="submit" variant={variant} className={cn('h-[calc(var(--h)-16px)] sm:h-[calc(var(--h)-24px)] sm:px-7 sm:text-xl', pressed && 'scale-[0.94]')}>Shorten</Button>
    </form>
  )
}

function Hero() {
  const { typed, pressed, clicks } = useDemo()
  const shown = clicks !== null
  return (
    <section className={cn(PANEL, 'on-dark bg-flood pt-4.5 pb-12 sm:pt-7 sm:pb-17 lg:pt-7 lg:pb-17')}>
      <Navbar onDark />
      <h1 className="display mt-8 -ml-0.5 sm:mt-10">
        <span className="block text-[19.4vw] leading-[0.94] font-stretch-62% tracking-[-0.015em] [word-spacing:0.08em] sm:text-[min(10.2vw,148px)]">Short links </span>
        <span className="block text-[12.6vw] leading-[0.96] font-stretch-125% tracking-[-0.03em] sm:text-[min(9.3vw-12px,122px)] sm:leading-[0.98]">that report back.</span>
      </h1>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-12 sm:mt-10 lg:mt-14 lg:grid-cols-[minmax(0,980px)_minmax(200px,1fr)] lg:items-end lg:gap-9">
        <p className="max-w-[520px] text-[17px] leading-[1.45] sm:text-xl lg:order-last">
          Paste a URL, get a 6-character link, and watch every click land as it happens. Free with a quick sign-in. No tracking pixels, just a 302 and a counter.
        </p>
        <div className="relative [--h:64px] sm:[--h:92px]">
          {shown && <Route className="text-route" />}
          <UrlForm variant="night" className="bg-white text-on-mark *:[--focus:var(--color-on-mark)]" pressed={pressed} demo={DEMO_URL.slice(0, typed)} />
          {/* Always takes its space, so the page below never moves while the demo plays. */}
          <div aria-hidden="true" className={cn('mt-30 transition duration-500 ease-out-expo sm:mt-46', shown ? 'delay-200' : '-translate-x-6 opacity-0')}>
            <ArrowBar className="bg-mark text-on-mark [--arrow:var(--color-mark)]">
              <span className="relative font-mono text-base font-bold min-[360px]:text-[19px] sm:text-[26px]"><span className="hidden sm:inline">ziplnk</span>…/py-docs</span>
              <span key={clicks} className={cn('relative font-bold tabular-nums motion-safe:animate-[bump_450ms_var(--ease-out-expo)] sm:text-xl', clicks ? 'text-flood-visited' : 'text-flood')}>{plural(clicks ?? 0, 'click')}</span>
            </ArrowBar>
          </div>
        </div>
      </div>
    </section>
  )
}

/** The real redirect path: one indexed UPDATE … RETURNING counts the click and returns the target. */
function RedirectFigure() {
  return (
    <figure className="[--h:64px] sm:[--h:84px]">
      <figcaption className="sr-only">
        A browser requests GET /py-docs. ZipLnk runs one database query that counts the click and returns the destination, then answers 302 Found to docs.python.org.
      </figcaption>
      <div aria-hidden="true" className="relative">
        <Route className="text-line" />
        <div className="relative flex h-(--h) items-center justify-between gap-3 rounded-full bg-on-mark px-5.5 dark:bg-surface whitespace-nowrap text-white sm:px-8">
          <span className="font-mono text-[17px] font-bold sm:text-[22px]">GET /py-docs</span>
          <span className="max-[359px]:hidden sm:text-lg">someone clicks</span>
        </div>
        <p className="relative grid h-30 place-items-center text-lg font-bold sm:h-40 sm:text-xl">1 query</p>
        <ArrowBar className="bg-link text-surface [--arrow:var(--link)]">
          <span className="relative font-mono text-[17px] font-bold sm:text-[22px]">302 Found</span>
          <span className="relative hidden sm:inline sm:text-lg">docs.python.org</span>
        </ArrowBar>
      </div>
    </figure>
  )
}

export default function Home() {
  return (
    <div className="min-h-dvh bg-bg font-sans text-ink">
      <div className={PAGE}>
        <main className="contents">
          <Hero />

          <section id="product" className={cn(PANEL, 'on-dark scroll-mt-4 grid items-center gap-8 bg-flood-visited pb-5 lg:grid-cols-[430px_minmax(0,1fr)] lg:gap-9 xl:grid-cols-[500px_minmax(0,1fr)]')}>
            <SectionHeading title={'Clicks, as\nthey happen.'} lead="Each redirect increments its counter in the same query that finds the destination. A link is blue until its first click, then it turns purple, like any link you have visited." />
            <ul aria-hidden="true" inert className={LIST}>
              {SAMPLE.map((l) => <LinkRow key={l.short_code} link={l} now={0} copied={null} onCopy={noop} onOpen={noop} />)}
            </ul>
          </section>

          <div className="grid gap-2 sm:gap-4 lg:grid-cols-[3fr_2fr]">
            <section className={cn(PANEL, '@container flex flex-col justify-between gap-10 bg-mark text-on-mark [--focus:var(--color-on-mark)] sm:p-12 lg:p-12')}>
              <SmallHeading title={'Your words, not\nrandom ones.'} lead="Pick 3–32 characters. Taken aliases are caught by a unique index and answered with a clear 409, never a silent overwrite." />
              <p aria-hidden="true" className="display -ml-1 text-[20cqw] font-stretch-125% tracking-[-0.05em] whitespace-nowrap text-flood">/py-docs</p>
            </section>
            <section className={cn(PANEL, 'flex flex-col justify-between gap-10 bg-surface sm:p-12 lg:p-12')}>
              <SmallHeading title={'Only you see\nyour clicks.'} lead="Links belong to your account. The server checks who is asking before it answers, so nobody else can list them or read their counts." />
              <div className="space-y-2 rounded-[20px] bg-bg px-6 py-5 font-mono">
                <p className="text-muted">GET /api/v1/links, signed out</p>
                <p className="font-bold [overflow-wrap:anywhere] sm:text-lg">401 "Sign in to use ZipLnk"</p>
              </div>
            </section>
          </div>

          <section id="how" className="grid scroll-mt-4 items-center gap-10 px-5 py-16 sm:px-12 sm:py-24 lg:grid-cols-[430px_minmax(0,1fr)] lg:gap-14 lg:px-14 xl:grid-cols-[480px_minmax(0,1fr)]">
            <SectionHeading title={'From paste\nto 302 in one\nround trip.'} lead="Shortening is one insert. Every click after that is one indexed update that also returns where to go." />
            <RedirectFigure />
          </section>

          <section id="api" className={cn(PANEL, 'on-dark scroll-mt-4 grid gap-10 bg-night lg:grid-cols-[430px_minmax(0,1fr)] lg:gap-9 xl:grid-cols-[500px_minmax(0,1fr)]')}>
            <div className="space-y-8">
              <SectionHeading title={'An API from\nday one.'} lead="The app is a client of the same endpoints you can call. JSON in, JSON out, OpenAPI docs at /docs." />
              <Button asChild variant="mark" size="lg"><a href="/reference">Full API reference</a></Button>
            </div>
            <div className="min-w-0 space-y-8">
              <CodeSamples samples={['curl', 'fetch']} />
              <CodeSamples samples={['response']} />
            </div>
          </section>

          <section className="flex flex-col items-center gap-10 px-3 py-20 [--h:64px] sm:py-28 sm:[--h:80px]">
            <h2 className="display text-center">
              <span className="block text-[min(23vw,128px)] leading-[0.92] font-stretch-62% tracking-[-0.015em] [word-spacing:0.08em]">Shorten </span>
              <span className="block text-[min(10.4vw,104px)] leading-[0.96] font-stretch-125% tracking-[-0.03em] text-link">your first link.</span>
            </h2>
            <UrlForm className="w-full max-w-[760px] border-2 border-ink bg-surface" />
          </section>
        </main>
        <Footer />
      </div>
    </div>
  )
}

function SmallHeading({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="space-y-5">
      <h2 className="display text-[min(9.4vw,34px)] whitespace-pre-line sm:text-5xl">{title}</h2>
      <p className="max-w-[480px] text-[17px] leading-[1.45] sm:text-[19px]">{lead}</p>
    </div>
  )
}
