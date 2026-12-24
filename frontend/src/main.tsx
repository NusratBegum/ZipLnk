import { StrictMode, Suspense, lazy, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/jetbrains-mono'
import './index.css'
import Home from './pages/Home'
import NotFound from './pages/NotFound'
import Privacy from './pages/Privacy'
import Reference from './pages/Reference'

// On demand: it brings Clerk's sign-in with it, which no other page needs.
const Dashboard = lazy(() => import('./pages/Dashboard'))

// shortcut: five static routes resolved from the path (full page loads); move to a router
// if pages start sharing client state or need nested layouts.
const ROUTES: Record<string, [ComponentType, string]> = {
  '/': [Home, 'ZipLnk · short links that report back'],
  '/app': [Dashboard, 'Shorten a link · ZipLnk'],
  '/reference': [Reference, 'API reference · ZipLnk'],
  '/privacy': [Privacy, 'Privacy · ZipLnk'],
}
const path = window.location.pathname.replace(/\/+$/, '') || '/'
const [Page, title] = ROUTES[path] ?? [NotFound, 'Link not found · ZipLnk']
document.title = title

const root = document.getElementById('root')
if (!root) throw new Error('#root element missing from index.html')

createRoot(root).render(
  <StrictMode>
    {/* "user": honours prefers-reduced-motion by skipping transform/layout animation, keeping fades */}
    <MotionConfig reducedMotion="user">
      <Suspense><Page /></Suspense>
    </MotionConfig>
  </StrictMode>,
)
