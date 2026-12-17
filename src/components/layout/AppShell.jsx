import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import LanguageSelector from '../../LanguageSelector'
import {
  applyPaletteToDocument,
  applyThemeToDocument,
  getInitialTheme,
  paletteChangeEvent,
  saveThemePreference,
  themeChangeEvent,
} from '../../lib/themePreference'
import FeedbackModal from '../feedback/FeedbackModal'
import GlobalCommandBar from '../ui/GlobalCommandBar'
import SiteFooter from './SiteFooter'
import { pushAppView, goBackInApp, isConsumerRoot } from '../../utils/platformNavigation'
import './AppShell.css'

export function resolveAppShellVariant(role = '') {
  if (['store_owner', 'store_staff', 'platform_admin'].includes(role)) {
    return 'pharmacy_pos'
  }
  const nativeWindowFlag = typeof window !== 'undefined'
    && typeof window.Capacitor?.isNativePlatform === 'function'
    && window.Capacitor.isNativePlatform()
  if (nativeWindowFlag || Capacitor.isNativePlatform()) return 'consumer_mobile'
  return window.location.pathname === '/' ? 'pharmacy_pos' : 'consumer_web'
}

export function isStagingAvailable() {
  return import.meta.env.VITE_APP_ENV !== 'production'
}

