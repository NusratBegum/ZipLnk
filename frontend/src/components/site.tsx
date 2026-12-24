import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { API_URL } from '../lib/api'
import { useTheme } from '../lib/theme'
import { cn } from '../lib/utils'
import { ArrowIcon, MenuIcon, MoonIcon, SunIcon, XIcon } from './icons'
import { CopyButton, Logo, SPRING, useClipboard } from './link-kit'
import { Button } from './ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'

export const GITHUB_URL = 'https://github.com/NusratBegum/ZipLnk'
const FIGMA_URL = 'https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan'
/** Page gutter: panels sit edge to edge with a small gap, capped at the width they were drawn for. */
export const PAGE = 'mx-auto flex w-full max-w-[1440px] flex-col gap-2 p-2 sm:gap-4 sm:p-4'
export const PANEL = 'rounded-3xl px-5 py-7 sm:rounded-[32px] sm:p-12 lg:p-14'
const NAV: Array<[string, string]> = [['Product', '/#product'], ['How it works', '/#how'], ['API', '/#api'], ['GitHub', GITHUB_URL]]

export function ThemeToggle({ className }: { className?: string }) {
  const [dark, toggle] = useTheme()
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn('flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-line transition-colors hover:border-current', className)}
    >
      {dark ? <SunIcon size={20} /> : <MoonIcon size={20} />}
    </button>
  )
}

/** `onDark`: the bar sits inside the blue hero panel instead of on the page. */
export function Navbar({ onDark = false }: { onDark?: boolean }) {
  const [open, setOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      menuButton.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="relative z-40 flex items-center justify-between gap-3">
      <Logo className={onDark ? 'text-mark' : undefined} />
      <nav aria-label="Primary" className="ml-auto hidden items-center lg:flex">
        {NAV.map(([label, href]) => (
          <a key={label} href={href} className="flex h-11 items-center rounded-full px-4 font-medium underline-offset-4 hover:underline">{label}</a>
        ))}
      </nav>
      <div className="flex items-center gap-2 sm:gap-3">
        <ThemeToggle className={cn('hidden lg:flex', onDark && 'border-white/40')} />
        <Button asChild variant={onDark ? 'white' : 'default'}><a href="/app" className="max-[359px]:px-3.5">Open app</a></Button>
        <button
          ref={menuButton}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="-mr-2 flex size-11 items-center justify-center rounded-full lg:hidden"
        >
          {open ? <XIcon size={24} /> : <MenuIcon size={24} />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRING}
            className="absolute inset-x-0 top-full mt-3 rounded-[20px] bg-surface p-5 text-ink shadow-[0_16px_40px_rgb(10_8_51/0.35)] [--focus:var(--ink)] lg:hidden"
          >
            <nav aria-label="Mobile">
              {NAV.map(([label, href]) => (
                <a key={label} href={href} onClick={() => setOpen(false)} className="display flex h-14 items-center justify-between text-2xl">
                  {label}
                  <ArrowIcon size={20} className="text-link" />
                </a>
              ))}
            </nav>
            <ThemeToggle className="mt-3" />
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

const FOOTER: Array<[string, string]> = [['Shorten a link', '/app'], ['How it works', '/#how'], ['API reference', '/reference'], ['Privacy', '/privacy'], ['GitHub', GITHUB_URL], ['Design system', FIGMA_URL]]
const WORDMARK: Array<[string, string]> = [['Z', '125%'], ['i', '116%'], ['p', '104%'], ['L', '90%'], ['n', '76%'], ['k', '62%']]

/** The wordmark gets narrower letter by letter: the name does what the product does. */
export function Footer() {
  return (
    <footer className={cn(PANEL, 'on-dark @container overflow-hidden bg-night pb-0 sm:pb-0 lg:pb-0')}>
      <div className="flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
        <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-1">
          {FOOTER.map(([label, href]) => (
            <a key={label} href={href} className="flex h-11 items-center text-lg font-medium underline-offset-4 hover:underline">{label}</a>
          ))}
        </nav>
        <p>© 2026 ZipLnk. Built by Nusrat Begum.</p>
      </div>
      <p aria-hidden="true" className="display mt-10 -mb-[4cqw] -ml-[1.5cqw] text-[31.5cqw] leading-[0.98] tracking-[-0.04em] whitespace-nowrap text-mark select-none sm:mt-14">
        {WORDMARK.map(([letter, width]) => <span key={letter} style={{ fontStretch: width }}>{letter}</span>)}
      </p>
    </footer>
  )
}

export function SectionHeading({ title, lead, className }: { title: string; lead: string; className?: string }) {
  return (
    <div className={cn('space-y-5', className)}>
      <h2 className="display text-[min(10.4vw,42px)] whitespace-pre-line sm:text-[54px] xl:text-[68px]">{title}</h2>
      <p className="max-w-[440px] text-lg leading-normal sm:text-xl">{lead}</p>
    </div>
  )
}

// ---------- code samples ----------

const SAMPLES = {
  curl: `curl -X POST ${API_URL}/api/v1/shorten \\
  -H "Authorization: Bearer $ZIPLNK_KEY" \\
  -H 'Content-Type: application/json' \\
  -d '{"long_url": "https://docs.python.org/3/",
       "custom_alias": "py-docs"}'`,
  fetch: `const res = await fetch('${API_URL}/api/v1/shorten', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer ' + key,
    'Content-Type': 'application/json',
  },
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

/** Strings and keywords in white, punctuation dimmed, the 201 status in yellow. */
function highlight(code: string): ReactNode[] {
  return code.split(/('[^'\n]*'|"[^"\n]*"|\b(?:curl|const|await|null)\b|201 Created)/g).map((part, i) =>
    i % 2 ? <span key={i} className={part === '201 Created' ? 'font-bold text-mark' : 'text-white'}>{part}</span> : part,
  )
}

export function CodeSamples({ samples, className }: { samples: Array<keyof typeof SAMPLES>; className?: string }) {
  const [value, setValue] = useState<string>(samples[0] ?? '')
  const [announcement, setAnnouncement] = useState('')
  const [copied, copy] = useClipboard(setAnnouncement)
  return (
    <div className={cn('on-dark min-w-0', className)}>
      <Tabs value={value} onValueChange={setValue}>
        <div className="flex items-center justify-between gap-3">
          <TabsList aria-label="Code sample">
            {samples.map((s) => <TabsTrigger key={s} value={s}>{s}</TabsTrigger>)}
          </TabsList>
          <CopyButton text={SAMPLES[value as keyof typeof SAMPLES] ?? ''} copied={copied} onCopy={(t) => void copy(t)} label={`Copy ${value} sample`} className="border-white/40 text-white hover:border-white" />
        </div>
        {samples.map((s) => (
          <TabsContent key={s} value={s}>
            <pre className="mt-4 overflow-x-auto font-mono text-[15px] leading-[1.7] text-white/75 max-sm:whitespace-pre-wrap max-sm:[overflow-wrap:anywhere] sm:text-base"><code>{highlight(SAMPLES[s])}</code></pre>
          </TabsContent>
        ))}
      </Tabs>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
    </div>
  )
}
