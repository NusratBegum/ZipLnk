import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { LinkStats, ShortLink } from '../lib/api'
import { nf, plural } from '../lib/format'
import { AlertIcon } from './icons'
import { Button } from './ui/button'

// A Map, not an object: site names come from strangers, and "constructor" is a valid one.
const NAMES = new Map([['direct', 'Direct or unknown'], ['other', 'Other'], ['phone', 'Phone'], ['tablet', 'Tablet'], ['computer', 'Computer']])

/** "28 Nov". The server's days are UTC, so they are shown as UTC: west of Greenwich they would read a day early. */
const dayLabel = (day: string) => new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

// The day daily counts were released; a link older than this has clicks the chart can't show.
const SINCE = '2026-12-27'

const PLOT = 112 // px, the height of the highest bar

/** Clicks per day. One tab stop: the pointer or the arrow keys pick a day, and a hidden table carries every value. */
function Chart({ days }: { days: LinkStats['days'] }) {
  const [picked, setPicked] = useState<number | null>(null)
  const end = days.length - 1
  const max = Math.max(...days.map((d) => d.clicks))
  const peak = days.findIndex((d) => d.clicks === max)
  const height = (clicks: number) => (clicks / max) * PLOT
  const first = dayLabel(days[0]!.day)
  const last = dayLabel(days[end]!.day)
  const day = picked === null ? null : days[picked]
  const across = (i: number) => ((i + 0.5) / days.length) * 100 // % of the chart's width, at the middle of bar i
  const at = picked === null ? 0 : across(picked)

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    setPicked(Math.min(end, Math.max(0, Math.floor(((e.clientX - left) / width) * days.length))))
  }
  const press = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return // Alt+Left is the browser's Back
    const from = picked ?? end
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: end }[e.key]
    if (to === undefined) return
    e.preventDefault()
    setPicked(Math.min(end, Math.max(0, to)))
  }

  return (
    <div>
      <div className="relative">
        <div
          tabIndex={0}
          role="img"
          aria-label={`Clicks per day, ${first} to ${last}. Most: ${plural(max, 'click')} on ${dayLabel(days[peak]!.day)}. Arrow keys read each day.`}
          onKeyDown={press}
          onPointerMove={point}
          onPointerDown={point}
          // A finger "leaves" as soon as it lifts, and the tapped day should stay.
          onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}
          onPointerCancel={() => setPicked(null)}
          onFocus={() => setPicked((p) => p ?? end)}
          onBlur={() => setPicked(null)}
          className="touch-pan-y rounded-lg pt-6"
        >
          <div className="relative flex items-end gap-0.5 border-b border-line" style={{ height: PLOT + 1 }}>
            {/* At least 4px, so one click beside a very busy day still shows. */}
            {days.map((d) => (
              <div key={d.day} className="flex-1 rounded-t bg-visited" style={{ height: height(d.clicks), minHeight: d.clicks ? 4 : 0 }} />
            ))}
            {/* Shifted like the tooltip, which says the same number when it is on this bar. */}
            {picked !== peak && (
              <span className="absolute bottom-full pb-0.5 text-[15px] font-bold" style={{ left: `${across(peak)}%`, translate: `-${across(peak)}%` }}>{nf.format(max)}</span>
            )}
          </div>
        </div>
        <div aria-live="polite">
          {day && (
            // Shifted by its own share of the width, so it never passes either end.
            <p data-testid="tooltip" className="pointer-events-none absolute rounded-full bg-night px-3 py-1.5 text-[15px] whitespace-nowrap text-white"
              style={{ left: `${at}%`, translate: `-${at}%`, bottom: height(day.clicks) + 8 }}>
              <span className="font-bold">{plural(day.clicks, 'click')}</span> <span className="ml-1">{dayLabel(day.day)}</span>
            </p>
          )}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between text-[15px] text-muted">
        <span>{first}</span>
        <span>{last}</span>
      </div>
      <div className="sr-only">
        <table>
          <caption>Clicks per day</caption>
          <thead><tr><th>Day</th><th>Clicks</th></tr></thead>
          <tbody>
            {days.map((d) => <tr key={d.day}><th>{dayLabel(d.day)}</th><td>{d.clicks}</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** "Came from" and "Devices": each name with its count and a bar measured against the largest. */
function Ranking({ title, items }: { title: string; items: LinkStats['sources'] }) {
  const max = Math.max(...items.map((i) => i.clicks))
  return (
    <div>
      <h3 className="font-bold">{title}</h3>
      <ul aria-label={title} className="mt-2 space-y-2.5">
        {items.map(({ name, clicks }) => (
          <li key={name}>
            <div className="flex justify-between gap-3">
              <span className="truncate" title={NAMES.get(name) ?? name}>{NAMES.get(name) ?? name}</span>
              <span className="font-bold">{nf.format(clicks)}</span>
            </div>
            <div aria-hidden="true" className="h-1.5 min-w-1 rounded-full bg-visited" style={{ width: `${(clicks / max) * 100}%` }} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The Statistics step of the details sheet: the last 30 days, fetched when it opens. */
export function Statistics({ link, titleId, load, onBack }: { link: ShortLink; titleId: string; load: (code: string) => Promise<LinkStats>; onBack: () => void }) {
  const title = useRef<HTMLHeadingElement>(null)
  const [stats, setStats] = useState<LinkStats>()
  const [error, setError] = useState('')

  const fetchStats = async () => {
    title.current?.focus() // also keeps the focus in the sheet when "Try again" goes away
    setError('')
    try {
      setStats(await load(link.short_code))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Server error. Try again.')
    }
  }
  // Once, on opening: `load` is a new function on every poll of the list.
  useEffect(() => void fetchStats(), [])

  const since = stats && Date.parse(link.created_at) < Date.parse(SINCE) && stats.days[0]!.day <= SINCE && (
    <p className="text-[15px] text-muted">Daily counts began on {dayLabel(SINCE)}. Earlier clicks are only in “All time”.</p>
  )

  return (
    <div className="space-y-6 p-5 sm:p-8">
      <h2 ref={title} id={titleId} tabIndex={-1} className="rounded-lg text-[28px] leading-tight font-extrabold tracking-[-0.015em] [overflow-wrap:anywhere]">Statistics <span className="font-mono font-bold">/{link.short_code}</span></h2>
      {error ? (
        <div className="space-y-4">
          <p role="alert" className="flex items-start gap-2 font-medium text-error"><AlertIcon size={18} className="mt-0.75 shrink-0" />{error}</p>
          <Button variant="outline" className="h-12 w-full" onClick={() => void fetchStats()}>Try again</Button>
        </div>
      ) : (
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[15px] text-muted">Last 30 days</p>
            <p aria-live="polite" className="text-[32px] leading-tight font-extrabold">{!stats ? 'Loading…' : stats.clicks ? plural(stats.clicks, 'click') : 'No clicks'}</p>
          </div>
          <div className="pb-1 text-right">
            <p className="text-[15px] text-muted">All time</p>
            <p className="font-bold">{plural(link.click_count, 'click')}</p>
          </div>
        </div>
      )}
      {!error && stats && (stats.clicks ? (
        <>
          <Chart days={stats.days} />
          <div className="grid grid-cols-1 items-start gap-6 min-[340px]:grid-cols-2">
            <Ranking title="Came from" items={stats.sources} />
            <Ranking title="Devices" items={stats.devices} />
          </div>
          {since}
          <p className="text-[15px] text-muted">Days are in UTC. Known link previews and bots aren’t counted.</p>
        </>
      ) : (
        <>
          <p className="text-muted">Share the link and its clicks show up here, day by day.</p>
          {since}
        </>
      ))}
      <Button variant="outline" className="h-12 w-full" onClick={onBack}>Back</Button>
    </div>
  )
}
