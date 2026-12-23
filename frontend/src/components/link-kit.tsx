import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion, type Transition } from 'motion/react'
import type { ShortLink } from '../lib/api'
import { displayUrl, isExpired, plural } from '../lib/format'
import { cn } from '../lib/utils'
import { CheckIcon, ZMarkIcon } from './icons'

// Shared by the dashboard and the marketing site, so previews render the real components.

export const SPRING: Transition = { type: 'spring', bounce: 0.1, duration: 0.45 }
const COPY_RESET_MS = 1500

export function Logo({ className = 'text-link' }: { className?: string }) {
  return (
    <a href="/" className="flex h-11 items-center gap-2.5 text-[22px] font-extrabold tracking-[-0.02em]">
      <ZMarkIcon size={30} className={cn('[stroke-width:2.6]', className)} />
      ZipLnk
    </a>
  )
}

/**
 * The diagonal of the Z: joins the pill at the top right of a `relative` box to the one at its bottom left.
 * Both pills are var(--h) tall, so the stroke's round caps sit exactly inside their ends at any width.
 */
export function Route({ className, reach = 1 }: { className?: string; reach?: number }) {
  return (
    <svg aria-hidden="true" className={cn('pointer-events-none absolute top-[calc(var(--h)/2)] left-[calc(var(--h)/2)] h-[calc(100%-var(--h))] w-[calc(100%-var(--h))] overflow-visible', className)}>
      <line x1="100%" y1="0" x2="0" y2="100%" pathLength={1} strokeDasharray={`${reach} 2`} stroke="currentColor" strokeLinecap="round"
        className="[stroke-width:var(--h)] motion-safe:animate-[draw_500ms_var(--ease-out-expo)_backwards]" />
    </svg>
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

/** Copy morphs into "Copied!" (width animates via layout), then resets. */
export function CopyButton({ text, copied, onCopy, label, className = 'border-line text-ink hover:border-ink' }: { text: string; copied: string | null; onCopy: (t: string) => void; label?: string; className?: string }) {
  const done = copied === text
  return (
    <motion.button
      layout
      transition={SPRING}
      style={{ borderRadius: 999 }} // inline, so motion can correct it while the width morphs
      type="button"
      onClick={() => onCopy(text)}
      aria-label={label ?? `Copy ${displayUrl(text)}`}
      className={cn('inline-flex h-11 shrink-0 items-center justify-center overflow-hidden border-[1.5px] px-5 font-bold transition-colors duration-200', className, done && 'border-mark bg-mark text-on-mark hover:border-mark')}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={done ? 'done' : 'idle'}
          className="inline-flex items-center gap-1.5"
          initial={{ opacity: 0, y: done ? 8 : -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: done ? -8 : 8 }}
          transition={SPRING}
        >
          {done && <CheckIcon size={16} className="[stroke-width:3]" />}
          {done ? 'Copied!' : 'Copy'}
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

/** One row of the Links panel. The code is link-blue until its first click, then visited-purple. `layout` makes
 *  prepends cascade existing rows down. With `onOpen` (the dashboard) the row opens the details sheet. */
export function LinkRow({ link, now, copied, onCopy, onOpen }: { link: ShortLink; now: number; copied: string | null; onCopy: (t: string) => void; onOpen: (code: string) => void }) {
  const stopped = isExpired(link.expires_at, now)
  const clicks = stopped ? 'Stopped' : link.click_count ? plural(link.click_count, 'click') : 'No clicks yet'
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={SPRING}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 bg-surface pr-3.5 text-ink sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-5 sm:pr-5"
    >
      <button type="button" onClick={() => onOpen(link.short_code)} aria-haspopup="dialog"
        className="group min-w-0 rounded-2xl pt-3.5 pb-0.5 pl-4.5 text-left -outline-offset-3 sm:py-4 sm:pl-7">
        <span className={cn('block truncate font-mono text-[19px] font-bold underline-offset-4 group-hover:underline sm:text-[22px]', link.click_count ? 'text-visited' : 'text-link')}>
          /{link.short_code}
        </span>
        <span className="block truncate text-[15px] text-muted sm:text-base" title={link.long_url}>{displayUrl(link.long_url)}</span>
      </button>
      <span key={clicks} className={cn('col-start-1 row-start-2 pb-3.5 pl-4.5 text-[15px] font-bold tabular-nums motion-safe:animate-[bump_450ms_var(--ease-out-expo)] sm:col-start-2 sm:row-start-1 sm:p-0 sm:text-lg', stopped && 'text-error')}>
        {clicks}
      </span>
      <div className="col-start-2 row-span-2 row-start-1 sm:col-start-3 sm:row-span-1">
        <CopyButton text={link.short_url} copied={copied} onCopy={onCopy} />
      </div>
    </motion.li>
  )
}

/** Days until a link expires: null never, 0 right away, undefined whatever it is now. */
export type Expiry = number | null | undefined
export const EXPIRY: Array<[Expiry, string]> = [[null, 'Never'], [1, '1 day'], [7, '7 days'], [30, '30 days']]

export function ExpiryPicker({ options, value, onChange }: { options: Array<[Expiry, string]>; value: Expiry; onChange: (days: Expiry) => void }) {
  const id = useId()
  return (
    <div role="radiogroup" aria-labelledby={id}>
      <p id={id} className="text-muted">Expires</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map(([days, label]) => (
          <label key={label} className="inline-flex h-12 cursor-pointer items-center rounded-full border-[1.5px] border-line px-4 font-semibold transition-colors hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-(--focus)">
            <input type="radio" name={id} checked={value === days} onChange={() => onChange(days)} className="sr-only" />
            {label}
          </label>
        ))}
      </div>
    </div>
  )
}

export const LIST = 'divide-y divide-line overflow-hidden rounded-[20px] bg-surface sm:rounded-3xl'

/** The input bar. The ring is drawn on the whole pill, so its children keep an ink one for the buttons inside. */
export const PILL = 'relative z-10 flex h-(--h) items-center rounded-full pr-2 outline-(--focus) *:[--focus:var(--ink)] has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-3 sm:pr-2.5'
export const PILL_INPUT = 'mr-2 h-full min-w-0 flex-1 rounded-full bg-transparent pl-5.5 outline-none focus-visible:outline-none sm:pl-7'
