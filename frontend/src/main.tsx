import { StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/jetbrains-mono'
import './index.css'
import Dashboard from './pages/Dashboard'
import Home from './pages/Home'
import NotFound from './pages/NotFound'
import Reference from './pages/Reference'

// shortcut: four static routes resolved from the path (full page loads); move to a router
// if pages start sharing client state or need nested layouts.
const ROUTES: Record<string, [ComponentType, string]> = {
  '/': [Home, 'ZipLnk · short links that report back'],
  '/app': [Dashboard, 'Shorten a link · ZipLnk'],
  '/reference': [Reference, 'API reference · ZipLnk'],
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
      <Page />
    </MotionConfig>
  </StrictMode>,
)
