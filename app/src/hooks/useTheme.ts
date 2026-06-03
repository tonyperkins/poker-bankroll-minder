import { useEffect, useState } from 'react'

export type Theme = 'dark' | 'dark-hc' | 'dim' | 'light'

const THEMES: Theme[] = ['dark', 'dark-hc', 'dim', 'light']

export const THEME_LABELS: Record<Theme, string> = {
  'dark':    'Dark',
  'dark-hc': 'Dark · High Contrast',
  'dim':     'Dim',
  'light':   'Light',
}

const STORAGE_KEY = 'bankroll-theme'

function getStored(): Theme {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v && THEMES.includes(v as Theme)) return v as Theme
  } catch { /* ignore */ }
  return 'dark'
}

function apply(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme)
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(getStored)

  useEffect(() => {
    apply(theme)
    try { localStorage.setItem(STORAGE_KEY, theme) } catch { /* ignore */ }
  }, [theme])

  // Apply immediately on mount (before React paint) to avoid flash
  useEffect(() => { apply(getStored()) }, [])

  function cycleTheme() {
    setThemeState(cur => {
      const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]
      return next
    })
  }

  function setTheme(t: Theme) {
    setThemeState(t)
  }

  return { theme, cycleTheme, setTheme }
}
