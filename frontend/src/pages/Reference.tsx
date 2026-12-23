import type { ReactNode } from 'react'
import { CodeSamples, Footer, Navbar, PAGE } from '../components/site'
import { cn } from '../lib/utils'

// Every rule below is enforced in backend/app/schemas.py and routes.py; keep them in sync.
const SECTIONS: Array<[string, string]> = [
  ['overview', 'Overview'],
  ['shorten', 'POST /shorten'],
  ['analytics', 'GET /analytics'],
  ['redirect', 'GET /{short_code}'],
  ['errors', 'Errors'],
]

const CODE_PANEL = 'rounded-[20px] bg-night p-4 sm:rounded-3xl sm:p-6'

/** Three columns on wider screens; on phones the second column folds under the first so the prose gets the width. */
function DocTable({ head, rows }: { head: [string, string, string]; rows: Array<[string, string, string]> }) {
  return (
    <div className="overflow-hidden rounded-[20px] bg-surface sm:rounded-3xl">
      <table className="w-full text-left">
        <thead className="border-b border-line">
          <tr>
            {head.map((h, j) => (
              <th key={h} scope="col" className={cn('px-4.5 py-3.5 font-semibold text-muted sm:px-6', j === 1 && 'max-sm:hidden', j === 2 && 'max-sm:pl-0')}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([name, kind, rules]) => (
            <tr key={name}>
              <td className="w-[150px] py-3.5 pr-3 pl-4.5 align-top font-mono text-[15px] font-bold [overflow-wrap:anywhere] sm:w-[210px] sm:px-6">
                {name}
                <span className="mt-0.5 block font-normal text-muted sm:hidden">{kind}</span>
              </td>
              <td className="w-[150px] px-6 py-3.5 align-top font-mono text-[15px] text-muted max-sm:hidden">{kind}</td>
              <td className="py-3.5 pr-4.5 align-top [overflow-wrap:anywhere] sm:px-6">{rules}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Endpoint({ id, method, path, children }: { id: string; method: 'GET' | 'POST'; path: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-8 space-y-5">
      <h2 id={`${id}-title`} className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <span className={cn('rounded-full px-4 py-1.5 font-bold', method === 'POST' ? 'bg-mark text-on-mark' : 'bg-link text-surface')}>{method}</span>
        <span className="font-mono text-xl font-bold [overflow-wrap:anywhere] sm:text-2xl">{path}</span>
      </h2>
      {children}
    </section>
  )
}

export default function Reference() {
  return (
    <div className="min-h-dvh bg-bg font-sans text-ink">
      <div className={PAGE}>
      <div className="px-3 pt-1 sm:px-12 sm:pt-3 lg:px-14"><Navbar /></div>
      <div className="flex gap-16 px-3 pt-10 pb-20 sm:px-12 sm:pt-16 sm:pb-28 lg:px-14">
        <aside className="sticky top-8 hidden h-fit w-[230px] shrink-0 lg:block">
          <nav aria-label="API reference">
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className={cn('flex h-11 items-center underline-offset-4 hover:underline', id !== 'overview' && id !== 'errors' ? 'font-mono' : 'font-semibold')}>
                {label}
              </a>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-16">
          <header id="overview" className="scroll-mt-8 space-y-5">
            <h1 className="display text-[42px] sm:text-[68px]">API reference</h1>
            <p className="max-w-[62ch] text-lg leading-normal sm:text-xl">
              JSON in, JSON out. No API keys today; every request is validated before it reaches the database. Interactive OpenAPI docs are served at <span className="font-mono text-[0.9em] font-bold">/docs</span> on the API host.
            </p>
          </header>

          <Endpoint id="shorten" method="POST" path="/api/v1/shorten">
            <p className="max-w-[68ch] text-lg leading-normal">Create a short link. Returns 201 with the link, or 409 if the alias is taken.</p>
            <DocTable head={['field', 'type', 'rules']} rows={[
              ['long_url', 'string', 'Required. http or https only, ≤ 2048 chars, no whitespace or control characters, not a ZipLnk URL.'],
              ['custom_alias', 'string?', '3–32 chars, ^[A-Za-z0-9_-]+$, not reserved (api, app, docs, health, reference, …). Omit for a random 6-char Base62 code.'],
              ['expires_in_days', 'int?', '1–3650. After expiry the code answers 404.'],
            ]} />
            <div className="grid gap-4">
              <CodeSamples className={CODE_PANEL} samples={['curl', 'fetch']} />
              <CodeSamples className={CODE_PANEL} samples={['response']} />
            </div>
          </Endpoint>

          <Endpoint id="analytics" method="GET" path="/api/v1/analytics">
            <p className="max-w-[68ch] text-lg leading-normal">Click counts for your links, newest first. Pass the codes you own; the app never asks for anyone else’s.</p>
            <DocTable head={['query', 'type', 'rules']} rows={[
              ['codes', 'string[]', 'Required. Repeatable, up to 100: ?codes=py-docs&codes=3SFf76. Without it the API answers 422: it never lists links you did not ask about.'],
              ['limit', 'int', '1–100, default 50'],
              ['offset', 'int', '≥ 0, default 0'],
            ]} />
          </Endpoint>

          <Endpoint id="redirect" method="GET" path="/{short_code}">
            <p className="max-w-[68ch] text-lg leading-normal">
              The redirect. One indexed UPDATE … RETURNING counts the click and fetches the destination, then answers 302 Found with Cache-Control: no-store so the next click is counted too.
            </p>
            <DocTable head={['status', 'when', 'body']} rows={[
              ['302', 'found', 'Location: <long_url>'],
              ['404', 'unknown or expired', 'JSON error for API clients; browsers are sent to this site’s not-found page.'],
            ]} />
          </Endpoint>

            <section id="errors" aria-labelledby="errors-title" className="scroll-mt-8 space-y-5">
              <h2 id="errors-title" className="display text-3xl sm:text-4xl">Errors</h2>
              <p className="max-w-[68ch] text-lg leading-normal">Errors are JSON with a <span className="font-mono text-[0.9em] font-bold">detail</span> field.</p>
              <DocTable head={['status', 'meaning', 'example detail']} rows={[
                ['404', 'not found', 'Short link not found or expired'],
                ['409', 'conflict', "Alias 'py-docs' is already taken"],
                ['422', 'invalid input', 'URL is longer than 2048 characters'],
                ['429', 'rate limited', 'Too many requests, retry after the Retry-After header'],
                ['503', 'unavailable', 'Database unavailable · Could not allocate a short code, retry'],
              ]} />
            </section>
        </main>
      </div>
      <Footer />
      </div>
    </div>
  )
}