export default function AppShell({
  variant,
  children,
  hideConsumerHeader = false,
  onOpenFeedback,
  onOpenSos,
  showDevSandbox,
  sandboxContent,
}) {
  const resolvedVariant = variant || resolveAppShellVariant()
  const [theme, setTheme] = useState(() =>
    resolvedVariant === 'pharmacy_pos' && !window.localStorage.getItem('vm-theme')
      ? 'dark'
      : getInitialTheme())
  const [palette, setPalette] = useState(() => window.localStorage.getItem('vm-palette') || 'sage')
  const [stagingOpen, setStagingOpen] = useState(false)
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [sosOpen, setSosOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const scanInputRef = useRef(null)
  const stagingEnabled = showDevSandbox ?? isStagingAvailable()

  function openFeedback() {
    if (typeof onOpenFeedback === 'function') {
      onOpenFeedback()
      return
    }
    setFeedbackOpen(true)
  }

  function openSos() {
    if (typeof onOpenSos === 'function') {
      onOpenSos()
      return
    }
    setSosOpen(true)
  }

  useEffect(() => {
    if (resolvedVariant === 'consumer_mobile') {
      localStorage.setItem('medvaidya-offline-sos-card', JSON.stringify({
        title: 'Emergency offline card',
        primary: '112',
        ambulance: '108',
      }))
    }
  }, [resolvedVariant])

  useEffect(() => {
    applyThemeToDocument(theme)
  }, [theme])

  useEffect(() => {
    applyPaletteToDocument(palette)
  }, [palette])

  useEffect(() => {
    function syncTheme(event) {
      if (event.detail !== 'light' && event.detail !== 'dark') return
      setTheme(event.detail)
    }

    function syncPalette(event) {
      if (typeof event.detail !== 'string') return
      setPalette(event.detail)
    }

    window.addEventListener(themeChangeEvent, syncTheme)
    window.addEventListener(paletteChangeEvent, syncPalette)
    return () => {
      window.removeEventListener(themeChangeEvent, syncTheme)
      window.removeEventListener(paletteChangeEvent, syncPalette)
    }
  }, [])

  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    saveThemePreference(nextTheme)
    setTheme(nextTheme)
  }

  function openNativeScan() {
    scanInputRef.current?.click()
  }

  function openStagingTab(tab) {
    pushAppView({ tab, workspace: null, searchParams: { staging: '1' } })
    setStagingOpen(false)
  }

  return (
    <div
      className={`unified-app-shell unified-app-shell-${resolvedVariant} ${hideConsumerHeader ? 'hide-consumer-header' : ''} ${railCollapsed ? 'is-collapsed' : ''}`}
      data-shell-variant={resolvedVariant}
    >
      {resolvedVariant === 'consumer_web' && !hideConsumerHeader && (
        <>
        <header className="unified-consumer-header" aria-label="Consumer navigation">
          {isConsumerRoot()
            ? <a className="unified-brand" href="/shop" aria-label="MedVaidya home">
              <span className="unified-brand-mark">M</span>
              <strong>MedVaidya</strong>
            </a>
            : <span className="unified-brand" aria-label="MedVaidya">
              <span className="unified-brand-mark">M</span>
              <strong>MedVaidya</strong>
            </span>}
          <div className="unified-consumer-actions">
            <LanguageSelector compact />
            <button
              type="button"
              className="unified-icon-button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'dark'}
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <button type="button" className="unified-feedback-button" onClick={openFeedback}>
              Feedback
            </button>
            <button type="button" className="unified-sos-button" onClick={openSos} aria-label="Open emergency SOS and call 112">SOS 112</button>
            <a className="unified-sos-button secondary" href="tel:108" aria-label="Call ambulance number 108">108</a>
          </div>
        </header>
        {window.location.pathname !== '/shop' && (
          <div className="unified-consumer-back-row">
            <button
              type="button"
              className="unified-consumer-back"
              onClick={() => goBackInApp({ fallback: '/shop' })}
              aria-label="Back"
            >
              ← <span>Back</span>
            </button>
          </div>
        )}
        {sosOpen && (
          <aside className="unified-mobile-sos-card" aria-label="Emergency SOS card">
            <strong>Emergency SOS</strong>
            <p>Call emergency services now. Do not wait for app guidance.</p>
            <button type="button" className="unified-sos-close" onClick={() => setSosOpen(false)}>Close</button>
            <div>
              <a href="tel:112">Call 112</a>
              <a href="tel:108">Call 108</a>
            </div>
          </aside>
        )}
        </>
      )}

      {resolvedVariant === 'consumer_mobile' && (
        <>
          {!isConsumerRoot() && !['/shop', '/orders', '/account'].includes(window.location.pathname) && (
            <div className="unified-consumer-back-row">
              <button
                type="button"
                className="unified-consumer-back"
                onClick={() => goBackInApp({ fallback: '/shop' })}
                aria-label="Back"
              >
                ← <span>Back</span>
              </button>
            </div>
          )}
          <button
            type="button"
            className="unified-mobile-sos-lock"
            aria-expanded={sosOpen}
            onClick={() => openSos()}
          >
            SOS · 112 / 108
          </button>
          {sosOpen && (
            <aside className="unified-mobile-sos-card" aria-label="Emergency SOS card">
              <strong>Emergency offline card</strong>
              <p>Call emergency services. This card remains available without a network connection.</p>
              <div>
                <a href="tel:112">Call 112</a>
                <a href="tel:108">Call 108</a>
              </div>
              <button type="button" className="unified-mobile-feedback" onClick={openFeedback}>Send feedback</button>
            </aside>
          )}
          <input
            ref={scanInputRef}
            className="unified-mobile-camera-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => {
              if (event.target.files?.length) {
                // Mark the entry as an app view so the native back button and
                // any in-app back traverse into the app instead of leaving it.
                pushAppView({ tab: 'cabinet', workspace: null })
              }
            }}
            aria-label="Open strip scanner camera"
          />
          <nav className="unified-mobile-tabbar" aria-label="Mobile destinations">
            <a href="/shop" className={window.location.pathname === '/shop' ? 'is-active' : ''}>Search</a>
            <button type="button" onClick={openNativeScan}>Scan Strip</button>
            <a href="/cabinet" className={window.location.pathname === '/cabinet' ? 'is-active' : ''}>Cabinet</a>
            <a href="/health-hub" className={window.location.pathname === '/health-hub' ? 'is-active' : ''}>Care &amp; SOS</a>
          </nav>
        </>
      )}

      {resolvedVariant === 'pharmacy_pos' && (
        <>
          <button
            type="button"
            className="unified-pos-rail-toggle"
            aria-label={railCollapsed ? 'Expand operating rail' : 'Collapse operating rail'}
            aria-pressed={railCollapsed}
            onClick={() => setRailCollapsed((current) => !current)}
          >
            {railCollapsed ? '»' : '«'}
          </button>
          {stagingEnabled && (
            <button
              type="button"
              className="unified-pos-staging-trigger"
              aria-expanded={stagingOpen}
              onClick={() => setStagingOpen(true)}
            >
              Staging &amp; AI Lab
            </button>
          )}
          <button
            type="button"
            className="unified-pos-feedback-trigger"
            onClick={openFeedback}
          >
            Feedback
          </button>
          {stagingOpen && (
            <div className="unified-staging-backdrop" role="presentation" onMouseDown={(event) => {
              if (event.target === event.currentTarget) setStagingOpen(false)
            }}>
              <aside className="unified-staging-drawer" role="dialog" aria-modal="true" aria-label="Staging and AI Lab">
                <div className="unified-staging-heading">
                  <div>
                    <span>NON-PRODUCTION ONLY</span>
                    <h2>Staging &amp; AI Lab</h2>
                  </div>
                  <button type="button" onClick={() => setStagingOpen(false)} aria-label="Close staging drawer">Close</button>
                </div>
                {sandboxContent || (
                  <nav aria-label="Staging tools">
                    <button type="button" onClick={() => openStagingTab('Smart import')}>Readiness Lab</button>
                    <button type="button" onClick={() => openStagingTab('Pharmacy OS')}>AI Module Lab M1–M16</button>
                    <button type="button" onClick={() => openStagingTab('Pharmacy OS')}>Marketplace Safety Tests</button>
                    <button type="button" onClick={() => openStagingTab('Feature status')}>Synthetic Fixtures</button>
                  </nav>
                )}
              </aside>
            </div>
          )}
        </>
      )}

      <div className="unified-app-shell-content">{children}</div>
      <SiteFooter showAppDownloads={resolvedVariant === 'consumer_web'} />
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} appVariant={resolvedVariant} />
      <GlobalCommandBar />
    </div>
  )
}
