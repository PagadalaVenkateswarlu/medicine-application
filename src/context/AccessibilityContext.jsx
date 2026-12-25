import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import { identityPlatformAuth, isIdentityPlatformConfigured } from '../lib/identityPlatform'
import { getDevAuthToken } from '../lib/devAuth'
import { isLocalDemoBuild } from '../lib/localDemoMode'
import { applyThemeToDocument, paletteChangeEvent, themeChangeEvent } from '../lib/themePreference'

const CONTRAST_KEY = 'med_ui_contrast_v1'
const TEXT_SCALE_KEY = 'med_ui_text_scale_v1'
const PALETTE_KEY = 'vm-palette'
const LEGACY_PREFERENCES_KEY = 'medv-accessibility-preferences'
const PALETTE_VALUES = ['sage', 'ocean', 'berry', 'amber', 'indigo', 'teal', 'coral', 'slate']

function normalizePalette(value) {
  return PALETTE_VALUES.includes(value) ? value : 'sage'
}

function readInitialPalette() {
  try {
    return normalizePalette(localStorage.getItem(PALETTE_KEY))
  } catch {
    return 'sage'
  }
}

const AccessibilityContext = createContext({
  themeMode: 'standard',
  textScale: 100,
  palette: 'sage',
  setPalette: () => {},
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
    if (saved !== null && Number.isFinite(Number(saved))) return normalizeTextScale(saved)
    const legacy = JSON.parse(localStorage.getItem(LEGACY_PREFERENCES_KEY) || 'null')
    return normalizeTextScale(legacy?.textScale)
  } catch {
    return 100
  }
}

export function AccessibilityProvider({ children }) {
  const [themeMode, setThemeMode] = useState(readInitialThemeMode)
  const [textScale, setTextScaleState] = useState(readInitialTextScale)
  const [palette, setPaletteState] = useState(readInitialPalette)
  const [profileSyncReady, setProfileSyncReady] = useState(false)

  useEffect(() => {
    if (isLocalDemoBuild()) {
      setProfileSyncReady(true)
      return undefined
    }
    const hasIdentitySession = isIdentityPlatformConfigured && identityPlatformAuth?.currentUser
    const hasDevSession = Boolean(getDevAuthToken())
    if (!hasIdentitySession && !hasDevSession) {
      setProfileSyncReady(true)
      return undefined
    }
    const controller = new AbortController()
    apiRequest('/api/customer/accessibility-preferences', { signal: controller.signal })
      .then((preferences) => {
        if (typeof preferences?.high_contrast === 'boolean') {
          setThemeMode(preferences.high_contrast ? 'high-contrast' : 'standard')
        }
        if (Number.isFinite(Number(preferences?.text_scale))) {
          setTextScaleState(normalizeTextScale(preferences.text_scale))
        }
        if (preferences?.palette) setPaletteState(normalizePalette(preferences.palette))
      })
      .catch(() => {})
      .finally(() => setProfileSyncReady(true))
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!profileSyncReady || isLocalDemoBuild()) return undefined
    const hasIdentitySession = isIdentityPlatformConfigured && identityPlatformAuth?.currentUser
    const hasDevSession = Boolean(getDevAuthToken())
    if (!hasIdentitySession && !hasDevSession) return undefined
    const timer = globalThis.setTimeout(() => {
      apiRequest('/api/customer/accessibility-preferences', {
        method: 'PUT',
        body: {
          high_contrast: themeMode === 'high-contrast',
          text_scale: normalizeTextScale(textScale),
          palette,
        },
      }).catch(() => {})
    }, 500)
    return () => globalThis.clearTimeout(timer)
  }, [profileSyncReady, themeMode, textScale, palette])

  useLayoutEffect(() => {
    try {
      localStorage.setItem(CONTRAST_KEY, themeMode)
    } catch {}
    const root = document.documentElement
    applyThemeToDocument(root.classList.contains('dark-theme') ? 'dark' : 'light')
    if (themeMode === 'high-contrast') {
      root.dataset.accessibilityContrast = 'high'
      root.dataset.contrast = 'high'
    } else {
      root.dataset.accessibilityContrast = 'normal'
      root.dataset.contrast = 'normal'
    }
  }, [themeMode])

  useLayoutEffect(() => {
    function syncTheme(event) {
      if (event.detail !== 'light' && event.detail !== 'dark') return
      applyThemeToDocument(event.detail)
    }

    window.addEventListener(themeChangeEvent, syncTheme)
    return () => window.removeEventListener(themeChangeEvent, syncTheme)
  }, [])

  useEffect(() => {
    function syncPalette(event) {
      if (!PALETTE_VALUES.includes(event.detail)) return
      setPaletteState(event.detail)
    }

    window.addEventListener(paletteChangeEvent, syncPalette)
    return () => window.removeEventListener(paletteChangeEvent, syncPalette)
  }, [])

  useEffect(() => {
    const clamped = normalizeTextScale(textScale)
    try {
      localStorage.setItem(TEXT_SCALE_KEY, String(clamped))
      localStorage.setItem(PALETTE_KEY, palette)
      localStorage.setItem(
        LEGACY_PREFERENCES_KEY,
        JSON.stringify({
          highContrast: themeMode === 'high-contrast',
          textScale: clamped,
          palette,
        }),
      )
    } catch {}
    document.documentElement.dataset.textScale = String(clamped)
    document.documentElement.dataset.palette = palette
    document.documentElement.style.setProperty('--user-font-scale', String(clamped / 100))
  }, [textScale, themeMode, palette])

  useEffect(() => {
    const root = document.documentElement
    for (const option of PALETTE_VALUES) root.classList.remove(`palette-${option}`)
    root.classList.add(`palette-${palette}`)
  }, [palette])

  function toggleHighContrast() {
    setThemeMode((current) => (current === 'high-contrast' ? 'standard' : 'high-contrast'))
  }

  function setTextScale(nextValue) {
    setTextScaleState(normalizeTextScale(nextValue))
  }

  function setPalette(nextValue) {
    const nextPalette = normalizePalette(nextValue)
    setPaletteState(nextPalette)
    window.dispatchEvent(new CustomEvent(paletteChangeEvent, { detail: nextPalette }))
  }

  function resetAccessibility() {
    setThemeMode('standard')
    setTextScaleState(100)
    setPaletteState('sage')
  }

  return (
    <AccessibilityContext.Provider
      value={{ themeMode, textScale, palette, setPalette, toggleHighContrast, setTextScale, resetAccessibility }}
    >
      {children}
    </AccessibilityContext.Provider>
  )
}

export function useAccessibility() {
  return useContext(AccessibilityContext)
}
