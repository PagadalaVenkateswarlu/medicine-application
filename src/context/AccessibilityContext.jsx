import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react'

const CONTRAST_KEY = 'med_ui_contrast_v1'
const TEXT_SCALE_KEY = 'med_ui_text_scale_v1'
const LEGACY_PREFERENCES_KEY = 'medv-accessibility-preferences'

const AccessibilityContext = createContext({
  themeMode: 'standard',
  textScale: 100,
  toggleHighContrast: () => {},
  setTextScale: () => {},
  resetAccessibility: () => {},
})

function readInitialThemeMode() {
  try {
    if (localStorage.getItem(CONTRAST_KEY) === 'high-contrast') return 'high-contrast'
    const legacy = JSON.parse(localStorage.getItem(LEGACY_PREFERENCES_KEY) || 'null')
    return legacy?.highContrast ? 'high-contrast' : 'standard'
  } catch {
    return 'standard'
  }
}

function normalizeTextScale(value) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 100
  return Math.min(200, Math.max(80, Math.round(parsed / 10) * 10))
}

function readInitialTextScale() {
  try {
    const saved = localStorage.getItem(TEXT_SCALE_KEY)
    if (saved !== null) return normalizeTextScale(saved)
    const legacy = JSON.parse(localStorage.getItem(LEGACY_PREFERENCES_KEY) || 'null')
    return normalizeTextScale(legacy?.textScale)
  } catch {
    return 100
  }
}

export function AccessibilityProvider({ children }) {
  const [themeMode, setThemeMode] = useState(readInitialThemeMode)
  const [textScale, setTextScaleState] = useState(readInitialTextScale)

  useLayoutEffect(() => {
    try {
      localStorage.setItem(CONTRAST_KEY, themeMode)
    } catch {}
    if (themeMode === 'high-contrast') {
      document.documentElement.setAttribute('data-theme', 'high-contrast')
      document.documentElement.dataset.accessibilityContrast = 'high'
    } else {
      document.documentElement.removeAttribute('data-theme')
      document.documentElement.dataset.accessibilityContrast = 'normal'
    }
  }, [themeMode])

  useEffect(() => {
    const clamped = normalizeTextScale(textScale)
    try {
      localStorage.setItem(TEXT_SCALE_KEY, String(clamped))
      localStorage.setItem(
        LEGACY_PREFERENCES_KEY,
        JSON.stringify({
          highContrast: themeMode === 'high-contrast',
          textScale: clamped,
        }),
      )
    } catch {}
    document.documentElement.dataset.textScale = String(clamped)
    document.documentElement.style.fontSize = `${clamped}%`
  }, [textScale, themeMode])

  function toggleHighContrast() {
    setThemeMode((current) => (current === 'high-contrast' ? 'standard' : 'high-contrast'))
  }

  function setTextScale(nextValue) {
    setTextScaleState(normalizeTextScale(nextValue))
  }

  function resetAccessibility() {
    setThemeMode('standard')
    setTextScaleState(100)
  }

  return (
    <AccessibilityContext.Provider
      value={{ themeMode, textScale, toggleHighContrast, setTextScale, resetAccessibility }}
    >
      {children}
    </AccessibilityContext.Provider>
  )
}

export function useAccessibility() {
  return useContext(AccessibilityContext)
}
