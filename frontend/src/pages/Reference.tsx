import type { ReactNode } from 'react'
import { CodeSamples, Footer, Navbar, PAGE } from '../components/site'
import { cn } from '../lib/utils'

// Every rule below is enforced in backend/app/schemas.py and routes.py; keep them in sync.
const SECTIONS: Array<[string, string]> = [
  ['overview', 'Overview'],
  ['auth', 'Sign-in and keys'],
  ['shorten', 'POST /shorten'],
  ['links', 'GET /links'],
  ['stats', 'GET /stats'],
  ['edit', 'PATCH /links'],
  ['delete', 'DELETE /links'],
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

function Endpoint({ id, method, path, children }: { id: string; method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-8 space-y-5">
      <h2 id={`${id}-title`} className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <span className={cn('rounded-full px-4 py-1.5 font-bold', method === 'POST' ? 'bg-mark text-on-mark' : method === 'DELETE' ? 'bg-error text-surface' : method === 'PATCH' ? 'bg-visited text-surface' : 'bg-link text-surface')}>{method}</span>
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
              <a key={id} href={`#${id}`} className={cn('flex h-11 items-center underline-offset-4 hover:underline', label.includes('/') ? 'font-mono text-[15px]' : 'font-semibold')}>
                {label}
              </a>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-16">
          <header id="overview" className="scroll-mt-8 space-y-5">
            <h1 className="display text-[42px] sm:text-[68px]">API reference</h1>
            <p className="max-w-[62ch] text-lg leading-normal sm:text-xl">
              JSON in, JSON out. Every request is validated before it reaches the database. Interactive OpenAPI docs are served at <span className="font-mono text-[0.9em] font-bold">/docs</span> on the API host.
            </p>
          </header>

          <section id="auth" aria-labelledby="auth-title" className="scroll-mt-8 space-y-5">
            <h2 id="auth-title" className="display text-3xl sm:text-4xl">Sign-in and keys</h2>
            <p className="max-w-[68ch] text-lg leading-normal">
              Following a short link needs nothing. Every call under <span className="font-mono text-[0.9em] font-bold">/api/v1</span> needs a personal key, and only ever sees the links of the account behind it. Create one in the app: sign in, press the round button at the top, then Manage account and API keys. Send it as <span className="font-mono text-[0.9em] font-bold [overflow-wrap:anywhere]">Authorization: Bearer ak_…</span> and keep it out of public code. You can revoke a key in the same place; it can take about a minute to stop working.
            </p>
          </section>

          <Endpoint id="shorten" method="POST" path="/api/v1/shorten">
            <p className="max-w-[68ch] text-lg leading-normal">Create a short link. Returns 201 with the link, or 409 if the alias is taken.</p>
            <DocTable head={['field', 'type', 'rules']} rows={[
              ['long_url', 'string', 'Required. http or https only, ≤ 2048 chars once encoded, no whitespace or control characters, not a ZipLnk URL.'],
              ['custom_alias', 'string?', '3–32 chars, ^[A-Za-z0-9_-]+$, not reserved (api, app, docs, health, reference, …). Omit for a random 6-char Base62 code.'],
              ['expires_in_days', 'int?', '1–3650. After expiry the code answers 404.'],
            ]} />
            <div className="grid gap-4">
              <CodeSamples className={CODE_PANEL} samples={['curl', 'fetch']} />
              <CodeSamples className={CODE_PANEL} samples={['response']} />
            </div>
          </Endpoint>

          <Endpoint id="links" method="GET" path="/api/v1/links">
            <p className="max-w-[68ch] text-lg leading-normal">Your links with their click counts, newest first, as <span className="font-mono text-[0.9em] font-bold">{'{ "items": […] }'}</span>.</p>
            <DocTable head={['query', 'type', 'rules']} rows={[
              ['limit', 'int', '1–500, default 100'],
              ['offset', 'int', '≥ 0, default 0'],
            ]} />
          </Endpoint>

          <Endpoint id="stats" method="GET" path="/api/v1/links/{short_code}/stats">
            <p className="max-w-[68ch] text-lg leading-normal">
              One link’s clicks over the last 30 days, today included. Days are in UTC. Link previews and bots that say what they are aren’t counted. Answers 200, or 404 when the link isn’t yours or doesn’t exist.
            </p>
            <DocTable head={['field', 'type', 'rules']} rows={[
              ['clicks', 'int', 'Total for the 30 days. All time is click_count on the link.'],
              ['days', '{ day, clicks }[]', '30 entries, oldest first, including days with no clicks.'],
              ['sources', '{ name, clicks }[]', 'At most five site names, biggest first, then other with the rest. direct means no usable referring site.'],
              ['devices', '{ name, clicks }[]', 'phone, tablet or computer, biggest first. Most iPads present themselves as Macs and count as computers.'],
            ]} />
          </Endpoint>

          <Endpoint id="edit" method="PATCH" path="/api/v1/links/{short_code}">
            <p className="max-w-[68ch] text-lg leading-normal">
              Change where a link goes or when it expires. Only the fields you send change; the code and its clicks stay. Answers 200 with the link, or 404 when it isn’t yours or doesn’t exist.
            </p>
            <DocTable head={['field', 'type', 'rules']} rows={[
              ['long_url', 'string?', 'Same rules as when you create a link.'],
              ['expires_in_days', 'int | null', '0–3650, counted from now. 0 stops the link right away, null means it never expires.'],
            ]} />
          </Endpoint>

          <Endpoint id="delete" method="DELETE" path="/api/v1/links/{short_code}">
            <p className="max-w-[68ch] text-lg leading-normal">
              Stops the link for everyone, right away. Answers 204, or 404 when the link isn’t yours or doesn’t exist. It can’t be undone, and the code is never given out again.
            </p>
          </Endpoint>

          <Endpoint id="redirect" method="GET" path="/{short_code}">
            <p className="max-w-[68ch] text-lg leading-normal">
              The redirect. One indexed UPDATE … RETURNING counts the click and fetches the destination, then answers 302 Found with Cache-Control: no-store so the next click is counted too. The same transaction adds it to the day’s total. Link previews and bots are sent on without being counted.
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
                ['401', 'not signed in', 'Sign in to use ZipLnk'],
                ['404', 'not found', 'Short link not found or expired'],
                ['409', 'conflict', "Alias 'py-docs' is already taken"],
                ['422', 'invalid input', 'URL is longer than 2048 characters'],
                ['429', 'rate limited', 'Too many requests, retry after the Retry-After header'],
                ['503', 'unavailable', 'Database unavailable · Sign-in is unavailable, retry'],
              ]} />
            </section>
        </main>
      </div>
      <Footer />
      </div>
    </div>
  )
}
