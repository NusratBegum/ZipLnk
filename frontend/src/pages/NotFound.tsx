import { ArrowIcon } from '../components/icons'
import { Navbar } from '../components/site'
import { Button } from '../components/ui/button'

// Shown for unknown site paths, and for unknown/expired short links opened in a browser
// (the API redirects those here as /not-found?code=…).
export default function NotFound() {
  const code = new URLSearchParams(window.location.search).get('code')
  const tag = code ? `/${code}` : window.location.pathname
  return (
    <div className="flex min-h-dvh flex-col bg-bg font-sans text-ink">
      <Navbar />
      <main className="flex flex-1 items-center px-4">
        <div className="mx-auto w-full max-w-[560px] space-y-5 py-24">
          <p className="flex items-center gap-2 font-mono text-[11px] text-faint">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
            404 · <span className="truncate">{tag}</span>
          </p>
          <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.04em] sm:text-4xl">
            This link doesn’t
            <br />
            go anywhere.
          </h1>
          <p className="max-w-[460px] leading-relaxed text-muted">The short code doesn’t exist, or it expired. Check the link with whoever shared it.</p>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button asChild size="lg"><a href="/app">Shorten a link <ArrowIcon size={16} /></a></Button>
            <Button asChild size="lg" variant="ghost"><a href="/">Go home</a></Button>
          </div>
        </div>
      </main>
    </div>
  )
}
