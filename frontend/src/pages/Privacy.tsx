import type { ReactNode } from 'react'
import { Footer, GITHUB_URL, Navbar, PAGE } from '../components/site'
import { Button } from '../components/ui/button'

// Every line here is a promise. When stored data, cookies or a host changes, change this page and its date too.
const UPDATED = '27 December 2026'
const KEPT: Array<[what: string, where: string, details: string]> = [
  ['Your account', 'Clerk', 'Your email address, and the basic profile Google shares if you sign in with Google. Also the devices you sign in on, with their IP address and rough location.'],
  ['Your links', 'ZipLnk’s database', 'Where each link goes, its short code, and when it was made and expires.'],
  ['Clicks', 'ZipLnk’s database', 'Daily totals for each link: how many, which site they came from, and phone, tablet or computer. The app shows the last 30 days; older totals stay until you delete the link.'],
  ['Sign-in cookies', 'Your browser', 'Set by Clerk, on the app page only. They keep you signed in and keep bots out.'],
  ['Light or dark', 'Your browser', 'Saved only if you press the switch.'],
]

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-14 gap-y-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <h2 className="display text-3xl text-balance sm:text-4xl">{title}</h2>
      <div className="min-w-0 space-y-4 text-lg leading-normal [&>p]:max-w-[60ch] [&>p]:text-pretty">{children}</div>
    </section>
  )
}

export default function Privacy() {
  return (
    <div className="min-h-dvh bg-bg font-sans text-ink">
      <div className={PAGE}>
        <div className="px-3 pt-1 sm:px-12 sm:pt-3 lg:px-14"><Navbar /></div>
        <main className="space-y-11 px-3 pt-10 pb-20 sm:space-y-14 sm:px-12 sm:pt-16 sm:pb-28 lg:px-14">
          <header className="space-y-5">
            <h1 className="display text-[42px] sm:text-[68px]">Privacy</h1>
            <p className="max-w-[62ch] text-lg leading-normal sm:text-xl">
              ZipLnk keeps your links, daily totals of how often they were opened, from which site and on what kind of device, and what it needs to sign you in. No ads, no trackers, and no record of who clicked.
            </p>
            <p className="text-muted">Last updated {UPDATED}</p>
          </header>

          <Part title="What is kept">
            <dl className="divide-y divide-line overflow-hidden rounded-[20px] bg-surface text-[17px] sm:rounded-3xl">
              {KEPT.map(([what, where, details]) => (
                <div key={what} className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 px-4.5 py-4 sm:gap-x-6 sm:px-6 md:grid-cols-[140px_150px_minmax(0,1fr)]">
                  <dt className="font-bold">{what}</dt>
                  <dd className="text-muted max-md:text-right">{where}</dd>
                  <dd className="max-md:col-span-2">{details}</dd>
                </div>
              ))}
            </dl>
          </Part>

          <Part title="When someone opens your link">
            <p>ZipLnk adds one to that day’s total for the link, along with the site they came from and whether they used a phone, tablet or computer. It doesn’t save who they are, where they are or the time they clicked.</p>
          </Part>

          <Part title="Who can see it">
            <p>Only you see your links in the app. Whoever has a short link can open it, and the person who runs ZipLnk can see the database.</p>
            <p>Clerk handles accounts, Supabase holds the database, FastAPI Cloud runs the short links, and Vercel serves this site. Like most hosts, they may keep technical logs that include IP addresses. Nothing is sold or given to anyone else.</p>
          </Part>

          <Part title="Deleting it">
            <p>One link: open it in the app and choose Delete. Its destination and statistics are erased, and it stops working right away.</p>
            <p>Everything: in the app, press the round button at the top, then Manage account, Security and Delete account. Your account and all your links are deleted, and links you’ve shared stop working.</p>
            <p>The short code, its click count and its dates stay behind, with nothing tying them to you. That way nobody can take over a link you once shared.</p>
            <Button asChild><a href="/app">Open app</a></Button>
          </Part>

          <Part title="Questions">
            <p>Ask on GitHub. Issues there are public, so leave out anything private.</p>
            <a href={`${GITHUB_URL}/issues`} className="inline-flex h-11 items-center font-bold text-link underline underline-offset-4 hover:text-visited">Open an issue</a>
          </Part>
        </main>
        <Footer />
      </div>
    </div>
  )
}
