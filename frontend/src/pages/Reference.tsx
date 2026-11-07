import type { ReactNode } from 'react'
import { Badge } from '../components/ui/badge'
import { CONTAINER, CodeSamples, Footer, Navbar, Reveal } from '../components/site'
import { cn } from '../lib/utils'

// Every rule below is enforced in backend/app/schemas.py and routes.py; keep them in sync.
const SECTIONS: Array<[string, string]> = [
  ['overview', 'Overview'],
  ['shorten', 'POST /shorten'],
  ['analytics', 'GET /analytics'],
  ['redirect', 'GET /{short_code}'],
  ['errors', 'Errors'],
]

/** Three columns on wider screens; on phones the second column folds under the first so the prose gets the width. */
function DocTable({ head, rows }: { head: [string, string, string]; rows: Array<[string, string, string]> }) {
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <table className="w-full text-left">
        <thead className="bg-field">
          <tr>
            {head.map((h, j) => (
              <th key={h} scope="col" className={cn('px-3.5 py-2.5 font-mono text-[11px] font-normal text-faint', j === 1 && 'max-sm:hidden')}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([name, kind, rules]) => (
            <tr key={name}>
              <td className="w-[120px] px-3.5 py-2.5 align-top font-mono text-[11px] text-ink sm:w-[150px]">
                {name}
                <span className="mt-0.5 block text-muted sm:hidden">{kind}</span>
              </td>
              <td className="w-[150px] px-3.5 py-2.5 align-top font-mono text-[11px] text-muted max-sm:hidden">{kind}</td>
              <td className="px-3.5 py-2.5 align-top text-sm text-muted [overflow-wrap:anywhere]">{rules}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Endpoint({ id, method, path, children }: { id: string; method: 'GET' | 'POST'; path: string; children: ReactNode }) {
  return (
    <Reveal>
      <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 space-y-4 border-t border-line pt-8">
        <h2 id={`${id}-title`} className="flex items-center gap-2.5">
          <Badge variant={method === 'POST' ? 'default' : 'outline'}>{method}</Badge>
          <span className="font-mono text-[13px] font-medium tracking-tight">{path}</span>
        </h2>
        {children}
      </section>
    </Reveal>
  )
}

export default function Reference() {
  return (
    <div className="min-h-dvh bg-bg font-sans text-ink">
      <Navbar />
      <div className={cn(CONTAINER, 'flex gap-16 pt-12 pb-24 sm:pt-16 sm:pb-30')}>
        <aside className="sticky top-24 hidden h-fit w-[220px] shrink-0 lg:block">
          <p className="mb-2 font-mono text-[11px] text-faint">reference</p>
          <nav aria-label="API reference">
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className={cn('block rounded-[4px] px-2.5 py-1.5 text-muted transition-colors hover:bg-field hover:text-ink', id === 'overview' ? 'text-sm font-medium' : 'font-mono text-[13px]')}>
                {label}
              </a>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-10">
          <header id="overview" className="scroll-mt-24 space-y-3">
            <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.04em] sm:text-4xl">API reference</h1>
            <p className="max-w-[760px] leading-relaxed text-muted">
              JSON in, JSON out. No API keys today; every request is validated before it reaches the database. Interactive OpenAPI docs are served at <span className="font-mono text-[13px] text-ink">/docs</span> on the API host.
            </p>
          </header>

          <Endpoint id="shorten" method="POST" path="/api/v1/shorten">
            <p className="leading-relaxed text-muted">Create a short link. Returns 201 with the link, or 409 if the alias is taken.</p>
            <DocTable head={['field', 'type', 'rules']} rows={[
              ['long_url', 'string', 'Required. http or https only, ≤ 2048 chars, no whitespace or control characters, not a ZipLnk URL.'],
              ['custom_alias', 'string?', '3–32 chars, ^[A-Za-z0-9_-]+$, not reserved (api, app, docs, health, reference, …). Omit for a random 6-char Base62 code.'],
              ['expires_in_days', 'int?', '1–3650. After expiry the code answers 404.'],
            ]} />
            <div className="grid gap-4 xl:grid-cols-2">
              <CodeSamples samples={['curl', 'fetch']} />
              <CodeSamples samples={['response']} />
            </div>
          </Endpoint>

          <Endpoint id="analytics" method="GET" path="/api/v1/analytics">
            <p className="leading-relaxed text-muted">Click counts for your links, newest first. Pass the codes you own; the app never asks for anyone else’s.</p>
            <DocTable head={['query', 'type', 'rules']} rows={[
              ['codes', 'string[]', 'Required. Repeatable, up to 100: ?codes=py-docs&codes=3SFf76. Without it the API answers 422: it never lists links you did not ask about.'],
              ['limit', 'int', '1–100, default 50'],
              ['offset', 'int', '≥ 0, default 0'],
            ]} />
          </Endpoint>

          <Endpoint id="redirect" method="GET" path="/{short_code}">
            <p className="leading-relaxed text-muted">
              The redirect. One indexed UPDATE … RETURNING counts the click and fetches the destination, then answers 302 Found with Cache-Control: no-store so the next click is counted too.
            </p>
            <DocTable head={['status', 'when', 'body']} rows={[
              ['302', 'found', 'Location: <long_url>'],
              ['404', 'unknown or expired', 'JSON error for API clients; browsers are sent to this site’s not-found page.'],
            ]} />
          </Endpoint>

          <Reveal>
            <section id="errors" aria-labelledby="errors-title" className="scroll-mt-24 space-y-4 border-t border-line pt-8">
              <h2 id="errors-title" className="text-base font-semibold tracking-[-0.02em]">Errors</h2>
              <p className="leading-relaxed text-muted">Errors are JSON with a <span className="font-mono text-[13px] text-ink">detail</span> field.</p>
              <DocTable head={['status', 'meaning', 'example detail']} rows={[
                ['404', 'not found', 'Short link not found or expired'],
                ['409', 'conflict', "Alias 'py-docs' is already taken"],
                ['422', 'invalid input', 'URL is longer than 2048 characters'],
                ['429', 'rate limited', 'Too many requests, retry after the Retry-After header'],
                ['503', 'unavailable', 'Database unavailable · Could not allocate a short code, retry'],
              ]} />
            </section>
          </Reveal>
        </main>
      </div>
      <Footer />
    </div>
  )
}
