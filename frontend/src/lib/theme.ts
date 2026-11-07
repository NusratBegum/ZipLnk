import { useEffect, useState } from 'react'

const STORAGE_THEME = 'ziplnk-theme'

/** Dark/light toggle. index.html applies the saved/system theme before paint; this keeps it in sync. */
export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem(STORAGE_THEME, dark ? 'dark' : 'light')
    } catch {
      /* preference just won't persist */
    }
  }, [dark])
  return [dark, () => setDark((d) => !d)]
}
