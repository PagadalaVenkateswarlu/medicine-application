import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { onAuthStateChanged } from '@firebase/auth'
import { BarChart3, ClipboardList, HeartPulse, Package, Pill, ShieldCheck, ShoppingCart, Store, User } from 'lucide-react'
import AccessibilityControls from '../../AccessibilityControls'
import LanguageSelector from '../../LanguageSelector'
import { getDevAuthUser } from '../../lib/devAuth'
import { identityPlatformAuth } from '../../lib/identityPlatform'
import { useLocalization } from '../../lib/localization'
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
import { goBackInApp, isConsumerRoot } from '../../utils/platformNavigation'
import './AppShell.css'

const customerDestinations = [
  { label: 'Shop', href: '/shop', Icon: Store },
  { label: 'Orders', href: '/orders', Icon: Package },
  { label: 'Health Hub', href: '/health-hub', Icon: HeartPulse },
  { label: 'Profile', href: '/account', Icon: User },
]

const ownerStaffDestinations = [
  { label: 'Counter POS', page: 'Sales', Icon: ShoppingCart },
  { label: 'Live Orders', page: 'Online orders', Icon: ClipboardList },
  { label: 'Batch Inventory', page: 'Inventory', Icon: Pill },
  { label: 'Compliance', page: 'Compliance', Icon: ShieldCheck },
  { label: 'Analytics', page: 'Analytics', Icon: BarChart3 },
]

export function OwnerStaffNavigation({ role, activePage, canAccessPage, onNavigate, orderCount = 0 }) {
  const { t } = useLocalization()
  const destinations = role === 'platform_admin'
    ? [{ label: 'Recall registry', page: 'Recall registry', Icon: ShieldCheck }]
    : ownerStaffDestinations
  const visibleDestinations = destinations.filter(({ page }) =>
    role === 'owner' || role === 'platform_admin' || (role === 'staff' && canAccessPage?.(page)))

  return <nav
    className="app-shell-primary-nav"
    aria-label={t('Primary navigation')}
    style={{
      position: 'sticky',
      top: 56,
      zIndex: 19,
      display: 'flex',
      height: 48,
      minHeight: 48,
      alignItems: 'stretch',
      gap: 6,
      margin: 0,
      padding: '0 16px',
      overflowX: 'auto',
      borderBottom: '1px solid var(--color-border, #e2e8f0)',
      background: 'var(--color-surface, #fff)',
      whiteSpace: 'nowrap',
    }}
  >
    {visibleDestinations.map(({ label, page, Icon }) => {
      const active = activePage === page
        || (label === 'Analytics' && activePage === 'Reports')
        || (page === 'Sales' && activePage === 'Overview')
      return <button
        key={page}
        type="button"
        className={active ? 'is-active' : ''}
        aria-current={active ? 'page' : undefined}
        onClick={() => onNavigate(page)}
        style={{
          display: 'inline-flex',
          flex: '0 0 auto',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: 47,
          padding: '0 14px',
          border: 0,
          borderBottom: active ? '2px solid var(--color-primary, #0f766e)' : '2px solid transparent',
          borderRadius: 0,
          color: active ? 'var(--color-primary, #0f766e)' : 'var(--color-muted, #475569)',
          background: 'transparent',
          fontSize: 13,
          fontWeight: active ? 750 : 650,
          whiteSpace: 'nowrap',
        }}
      >
        <Icon aria-hidden="true" />
        <span style={{ display: 'inline' }}>{t(label)}</span>
        {page === 'Online orders' && orderCount > 0 && <span className="nav-count nav-count-green">{orderCount}</span>}
      </button>
    })}
  </nav>
}

export function resolveAppShellVariant(role = '') {
  if (['store_owner', 'store_staff', 'platform_admin'].includes(role)) {
    return 'pharmacy_pos'
  }
  const pathname = window.location.pathname
  if (pathname === '/' || pathname === '/store' || pathname.startsWith('/store/') || pathname === '/admin' || pathname.startsWith('/admin/')) {
    return 'pharmacy_pos'
  }
  const nativeWindowFlag = typeof window !== 'undefined'
    && typeof window.Capacitor?.isNativePlatform === 'function'
    && window.Capacitor.isNativePlatform()
  if (nativeWindowFlag || Capacitor.isNativePlatform()) return 'consumer_mobile'
  return 'consumer_web'
}

