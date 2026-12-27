import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from 'react'
import { encode } from 'uqr'
import type { LinkChanges, LinkStats, ShortLink } from '../lib/api'
import { displayUrl, expiryLabel, isExpired, normalizeUrl, plural, timeLeft, urlProblem } from '../lib/format'
import { AlertIcon, DownloadIcon, ExternalIcon, XIcon } from './icons'
import { CopyButton, EXPIRY, ExpiryPicker, ShortUrl, type Expiry } from './link-kit'
import { Statistics } from './link-stats'
import { Button } from './ui/button'

/** QR modules as one SVG path. Black on white in both themes: scanners need the contrast. */
function QrCode({ text, svgRef }: { text: string; svgRef: Ref<SVGSVGElement> }) {
  const { data, size } = encode(text, { ecc: 'M', border: 4 })
  const d = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${size} ${size}`} width={size * 8} height={size * 8}
      shapeRendering="crispEdges" role="img" aria-label={`QR code for ${displayUrl(text)}`} className="size-full">
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}

/** Rasterises the QR SVG to a 1024px PNG (print-ready) and downloads it. */
async function downloadPng(svg: SVGSVGElement, name: string): Promise<void> {
  const src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1024
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, 1024, 1024)
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = `ziplnk-${name}.png`
    a.click()
  } finally {
    URL.revokeObjectURL(src)
  }
}

/** Second step of Delete. It can't be undone, so it says what will happen and starts on the safe answer. */
function ConfirmDelete({ code, titleId, onKeep, onDelete }: { code: string; titleId: string; onKeep: () => void; onDelete: (code: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirm = async () => {
    setBusy(true)
    setError('')
    try {
      await onDelete(code)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Server error. Try again.')
      setBusy(false)
    }
  }
  return (
    <div className="space-y-6 p-5 sm:p-8">
      <div className="space-y-2.5">
        <h2 id={titleId} className="text-[28px] leading-tight font-extrabold tracking-[-0.015em] [overflow-wrap:anywhere]">Delete <span className="font-mono font-bold">/{code}</span>?</h2>
        <p className="text-[17px] leading-normal text-muted">It stops working for everyone, right away. People who click it will see a “link not found” page. This can’t be undone.</p>
      </div>
      {error && <p role="alert" className="flex items-start gap-2 font-medium text-error"><AlertIcon size={18} className="mt-0.75 shrink-0" />{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button autoFocus variant="outline" className="h-12 px-3" onClick={onKeep}>Keep link</Button>
        <Button variant="danger" className="h-12 px-3" disabled={busy} onClick={() => void confirm()}>{busy ? 'Deleting…' : 'Delete link'}</Button>
      </div>
    </div>
  )
}

/** Second step of Edit link: where it goes and when it expires. Only what was changed is sent. */
function EditLink({ link, now, titleId, onDone, onSave }: { link: ShortLink; now: number; titleId: string; onDone: () => void; onSave: Props['onSave'] }) {
  const title = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const ids = useId()
  const [url, setUrl] = useState(link.long_url)
  const [current] = useState<Expiry>(link.expires_at ? undefined : null)
  const [expiry, setExpiry] = useState(current)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stopped = isExpired(link.expires_at, now)

  // Not the address field: that would open a phone's keyboard over the rest of the sheet.
  useEffect(() => title.current?.focus(), [])

  const fail = (message: string) => {
    setError(message)
    input.current?.focus()
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const longUrl = normalizeUrl(url)
    const problem = longUrl !== link.long_url && urlProblem(longUrl)
    if (problem) return fail(problem)
    setBusy(true)
    setError('')
    try {
      await onSave(link.short_code, {
        ...(longUrl !== link.long_url && { long_url: longUrl }),
        ...(expiry !== current && { expires_in_days: expiry }),
      })
      onDone()
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Server error. Try again.')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6 p-5 sm:p-8">
      <h2 ref={title} id={titleId} tabIndex={-1} className="rounded-lg text-[28px] leading-tight font-extrabold tracking-[-0.015em] [overflow-wrap:anywhere]">Edit <span className="font-mono font-bold">/{link.short_code}</span></h2>
      <div>
        <label htmlFor={`${ids}-url`} className="text-muted">Goes to</label>
        <input
          ref={input}
          id={`${ids}-url`}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            setError('')
          }}
          aria-invalid={!!error}
          aria-describedby={`${ids}-note`}
          className={`mt-2 h-12 w-full rounded-full border-[1.5px] bg-bg px-5 text-[17px] ${error ? 'border-error' : 'border-muted'}`}
        />
        <div id={`${ids}-note`} className="mt-2">
          {error
            ? <p role="alert" className="flex items-start gap-2 font-medium text-error"><AlertIcon size={18} className="mt-0.75 shrink-0" />{error}</p>
            : <p className="text-[15px] text-muted">The short link and its QR code stay the same.</p>}
        </div>
      </div>
      <div>
        <ExpiryPicker
          options={[...(link.expires_at ? [[undefined, timeLeft(link.expires_at, now)] as [Expiry, string]] : []), ...EXPIRY, ...(stopped ? [] : [[0, 'Stop now'] as [Expiry, string]])]}
          value={expiry}
          onChange={setExpiry}
        />
        {expiry === 0 && <p className="mt-2 text-[15px] text-muted">Stops for everyone as soon as you save. To start it again, come back and pick a new expiry.</p>}
        {stopped && expiry !== current && <p className="mt-2 text-[15px] text-muted">Starts working again as soon as you save.</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-12 px-3" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-12 px-3" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
      </div>
    </form>
  )
}

type Props = {
  link: ShortLink | null
  now: number
  copied: string | null
  onCopy: (text: string) => void
  onClose: () => void
  onSave: (code: string, changes: LinkChanges) => Promise<void>
  onDelete: (code: string) => Promise<void>
  onStats: (code: string) => Promise<LinkStats>
  announce: (message: string) => void
}

/** Link details: a centred dialog on desktop, a bottom sheet on phones. Native <dialog> gives focus trap, Esc and focus return. */
export function LinkSheet({ link, now, copied, onCopy, onClose, onSave, onDelete, onStats, announce }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const qr = useRef<SVGSVGElement>(null)
  const titleId = useId()
  const [step, setStep] = useState<'details' | 'stats' | 'viewed' | 'edit' | 'edited' | 'confirm' | 'kept'>('details')
  const last = useRef(link) // keep the content on screen while the dialog fades out
  if (link) last.current = link
  const shown = link ?? last.current

  useEffect(() => {
    const el = dialog.current
    if (link && !el?.open) {
      setStep('details')
      el?.showModal()
    }
    if (!link && el?.open) el.close()
  }, [link])

  const stopped = shown ? isExpired(shown.expires_at, now) : false
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()} // tap on the backdrop closes
      className="m-auto w-[calc(100%-2rem)] max-w-[460px] translate-y-3 rounded-[32px] bg-surface p-0 text-ink opacity-0 transition-[opacity,translate,display,overlay] transition-discrete duration-200 ease-out-expo backdrop:bg-[#05031a]/70 open:translate-y-0 open:opacity-100 motion-reduce:transition-none max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none starting:open:translate-y-3 starting:open:opacity-0"
    >
      {shown && step === 'confirm' && <ConfirmDelete code={shown.short_code} titleId={titleId} onKeep={() => setStep('kept')} onDelete={onDelete} />}
      {shown && step === 'edit' && <EditLink link={shown} now={now} titleId={titleId} onDone={() => setStep('edited')} onSave={onSave} />}
      {shown && step === 'stats' && <Statistics link={shown} titleId={titleId} load={onStats} onBack={() => setStep('viewed')} />}
      {shown && step !== 'confirm' && step !== 'edit' && step !== 'stats' && (
        <div className="space-y-6 p-5 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className={`font-mono text-2xl font-bold [overflow-wrap:anywhere] ${shown.click_count ? 'text-visited' : 'text-link'}`}>/{shown.short_code}</h2>
              <p className="mt-1 max-h-32 overflow-y-auto break-all text-muted">{shown.long_url}</p>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close"
              className="-mt-1.5 -mr-1.5 flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-bg">
              <XIcon size={22} />
            </button>
          </div>

          <div className="mx-auto w-[216px] overflow-hidden rounded-[20px] bg-white p-1">
            <QrCode text={shown.short_url} svgRef={qr} />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-full bg-mark py-1.5 pr-1.5 pl-5 text-on-mark [--focus:var(--color-on-mark)]">
            <span className="flex min-w-0 overflow-hidden font-mono font-bold"><ShortUrl link={shown} /></span>
            <CopyButton text={shown.short_url} copied={copied} onCopy={onCopy} className="border-on-mark bg-on-mark text-mark hover:bg-flood-visited hover:text-white" />
          </div>

          <dl className="grid grid-cols-3 gap-3">
            {[
              ['Clicks', plural(shown.click_count, 'click')],
              ['Created', new Date(shown.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })],
              ['Expiry', expiryLabel(shown.expires_at, now)],
            ].map(([term, value]) => (
              <div key={term}>
                <dt className="text-[15px] text-muted">{term}</dt>
                <dd className={`font-semibold ${term === 'Expiry' && stopped ? 'text-error' : ''}`}>{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" className="px-3">
              <a href={shown.short_url} target="_blank" rel="noreferrer">Open link <ExternalIcon size={18} /></a>
            </Button>
            <Button
              variant="outline"
              className="px-3"
              onClick={() => {
                if (!qr.current) return
                downloadPng(qr.current, shown.short_code).then(
                  () => announce('QR code downloaded'),
                  () => announce("Couldn't create the QR image. Try again."),
                )
              }}
            >
              Download QR <DownloadIcon size={18} />
            </Button>
          </div>

          {/* Coming back from a step puts the focus where it was. */}
          <div className="grid grid-cols-3 gap-2 border-t border-line pt-5">
            <Button autoFocus={step === 'viewed'} variant="outline" className="px-1" onClick={() => setStep('stats')}>Statistics</Button>
            <Button autoFocus={step === 'edited'} variant="outline" className="px-1" onClick={() => setStep('edit')}>Edit link</Button>
            <Button autoFocus={step === 'kept'} variant="ghost" className="px-1 text-error hover:bg-bg" onClick={() => setStep('confirm')}>Delete</Button>
          </div>
        </div>
      )}
    </dialog>
  )
}
