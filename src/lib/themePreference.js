const themeStorageKey = 'vm-theme'
const paletteStorageKey = 'vm-palette'
const palettes = new Set(['sage', 'ocean', 'berry', 'amber', 'indigo', 'teal', 'coral', 'slate'])
export const themeChangeEvent = 'medvaidya:theme-change'
export const paletteChangeEvent = 'medvaidya:palette-change'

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
  applyThemeToDocument(theme)
  publishThemeChange(theme)
}

export function applyThemeToDocument(theme) {
  const isDark = theme === 'dark'
  const root = document.documentElement
  root.classList.toggle('dark-theme', isDark)
  root.dataset.theme = isDark ? 'dark' : 'light'
  root.style.colorScheme = isDark ? 'dark' : 'light'
  const meta = typeof document !== 'undefined' && typeof document.querySelector === 'function'
    ? document.querySelector('meta[name="theme-color"]')
    : null
  if (meta) meta.setAttribute('content', isDark ? '#09090b' : '#f8faf9')
}

export function applyPaletteToDocument(palette) {
  const resolvedPalette = palettes.has(palette) ? palette : 'sage'
  const root = document.documentElement
  for (const value of palettes) root.classList.toggle(`palette-${value}`, value === resolvedPalette)
  root.dataset.palette = resolvedPalette
}

export function savePalettePreference(palette) {
  if (!palettes.has(palette)) throw new Error('Unsupported color palette.')
  window.localStorage.setItem(paletteStorageKey, palette)
  applyPaletteToDocument(palette)
  window.dispatchEvent(new CustomEvent(paletteChangeEvent, { detail: palette }))
}
