import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import LanguageSelector from '../../LanguageSelector'
import { getInitialTheme, saveThemePreference, themeChangeEvent } from '../../lib/themePreference'
import FeedbackModal from '../feedback/FeedbackModal'
import GlobalCommandBar from '../ui/GlobalCommandBar'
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
  const [theme, setTheme] = useState(getInitialTheme)
  const [stagingOpen, setStagingOpen] = useState(false)
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [sosOpen, setSosOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const scanInputRef = useRef(null)
  const resolvedVariant = variant || resolveAppShellVariant()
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
    if (resolvedVariant !== 'pharmacy_pos') return
    const explicitTheme = window.localStorage.getItem('vm-theme')
    if (!explicitTheme) {
      setTheme('dark')
      document.documentElement.classList.add('dark-theme')
    }
  }, [resolvedVariant])

  useEffect(() => {
    function syncTheme(event) {
      if (event.detail !== 'light' && event.detail !== 'dark') return
      setTheme(event.detail)
      document.documentElement.classList.toggle('dark-theme', event.detail === 'dark')
    }

    window.addEventListener(themeChangeEvent, syncTheme)
    return () => window.removeEventListener(themeChangeEvent, syncTheme)
  }, [])

  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    saveThemePreference(nextTheme)
    setTheme(nextTheme)
    document.documentElement.classList.toggle('dark-theme', nextTheme === 'dark')
  }

  function openNativeScan() {
    scanInputRef.current?.click()
  }

  function openStagingTab(tab) {
    const url = new URL(window.location.href)
    url.searchParams.set('tab', tab)
    url.searchParams.set('staging', '1')
    window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`)
    window.dispatchEvent(new PopStateEvent('popstate'))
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
          {window.location.pathname !== '/shop' && (
            <button
              type="button"
              className="unified-consumer-back"
              onClick={() => {
                if (window.history.length > 1) window.history.back()
                else window.location.assign('/shop')
              }}
              aria-label="Back"
            >
              ← <span>Back</span>
            </button>
          )}
          <a className="unified-brand" href="/shop" aria-label="MedVaidya home">
            <span className="unified-brand-mark">M</span>
            <strong>MedVaidya</strong>
          </a>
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
                window.history.pushState({}, '', '/cabinet')
                window.dispatchEvent(new PopStateEvent('popstate'))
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
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} appVariant={resolvedVariant} />
      <GlobalCommandBar />
    </div>
  )
}
