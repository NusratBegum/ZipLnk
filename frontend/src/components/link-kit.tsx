import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'
import type { ShortLink } from '../lib/api'
import { age, displayUrl, hostOf, isExpired, plural } from '../lib/format'
import { CheckIcon, CopyIcon, ZMarkIcon } from './icons'

// Shared by the dashboard and the marketing site, so previews render the real components.

export const SPRING: Transition = { type: 'spring', bounce: 0.1, duration: 0.45 }
const COPY_RESET_MS = 1500

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <a href={href} className="flex min-h-11 items-center gap-2 text-[14px] font-semibold tracking-tight sm:min-h-0">
      <span className="flex size-5 items-center justify-center rounded-[4px] bg-ink text-bg">
        <ZMarkIcon size={13} className="[stroke-width:2.75]" />
      </span>
      ZipLnk
    </a>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-[4px] border border-line px-1 font-mono text-[10px] text-muted">
      {children}
    </kbd>
  )
}

/** Live telemetry: a pulsing node next to a monospace count. */
export function Telemetry({ count, unit }: { count: number; unit: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-live tabular-nums">
      <span className="relative flex size-1.5" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-live motion-safe:animate-[neon_1.8s_cubic-bezier(0,0,0.2,1)_infinite]" />
        <span className="relative size-1.5 rounded-full bg-live shadow-[0_0_6px_var(--live)]" />
      </span>
      <span key={count} className="inline-block motion-safe:animate-[bump_450ms_var(--ease-out-expo)]">
        {plural(count, unit)}
      </span>
    </span>
  )
}

export function useClipboard(announce: (message: string) => void): [string | null, (text: string) => Promise<void>] {
  const [copied, setCopied] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      announce(`Copied ${displayUrl(text)}`)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(null), COPY_RESET_MS)
    } catch {
      announce("Couldn't copy. Select the text and copy it manually.")
    }
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return [copied, copy]
}

/** Copy morphs into a "Copied!" validation badge (width animates via layout), then resets. */
export function CopyButton({ text, copied, onCopy, label }: { text: string; copied: string | null; onCopy: (t: string) => void; label?: string }) {
  const done = copied === text
  return (
    <motion.button
      layout
      transition={SPRING}
      type="button"
      onClick={() => onCopy(text)}
      aria-label={label ?? `Copy ${displayUrl(text)}`}
      className={`relative isolate inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-md border px-2.5 font-mono text-[11px] transition-colors duration-200 sm:h-7 sm:min-w-0 ${done ? 'border-live/40 bg-live/10 text-live' : 'border-transparent text-muted hover:border-line hover:bg-field hover:text-ink'}`}
    >
      <AnimatePresence>
        {done && (
          <motion.span
            key="ripple"
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-live"
            initial={{ opacity: 0.35, scale: 0.15 }}
            animate={{ opacity: 0, scale: 2.4 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={done ? 'done' : 'idle'}
          className="inline-flex items-center gap-1.5"
          initial={{ opacity: 0, y: done ? 6 : -6, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: done ? -6 : 6, filter: 'blur(2px)' }}
          transition={SPRING}
        >
          {done ? <CheckIcon size={12} className="[stroke-width:2.75]" /> : <CopyIcon size={12} />}
          <span className={done ? '' : 'sr-only sm:not-sr-only'}>{done ? 'Copied!' : 'copy'}</span>
        </motion.span>
      </AnimatePresence>
    </motion.button>
  )
}

/** A short link on one line: when space runs out the host is cut, not the code. */
export function ShortUrl({ link }: { link: ShortLink }) {
  return (
    <>
      <span className="truncate">{displayUrl(link.short_url).slice(0, -link.short_code.length - 1)}</span>
      <span className="shrink-0">/{link.short_code}</span>
    </>
  )
}

/** File glyph with a folded corner and the host initial: structural geometry, no network fetch. */
export function FileGlyph({ url }: { url: string }) {
  const initial = hostOf(url).charAt(0).toUpperCase()
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden="true" className="shrink-0">
      <path d="M3.5 1.5h13l7 7v18a2 2 0 0 1-2 2h-18a2 2 0 0 1-2-2v-23a2 2 0 0 1 2-2Z" fill="var(--field)" stroke="var(--line-strong)" />
      <path d="M16.5 1.5v5a2 2 0 0 0 2 2h5" fill="none" stroke="var(--line-strong)" />
      <text x="12.5" y="21" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fontWeight="600" fill="var(--muted)">
        {initial}
      </text>
    </svg>
  )
}

/** Section transition: a node rail. One node per link (max 4) and a live packet travelling along it. */
export function NodeRail({ nodes }: { nodes: number }) {
  const reduce = useReducedMotion()
  const n = Math.min(nodes, 4)
  return (
    <div className="group relative h-4 min-w-12 flex-1" aria-hidden="true">
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line transition-colors duration-300 group-hover:bg-line-strong" />
      {Array.from({ length: n + 2 }, (_, i) => {
        const edge = i === 0 || i === n + 1
        return (
          <span
            key={i}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-300 ease-out-expo group-hover:scale-125 ${edge ? 'size-[5px] bg-faint' : 'size-[5px] border border-line-strong bg-bg'}`}
            style={{ left: `${(i / (n + 1)) * 100}%` }}
          />
        )
      })}
      {!reduce && n > 0 && (
        <span className="absolute inset-0 overflow-hidden">
          <span className="absolute inset-0 animate-[travel_3.2s_cubic-bezier(0.65,0,0.35,1)_infinite]">
            <span className="absolute top-1/2 left-0 size-1 -translate-y-1/2 rounded-full bg-live shadow-[0_0_6px_var(--live)]" />
          </span>
        </span>
      )}
    </div>
  )
}

/** One row of the divided Links panel. `layout` makes prepends cascade existing rows down.
 *  With `onOpen` (the dashboard) the row opens the details sheet; without it (site previews) it is a plain link. */
export function LinkRow({ link, now, copied, onCopy, onOpen }: { link: ShortLink; now: number; copied: string | null; onCopy: (t: string) => void; onOpen?: (code: string) => void }) {
  const body = (
    <>
      <FileGlyph url={link.long_url} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-mono text-[13px] font-medium tracking-tight text-ink underline-offset-4 group-hover:underline dark:text-neutral-200">
          /{link.short_code}
        </span>
        <span className="block truncate text-[12px] text-neutral-500 dark:text-faint" title={link.long_url}>
          {displayUrl(link.long_url)}
        </span>
      </span>
    </>
  )
  // Glyph + code + URL form one target: a ~49px tap target on touch screens.
  const target = 'group flex min-w-0 flex-1 items-center gap-3 py-2'
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={SPRING}
      className="flex items-center gap-3 bg-bg pr-1.5 pl-3 transition-colors duration-150 hover:bg-field"
    >
      {onOpen ? (
        <button type="button" onClick={() => onOpen(link.short_code)} aria-haspopup="dialog" className={target}>{body}</button>
      ) : (
        <a href={link.short_url} target="_blank" rel="noreferrer" className={target}>{body}</a>
      )}
      <time dateTime={link.created_at} className="hidden w-10 shrink-0 text-right font-mono text-[11px] text-faint sm:block">
        {age(link.created_at, now)}
      </time>
      {isExpired(link.expires_at, now) ? (
        <span className="shrink-0 font-mono text-[11px] text-faint">expired</span>
      ) : (
        <Telemetry count={link.click_count} unit="click" />
      )}
      <CopyButton text={link.short_url} copied={copied} onCopy={onCopy} />
    </motion.li>
  )
}