export default function AppShell({
  variant,
  role,
  user: suppliedUser,
  children,
  hideConsumerHeader = false,
  onOpenFeedback,
  onOpenSos,
}) {
  const { t } = useLocalization()
  const resolvedVariant = variant || resolveAppShellVariant()
  const [detectedUser, setDetectedUser] = useState(() => getDevAuthUser() || identityPlatformAuth?.currentUser || null)
  const user = suppliedUser === undefined ? detectedUser : suppliedUser
  const isConsumerShell = resolvedVariant === 'consumer_web' || resolvedVariant === 'consumer_mobile'
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    resolvedVariant === 'consumer_mobile'
    || (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches))
  const [theme, setTheme] = useState(() =>
    resolvedVariant === 'pharmacy_pos' && !window.localStorage.getItem('vm-theme')
      ? 'dark'
      : getInitialTheme())
  const [palette, setPalette] = useState(() => window.localStorage.getItem('vm-palette') || 'sage')
  const [sosOpen, setSosOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const authenticated = Boolean(user)
  const showCustomerNavigation = isConsumerShell && authenticated && (role === undefined || role === 'customer')

  useEffect(() => {
    if (!identityPlatformAuth) return undefined
    return onAuthStateChanged(identityPlatformAuth, (nextUser) => {
      setDetectedUser(nextUser || getDevAuthUser())
    })
  }, [])

  useEffect(() => {
    if (resolvedVariant === 'consumer_mobile') return undefined
    const mediaQuery = window.matchMedia('(max-width: 767px)')
    const updateViewport = () => setIsCompactViewport(mediaQuery.matches)
    mediaQuery.addEventListener('change', updateViewport)
    return () => mediaQuery.removeEventListener('change', updateViewport)
  }, [resolvedVariant])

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

  return (
    <div
      className={`unified-app-shell unified-app-shell-${resolvedVariant} ${hideConsumerHeader ? 'hide-consumer-header' : ''}`}
      data-shell-variant={resolvedVariant}
      style={isConsumerShell ? {
        paddingTop: 0,
        paddingLeft: 0,
        paddingBottom: showCustomerNavigation && isCompactViewport ? 'calc(76px + env(safe-area-inset-bottom))' : 0,
      } : undefined}
    >
      {isConsumerShell && (
        <>
          <header
            className="unified-consumer-header"
            aria-label={t(authenticated ? 'Consumer navigation' : 'Store access')}
            style={{
              position: 'sticky',
              inset: '0 0 auto',
              zIndex: 50,
              height: 56,
              minHeight: 56,
              gridTemplateColumns: 'minmax(0, 1fr) auto',
              gap: 8,
              padding: `6px ${isCompactViewport ? 8 : 12}px`,
              background: 'var(--color-surface, #fff)',
            }}
          >
            {!authenticated ? <>
              <a className="unified-brand" href="/shop" aria-label="MedVaidya home" style={{ minWidth: 0 }}>
                <span className="unified-brand-mark" style={{ display: 'grid', flex: '0 0 34px' }}>M</span>
                {!isCompactViewport && <strong>MedVaidya</strong>}
              </a>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <a href="/shop" style={{ color: 'var(--color-primary, #0f766e)', fontSize: 12, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>{t('Nearby Shops')}</a>
                <div className="unified-sos-pill" role="group" aria-label={t('Emergency calls')} style={{ minWidth: 0, gap: 0 }}>
                  <a href="tel:112" aria-label={t('Call emergency services at 112')}>112</a>
                  <a href="tel:108" aria-label={t('Call ambulance at 108')}>108</a>
                </div>
                <a href="/account" className="unified-sign-in-button" style={{ minHeight: 36, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 10px', borderRadius: 9, color: '#fff', background: 'var(--color-primary, #0f766e)', fontSize: 12, fontWeight: 750, textDecoration: 'none', whiteSpace: 'nowrap' }}>{t('Sign In')}</a>
              </div>
            </> : <>
              {!isCompactViewport && <a className="unified-brand" href="/shop" aria-label="MedVaidya home">
                <span className="unified-brand-mark">M</span>
                <strong>MedVaidya</strong>
              </a>}
              <div className="unified-consumer-actions">
                <LanguageSelector compact />
                <AccessibilityControls compact shellControls />
                {!isCompactViewport && <button
                  type="button"
                  className="unified-icon-button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}
                  aria-pressed={theme === 'dark'}
                >{theme === 'dark' ? t('Light') : t('Dark')}</button>}
                {!isCompactViewport && <button type="button" className="unified-feedback-button" onClick={openFeedback}>
                  {t('Feedback')}
                </button>}
                <div className="unified-sos-pill" role="group" aria-label={t('Emergency calls')}>
                  <button type="button" className="unified-sos-button" onClick={openSos}>{t('SOS')}</button>
                  <a href="tel:112" aria-label={t('Call emergency services at 112')}>112</a>
                  <a href="tel:108" aria-label={t('Call ambulance at 108')}>108</a>
                </div>
              </div>
            </>}
          </header>
          {showCustomerNavigation && !isCompactViewport && <nav
            aria-label={t('Customer destinations')}
            style={{
              position: 'sticky',
              top: 56,
              zIndex: 49,
              display: 'flex',
              height: 48,
              alignItems: 'stretch',
              gap: 6,
              padding: '0 12px',
              overflowX: 'auto',
              borderBottom: '1px solid var(--color-border, #e2e8f0)',
              background: 'var(--color-surface, #fff)',
              whiteSpace: 'nowrap',
            }}
          >
            {customerDestinations.map(({ label, href, Icon }) => {
              const active = window.location.pathname === href
                || (href === '/health-hub' && ['/health-hub', '/cabinet', '/awareness'].includes(window.location.pathname))
              return <a key={href} href={href} aria-current={active ? 'page' : undefined} style={{
                display: 'inline-flex',
                flex: '0 0 auto',
                alignItems: 'center',
                gap: 8,
                padding: '0 14px',
                borderBottom: active ? '2px solid var(--color-primary, #0f766e)' : '2px solid transparent',
                color: active ? 'var(--color-primary, #0f766e)' : 'var(--color-muted, #475569)',
                fontSize: 13,
                fontWeight: active ? 750 : 650,
                textDecoration: 'none',
              }}>
                <Icon aria-hidden="true" size={16} />
                {t(label)}
              </a>
            })}
          </nav>}
          {showCustomerNavigation && isCompactViewport && <nav
            className="unified-mobile-tabbar"
            aria-label={t('Customer destinations')}
            style={{
              position: 'fixed',
              zIndex: 60,
              inset: 'auto 0 0',
              display: 'grid',
              height: 'calc(64px + env(safe-area-inset-bottom))',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              alignItems: 'start',
              padding: '6px 6px env(safe-area-inset-bottom)',
              overflow: 'hidden',
              borderTop: '1px solid var(--color-border, #e2e8f0)',
              background: 'var(--color-surface, #fff)',
            }}
          >
            {customerDestinations.map(({ label, href, Icon }) => {
              const active = window.location.pathname === href
                || (href === '/health-hub' && ['/health-hub', '/cabinet', '/awareness'].includes(window.location.pathname))
              return <a key={href} href={href} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined} style={{
                minWidth: 0,
                minHeight: 48,
                display: 'grid',
                alignContent: 'center',
                justifyItems: 'center',
                gap: 2,
                borderRadius: 10,
                color: active ? 'var(--color-primary, #0f766e)' : 'var(--color-muted, #475569)',
                background: active ? 'var(--color-primary-soft, #f0fdfa)' : 'transparent',
                fontSize: 11,
                fontWeight: 700,
                textDecoration: 'none',
                whiteSpace: 'nowrap',
              }}>
                <Icon aria-hidden="true" size={16} />
                <span>{t(label)}</span>
              </a>
            })}
          </nav>}
          {authenticated && !isConsumerRoot() && !['/shop', '/orders', '/account'].includes(window.location.pathname) && <div className="unified-consumer-back-row">
            <button
              type="button"
              className="unified-consumer-back"
              onClick={() => goBackInApp({ fallback: '/shop' })}
              aria-label={t('Back')}
            >
              ← <span>{t('Back')}</span>
            </button>
          </div>}
          {sosOpen && (
            <aside className="unified-mobile-sos-card" aria-label="Emergency SOS card">
              <strong>{t('Emergency SOS')}</strong>
              <p>{t('Call emergency services now. Do not wait for app guidance.')}</p>
              <button type="button" className="unified-sos-close" onClick={() => setSosOpen(false)}>{t('Close')}</button>
              <div>
                <a href="tel:112">{t('Call 112')}</a>
                <a href="tel:108">{t('Call 108')}</a>
              </div>
              {isCompactViewport && <button type="button" className="unified-mobile-feedback" onClick={openFeedback}>{t('Send feedback')}</button>}
            </aside>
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
