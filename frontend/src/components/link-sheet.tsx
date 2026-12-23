import { useEffect, useId, useRef, type Ref } from 'react'
import { encode } from 'uqr'
import type { ShortLink } from '../lib/api'
import { displayUrl, expiryLabel, isExpired, plural } from '../lib/format'
import { DownloadIcon, ExternalIcon, XIcon } from './icons'
import { CopyButton, ShortUrl } from './link-kit'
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

type Props = {
  link: ShortLink | null
  now: number
  copied: string | null
  onCopy: (text: string) => void
  onClose: () => void
  onRemove: (code: string) => void
  announce: (message: string) => void
}

/** Link details: a centred dialog on desktop, a bottom sheet on phones. Native <dialog> gives focus trap, Esc and focus return. */
export function LinkSheet({ link, now, copied, onCopy, onClose, onRemove, announce }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const qr = useRef<SVGSVGElement>(null)
  const titleId = useId()
  const last = useRef(link) // keep the content on screen while the dialog fades out
  if (link) last.current = link
  const shown = link ?? last.current

  useEffect(() => {
    const el = dialog.current
    if (link && !el?.open) el?.showModal()
    if (!link && el?.open) el.close()
  }, [link])

  const expired = shown ? isExpired(shown.expires_at, now) : false
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()} // tap on the backdrop closes
      className="m-auto w-[calc(100%-2rem)] max-w-[460px] translate-y-3 rounded-[32px] bg-surface p-0 text-ink opacity-0 transition-[opacity,translate,display,overlay] transition-discrete duration-200 ease-out-expo backdrop:bg-[#05031a]/70 open:translate-y-0 open:opacity-100 motion-reduce:transition-none max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none starting:open:translate-y-3 starting:open:opacity-0"
    >
      {shown && (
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
                <dd className={`font-semibold ${term === 'Expiry' && expired ? 'text-error' : ''}`}>{value}</dd>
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

          <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
            <p className="text-[15px] leading-snug text-muted">Removing only clears it from this browser. The link keeps working.</p>
            <Button variant="ghost" className="hover:bg-bg" onClick={() => onRemove(shown.short_code)}>
              Remove
            </Button>
          </div>
        </div>
      )}
    </dialog>
  )
}
