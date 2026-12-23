import { Route } from '../components/link-kit'
import { Navbar, PAGE } from '../components/site'
import { Button } from '../components/ui/button'

// Shown for unknown site paths, and for unknown/expired short links opened in a browser
// (the API redirects those here as /not-found?code=…). The Z sets off and never arrives.
export default function NotFound() {
  const code = new URLSearchParams(window.location.search).get('code')
  const tag = code ? `/${code}` : window.location.pathname
  return (
    <div className="flex min-h-dvh flex-col bg-bg font-sans text-ink">
      <div className={PAGE}>
        <div className="px-3 pt-1 sm:px-12 sm:pt-3 lg:px-14"><Navbar /></div>
        <main className="px-3 pt-10 pb-16 sm:px-12 sm:pt-14 lg:px-14">
          <h1 className="display">
            <span className="block text-[min(14.4vw,112px)] leading-[0.94] font-stretch-62% tracking-[-0.015em] [word-spacing:0.08em]">This link doesn’t </span>
            <span className="block text-[min(10.6vw,92px)] leading-[0.98] font-stretch-125% tracking-[-0.03em]">go anywhere.</span>
          </h1>
          <div className="relative mt-10 h-64 max-w-[760px] [--h:64px] sm:mt-12 sm:h-80 sm:[--h:84px]">
            <Route className="text-line" reach={0.62} />
            <p className="relative flex h-(--h) items-center rounded-full bg-on-mark px-5.5 dark:bg-surface font-mono text-[17px] font-bold text-white sm:px-8 sm:text-[22px]">
              <span className="truncate">404 · {tag}</span>
            </p>
            <div className="absolute bottom-0 left-0 max-w-[430px] max-sm:static max-sm:mt-34">
              <p className="text-lg leading-normal sm:text-xl">The short code doesn’t exist, or the link was stopped. Check the link with whoever shared it.</p>
            </div>
          </div>
          <div className="mt-8 flex flex-wrap gap-2.5">
            <Button asChild size="lg"><a href="/app">Shorten a link</a></Button>
            <Button asChild size="lg" variant="outline"><a href="/">Go home</a></Button>
          </div>
        </main>
      </div>
    </div>
  )
}
