const themeStorageKey = 'vm-theme'
export const themeChangeEvent = 'medvaidya:theme-change'

function publishThemeChange(theme) {
  window.dispatchEvent(new CustomEvent(themeChangeEvent, { detail: theme }))
}

export function resolveThemePreference(savedTheme, prefersDark) {
  if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme
  return prefersDark ? 'dark' : 'light'
}

export function getInitialTheme() {
  const savedTheme = window.localStorage.getItem(themeStorageKey)
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches === true
  return resolveThemePreference(savedTheme, prefersDark)
}

export function followSystemTheme(setTheme) {
  if (['light', 'dark'].includes(window.localStorage.getItem(themeStorageKey))) {
    return () => {}
  }

  const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!mediaQuery) return () => {}

  const updateTheme = (event) => {
    const theme = event.matches ? 'dark' : 'light'
    setTheme(theme)
    publishThemeChange(theme)
  }
  if (mediaQuery.addEventListener) {
    mediaQuery.addEventListener('change', updateTheme)
    return () => mediaQuery.removeEventListener('change', updateTheme)
  }

  mediaQuery.addListener(updateTheme)
  return () => mediaQuery.removeListener(updateTheme)
}

export function saveThemePreference(theme) {
  window.localStorage.setItem(themeStorageKey, theme)
  publishThemeChange(theme)
}
