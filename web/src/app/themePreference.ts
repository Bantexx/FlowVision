export type ThemePreference = 'light' | 'dark' | 'auto'

const KEY = 'flowvision-theme'

export function readThemePreference(): ThemePreference {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' || value === 'auto' ? value : 'dark'
  } catch { return 'auto' }
}

export function saveThemePreference(value: ThemePreference) {
  try { localStorage.setItem(KEY, value) } catch { /* storage can be unavailable */ }
}
