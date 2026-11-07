import { useState } from 'react'
import { flushSync } from 'react-dom'

const STORAGE_THEME = 'ziplnk-theme'

/** Dark/light toggle. index.html applies the saved/system theme before paint; this switches it smoothly. */
export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggle = () => {
    const next = !document.documentElement.classList.contains('dark')
    const apply = () => {
      flushSync(() => setDark(next)) // icon and colours change in the same frame
      document.documentElement.classList.toggle('dark', next)
    }
    // Crossfade the whole page (see ::view-transition in index.css) instead of swapping every colour at once.
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply)
    else apply()
    try {
      localStorage.setItem(STORAGE_THEME, next ? 'dark' : 'light')
    } catch {
      /* preference just won't persist */
    }
  }
  return [dark, toggle]
}
