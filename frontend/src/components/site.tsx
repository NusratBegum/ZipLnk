import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react'
import { API_URL } from '../lib/api'
import { displayUrl } from '../lib/format'
import { useTheme } from '../lib/theme'
import { cn } from '../lib/utils'
import { ArrowIcon, DatabaseIcon, GlobeIcon, LockIcon, MenuIcon, MoonIcon, SunIcon, XIcon, ZMarkIcon } from './icons'
import { CopyButton, Logo, SPRING, useClipboard } from './link-kit'
import { Button } from './ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'

export const GITHUB_URL = 'https://github.com/NusratBegum/ZipLnk'
const FIGMA_URL = 'https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan'
export const CONTAINER = 'mx-auto w-full max-w-[1152px] px-4' // 1120px content, as in Figma
const NAV: Array<[string, string]> = [['Product', '/#product'], ['How it works', '/#how'], ['API', '/#api']]

function ThemeToggle({ className }: { className?: string }) {
  const [dark, toggle] = useTheme()
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn('flex items-center justify-center rounded-md text-muted transition-colors hover:bg-field hover:text-ink', className)}
    >
      {dark ? <SunIcon size={15} /> : <MoonIcon size={15} />}
    </button>
  )
}

export function Navbar() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const { scrollY } = useScroll()
  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 8))

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      menuButton.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    document.documentElement.style.overflow = 'hidden' // the page stays put behind the open menu
    return () => {
      window.removeEventListener('keydown', onKey)
      document.documentElement.style.overflow = ''
    }
  }, [open])

  return (
    <header className={cn('sticky top-0 z-40 border-b bg-bg transition-colors duration-150', scrolled || open ? 'border-line' : 'border-transparent')}>
      <div className={cn(CONTAINER, 'flex h-14 items-center justify-between sm:h-16')}>
        <div className="flex items-center gap-10">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-7 sm:flex">
            {NAV.map(([label, href]) => (
              <a key={label} href={href} className="text-sm font-medium text-muted transition-colors hover:text-ink">{label}</a>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle className="hidden size-8 sm:flex" />
          <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
            <a href={GITHUB_URL}>GitHub</a>
          </Button>
          {/* On phones the open menu has its own Open app button, so the header one steps aside. */}
          <Button asChild size="sm" className={cn('h-11 sm:h-8', open && 'max-sm:hidden')}>
            <a href="/app">Open app <ArrowIcon size={14} /></a>
          </Button>
          <button
            ref={menuButton}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="-mr-2 flex size-11 items-center justify-center rounded-md text-ink sm:hidden"
          >
            {open ? <XIcon size={18} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            key="backdrop"
            aria-hidden="true"
            onClick={() => setOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-x-0 top-14 bottom-0 bg-black/40 sm:hidden"
          />
        )}
        {open && (
          <motion.div
            key="menu"
            id="mobile-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRING}
            className="absolute inset-x-0 top-full border-b border-line bg-bg px-4 pt-2 pb-4 sm:hidden"
          >
            <nav aria-label="Mobile">
              {[...NAV, ['GitHub', GITHUB_URL] as [string, string]].map(([label, href]) => (
                <a key={label} href={href} onClick={() => setOpen(false)} className="flex h-12 items-center justify-between border-b border-line text-[15px]">
                  {label}
                  <ArrowIcon size={14} className="text-faint" />
                </a>
              ))}
            </nav>
            <div className="mt-4 flex items-center gap-2">
              <Button asChild size="lg" className="flex-1">
                <a href="/app">Open app <ArrowIcon size={16} /></a>
              </Button>
              <ThemeToggle className="size-11 border border-line" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

const FOOTER: Array<[string, Array<[string, string]>]> = [
  ['product', [['Shorten a link', '/app'], ['How it works', '/#how'], ['API reference', '/reference']]],
  ['project', [['GitHub', GITHUB_URL], ['Design system', FIGMA_URL]]],
]

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className={cn(CONTAINER, 'pt-10 pb-8 sm:pt-14')}>
        <div className="flex flex-col gap-8 sm:flex-row sm:justify-between sm:gap-16">
          <div className="space-y-3">
            <Logo />
            <p className="font-mono text-[11px] text-faint">short links that report back</p>
          </div>
          <nav aria-label="Footer" className="flex gap-10 sm:gap-18">
            {FOOTER.map(([heading, links]) => (
              <div key={heading}>
                <p className="font-mono text-[11px] text-faint">{heading}</p>
                <ul className="mt-2.5 space-y-2.5">
                  {links.map(([label, href]) => (
                    <li key={label}><a href={href} className="text-sm text-muted transition-colors hover:text-ink">{label}</a></li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-8 flex flex-col gap-2 border-t border-line pt-5 sm:mt-12 sm:flex-row sm:justify-between">
          <p className="text-sm text-faint">© 2026 ZipLnk</p>
          <p className="font-mono text-[11px] text-faint">FastAPI · SQLModel · React</p>
        </div>
      </div>
    </footer>
  )
}

/** Fades content up once it is 80px into the viewport. MotionConfig drops the y-shift under reduced motion. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ ...SPRING, delay }}
    >
      {children}
    </motion.div>
  )
}

export function SectionHeading({ title, lead }: { title: string; lead: string }) {
  return (
    <Reveal className="max-w-[560px] space-y-3">
      <h2 className="text-[28px] leading-[1.1] font-bold tracking-[-0.04em] whitespace-pre-line sm:text-4xl sm:leading-[1.05]">{title}</h2>
      <p className="text-lg leading-relaxed text-muted">{lead}</p>
    </Reveal>
  )
}

// ---------- code samples ----------

export const SAMPLES = {
  curl: `curl -X POST ${API_URL}/api/v1/shorten \\
  -H 'Content-Type: application/json' \\
  -d '{"long_url": "https://docs.python.org/3/",
       "custom_alias": "py-docs"}'`,
  fetch: `const res = await fetch('${API_URL}/api/v1/shorten', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ long_url: 'https://docs.python.org/3/' }),
})
const { short_url } = await res.json()`,
  response: `HTTP/1.1 201 Created
{
  "long_url": "https://docs.python.org/3/",
  "short_code": "py-docs",
  "short_url": "${API_URL}/py-docs",
  "click_count": 0,
  "created_at": "2026-11-07T05:14:45Z",
  "expires_at": null
}`,
}

/** Strings and keywords in ink, punctuation stays muted, the 201 status is live. */
function highlight(code: string): ReactNode[] {
  return code.split(/('[^'\n]*'|"[^"\n]*"|\b(?:curl|const|await|null)\b|201 Created)/g).map((part, i) =>
    i % 2 ? <span key={i} className={part === '201 Created' ? 'text-live' : 'text-ink'}>{part}</span> : part,
  )
}

export function CodeSamples({ samples }: { samples: Array<keyof typeof SAMPLES> }) {
  const [value, setValue] = useState<string>(samples[0] ?? '')
  const [announcement, setAnnouncement] = useState('')
  const [copied, copy] = useClipboard(setAnnouncement)
  const id = useId()
  const code = SAMPLES[value as keyof typeof SAMPLES] ?? ''
  return (
    <div className="min-w-0 overflow-hidden rounded-md border border-line bg-field">
      <Tabs value={value} onValueChange={setValue}>
        <div className="flex items-end justify-between border-b border-line px-1.5">
          <TabsList aria-label="Code sample">
            {samples.map((s) => (
              <TabsTrigger key={s} value={s}>
                {s}
                {value === s && <motion.span layoutId={`${id}-indicator`} transition={SPRING} className="absolute inset-x-2.5 bottom-0 h-0.5 bg-ink" />}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="pb-1.5">
            <CopyButton text={code} copied={copied} onCopy={(t) => void copy(t)} label={`Copy ${value} sample`} />
          </div>
        </div>
        {samples.map((s) => (
          <TabsContent key={s} value={s}>
            <pre className="overflow-x-auto px-4 pt-3.5 pb-4 font-mono text-[12px] leading-[1.7] text-muted max-sm:whitespace-pre-wrap max-sm:[overflow-wrap:anywhere] sm:text-[13px]"><code>{highlight(SAMPLES[s])}</code></pre>
          </TabsContent>
        ))}
      </Tabs>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}

// ---------- product frame + flow diagram ----------

export function BrowserFrame({ url, children }: { url: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-md border border-line-strong bg-bg">
      <div className="flex h-9 items-center gap-1.5 border-b border-line bg-field px-3.5" aria-hidden="true">
        {[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-line-strong" />)}
        <div className="flex flex-1 justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-line bg-bg px-2.5 py-0.5 font-mono text-[11px] text-muted">
            <LockIcon size={10} className="text-faint" />
            {url}
          </span>
        </div>
        <span className="w-[38px]" />
      </div>
      {children}
    </div>
  )
}

function FlowNode({ icon, label, sub }: { icon: ReactNode; label: string; sub: string }) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 rounded-md border border-line-strong bg-bg py-2.5 pr-3.5 pl-3">
      {icon}
      <div>
        <p className="font-mono text-[12px] text-ink">{label}</p>
        <p className="font-mono text-[10px] text-faint">{sub}</p>
      </div>
    </div>
  )
}

/** An edge that draws in when scrolled into view. `vertical` says at which breakpoint the line runs top-to-bottom. */
function FlowEdge({ label, live, delay, vertical }: { label: string; live?: boolean; delay: number; vertical: 'mobile' | 'desktop' }) {
  const verticalOnMobile = vertical === 'mobile'
  return (
    <div className={cn('flex shrink-0 flex-col items-center gap-1.5 py-1', verticalOnMobile && 'sm:flex-1 sm:px-2')}>
      <span className={cn('font-mono text-[11px]', live ? 'text-live' : 'text-faint')}>{label}</span>
      <div className={cn('relative', verticalOnMobile ? 'h-7 w-px sm:h-px sm:w-full' : 'h-px w-7 sm:h-7 sm:w-px')}>
        <motion.span
          className={cn('absolute inset-0 bg-line-strong', verticalOnMobile ? 'origin-top sm:origin-left' : 'origin-left sm:origin-top')}
          initial={{ scale: 0 }}
          whileInView={{ scale: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay }}
        />
        {live && (
          // Clip box is the line plus room for the 6px dot, so the sliding wrapper never overflows the page.
          <span className="absolute -inset-x-1 inset-y-0 overflow-hidden motion-reduce:hidden sm:inset-x-0 sm:-inset-y-1">
            <span className="absolute inset-0 animate-[travel-y_2.4s_cubic-bezier(0.65,0,0.35,1)_infinite] sm:animate-[travel_2.4s_cubic-bezier(0.65,0,0.35,1)_infinite]">
              <span className="absolute top-0 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-live shadow-[0_0_6px_var(--live)] sm:top-1/2 sm:left-0 sm:-translate-x-0 sm:-translate-y-1/2" />
            </span>
          </span>
        )}
      </div>
    </div>
  )
}

/** The real redirect path: one indexed UPDATE … RETURNING counts the click and returns the target. */
export function FlowDiagram() {
  const mark = (
    <span className="flex size-5 items-center justify-center rounded-[4px] bg-ink text-bg">
      <ZMarkIcon size={13} className="[stroke-width:2.75]" />
    </span>
  )
  return (
    <figure className="rounded-md border border-line px-3 py-8 sm:px-8">
      <figcaption className="sr-only">
        A browser requests GET /py-docs. ZipLnk runs one database query that counts the click and returns the destination, then answers 302 Found to docs.python.org.
      </figcaption>
      <div className="flex flex-col items-center sm:flex-row sm:items-start" aria-hidden="true">
        <FlowNode icon={<GlobeIcon size={16} className="text-muted" />} label="browser" sub="someone clicks" />
        <FlowEdge label="GET /py-docs" live delay={0} vertical="mobile" />
        <div className="flex items-center gap-1 sm:flex-col">
          <FlowNode icon={mark} label="ziplnk" sub="FastAPI" />
          <FlowEdge label="1 query" delay={0.15} vertical="desktop" />
          <FlowNode icon={<DatabaseIcon size={16} className="text-muted" />} label="database" sub="UPDATE … RETURNING" />
        </div>
        <FlowEdge label="302 Found" delay={0.3} vertical="mobile" />
        <FlowNode icon={<GlobeIcon size={16} className="text-muted" />} label="docs.python.org" sub="destination" />
      </div>
    </figure>
  )
}

export const appHost = () => displayUrl(window.location.origin)
