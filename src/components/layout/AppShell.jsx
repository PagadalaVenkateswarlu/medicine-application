import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { onAuthStateChanged } from '@firebase/auth'
import { BarChart3, BookOpen, CalendarDays, ClipboardList, Globe, HeartPulse, Inbox, MessageSquareHeart, Package, Phone, Pill, ReceiptText, ShieldCheck, ShoppingCart, Sparkles, Store, User, Users, Wallet, Boxes } from 'lucide-react'
import AccessibilityControls from '../../AccessibilityControls'
import LanguageSelector from '../../LanguageSelector'
import MedVBrand from '../../MedVBrand'
import BottomNav from '../BottomNav'
import { devAuthChangeEvent, getDevAuthUser, isDevAuthUser } from '../../lib/devAuth'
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
import UiAppShell from '../ui/AppShell'
import SiteFooter from './SiteFooter'
import { goBackInApp, isConsumerRoot } from '../../utils/platformNavigation'
import './AppShell.css'

export { UiAppShell }

// Public (signed-out) destinations are listed in a decision order: browse
// medicines -> learn about conditions. Emergency help is always reachable.
const publicDestinations = [
  { label: 'Medicines', href: '/shop', Icon: Pill },
  { label: 'Health Conditions', href: '/awareness', Icon: BookOpen },
]

// Signed-in customer destinations, ordered by the journey: discover -> order ->
// manage -> track -> account.
const customerDestinations = [
  { label: 'Shop & Compare', href: '/shop', Icon: Store },
  { label: 'Pharmacies', href: '/shop?page=pharmacies', Icon: Store },
  { label: 'My Orders', href: '/orders', Icon: Package },
  { label: 'Medicine Cabinet', href: '/cabinet', Icon: Pill },
  { label: 'Health Hub', href: '/health-hub', Icon: HeartPulse },
  { label: 'Account & Privacy', href: '/account', Icon: User },
]

const ownerStaffDestinations = [
  { label: 'Counter POS', page: 'Overview', Icon: ShoppingCart },
  { label: 'Online Orders', page: 'Online orders', Icon: ClipboardList },
  { label: 'Batch Inventory', page: 'Inventory', Icon: Pill },
  { label: 'Compliance & GST', page: 'Compliance', Icon: ShieldCheck },
  { label: 'Store Insights', page: 'Analytics', Icon: BarChart3 },
]

// Secondary destinations shown in the workspace drawer grouped by purpose so
// owners can find every tool with a real icon and a plain-language description.
export const ownerWorkspaceMenu = [
  {
    id: 'today',
    label: 'Today',
    Icon: Inbox,
    items: [
      { page: 'Overview', label: 'Counter POS', description: 'Dashboard, live requests, and urgent alerts', Icon: ShoppingCart },
      { page: 'Online orders', label: 'Online orders', description: 'Review and answer storefront requests', Icon: ClipboardList },
      { page: 'Notifications', label: 'Notifications', description: 'Stock alerts and activity', Icon: Inbox },
      { page: 'Calendar', label: 'Calendar', description: 'Sales, purchases, and requests by date', Icon: CalendarDays },
    ],
  },
  {
    id: 'sales',
    label: 'Counter & Sales',
    Icon: ReceiptText,
    items: [
      { page: 'Sales', label: 'Sales', description: 'Record over-the-counter sales', Icon: Wallet },
      { page: 'Bills', label: 'Bills', description: 'Print and reprint customer receipts', Icon: ReceiptText },
      { page: 'Purchases', label: 'Purchases', description: 'Record supplier purchases', Icon: Boxes },
      { page: 'Customer chat', label: 'Customer chat', description: 'Reply to customer questions', Icon: MessageSquareHeart },
      { page: 'Customer history', label: 'Customer history', description: 'Look up consented past sales', Icon: Users },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory & Stock',
    Icon: Package,
    items: [
      { page: 'Inventory', label: 'Inventory', description: 'Medicines, batches, and prices', Icon: Pill },
      { page: 'Out of stock', label: 'Out of stock', description: 'Zero-stock items to restock', Icon: Package },
      { page: 'New medicines', label: 'New medicines', description: 'Saved items to add later', Icon: Pill },
      { page: 'Smart import', label: 'Smart import', description: 'Scan supplier invoices and import batches', Icon: Sparkles },
      { page: 'Connections', label: 'Suppliers', description: 'Supplier suggestions and searches', Icon: Globe },
    ],
  },
  {
    id: 'insights',
    label: 'Reports & AI',
    Icon: BarChart3,
    items: [
      { page: 'Analytics', label: 'Analytics', description: 'Store performance and forecasts', Icon: BarChart3 },
      { page: 'Reports', label: 'Reports', description: 'Sales, purchases, and stock summaries', Icon: ReceiptText },
      { page: 'AI insights', label: 'AI insights', description: 'Explainable operational observations', Icon: Sparkles },
      { page: 'Feature status', label: 'Feature status', description: 'What is enabled and what needs setup', Icon: ShieldCheck },
    ],
  },
  {
    id: 'store',
    label: 'Store Settings',
    Icon: Store,
    items: [
      { page: 'Profile', label: 'Shop profile', description: 'Public address, contact, and map pin', Icon: Store },
      { page: 'Team access', label: 'Team access', description: 'Invite staff and control sections', Icon: Users },
      { page: 'Privacy & data', label: 'Privacy & data', description: 'Retention, export, and audit controls', Icon: ShieldCheck },
      { page: 'Share feedback', label: 'Share feedback', description: 'Tell us how to improve the workspace', Icon: MessageSquareHeart },
    ],
  },
]

export function OwnerStaffNavigation({ role, activePage, canAccessPage, onNavigate, orderCount = 0 }) {
  const { t } = useLocalization()
  const destinations = role === 'platform_admin'
    ? [{ label: 'Recall registry', page: 'Recall registry', Icon: ShieldCheck }]
    : ownerStaffDestinations

  return <nav
    className="app-shell-primary-nav"
    aria-label={t('Primary navigation')}
    style={{
      position: 'sticky',
      top: 56,
      zIndex: 19,
      display: 'flex',
      height: 44,
      minHeight: 44,
      alignItems: 'stretch',
      gap: 8,
      margin: 0,
      padding: '0 16px',
      overflowX: 'auto',
      borderBottom: '1px solid var(--color-border, #e2e8f0)',
      background: 'var(--color-surface, #fff)',
      whiteSpace: 'nowrap',
    }}
  >
    {destinations.map(({ label, page, Icon }) => {
      const active = activePage === page
        || (label === 'Store Insights' && activePage === 'Reports')
        || (page === 'Overview' && activePage === 'Sales')
      const disabled = role === 'staff' && !canAccessPage?.(page)
      return <button
        key={page}
        type="button"
        className={active ? 'is-active' : ''}
        aria-current={active ? 'page' : undefined}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        onClick={() => onNavigate(page)}
        style={{
          display: 'inline-flex',
          flex: '0 0 auto',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: 44,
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
  if (pathname === '/' || pathname === '/store' || pathname.startsWith('/store/') || pathname === '/command-center' || pathname === '/admin' || pathname.startsWith('/admin/')) {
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
  const authenticated = Boolean(user && (user.emailVerified === true || user.phoneNumber || isDevAuthUser(user)))
  // Signed-out visitors see only the public header; the signed-in destination
  // tabs are revealed after authentication so the header stays uncluttered.
  const showCustomerNavigation = isConsumerShell && authenticated && (role === undefined || role === 'customer')

  useEffect(() => {
    const syncDevUser = () => setDetectedUser(getDevAuthUser() || identityPlatformAuth?.currentUser || null)
    window.addEventListener(devAuthChangeEvent, syncDevUser)
    const unsubscribe = identityPlatformAuth
      ? onAuthStateChanged(identityPlatformAuth, (nextUser) => {
        setDetectedUser(nextUser || getDevAuthUser())
      })
      : undefined
    return () => {
      window.removeEventListener(devAuthChangeEvent, syncDevUser)
      unsubscribe?.()
    }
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
    <UiAppShell
      className={`unified-app-shell unified-app-shell-${resolvedVariant} ${hideConsumerHeader ? 'hide-consumer-header' : ''}`}
      data-shell-variant={resolvedVariant}
      style={isConsumerShell ? {
        paddingTop: 0,
        paddingLeft: 0,
        paddingBottom: showCustomerNavigation && isCompactViewport ? 'calc(76px + env(safe-area-inset-bottom))' : 0,
      } : undefined}
    >
      {!authenticated && !hideConsumerHeader && (
        <header
          className="unified-consumer-header unified-public-header"
          aria-label={t('Public navigation')}
          style={{
            position: 'sticky',
            inset: '0 0 auto',
            zIndex: 50,
            height: 56,
            minHeight: 56,
            gridTemplateColumns: 'auto minmax(0, 1fr)',
            gap: 8,
            padding: `6px ${isCompactViewport ? 8 : 12}px`,
            background: 'var(--color-surface, #fff)',
          }}
        >
          <a className="unified-brand" href="/shop" aria-label="MedVaidya home" style={{ minWidth: 0 }}>
            <MedVBrand compact={isCompactViewport} />
          </a>
          <nav className="unified-public-nav" aria-label={t('Public destinations')}>
            {publicDestinations.map(({ label, href, Icon }) => (
              <a href={href} className="unified-public-link" key={href} aria-label={t(label)}>
                <Icon size={16} aria-hidden="true" />
                <span>{t(label)}</span>
              </a>
            ))}
            <div className="unified-sos-pill" role="group" aria-label={t('Emergency calls')}>
              <span className="unified-sos-label" aria-hidden="true">
                <Phone size={14} />
                <span>{t('SOS')}</span>
              </span>
              <a href="tel:112" aria-label={t('Call emergency services at 112')}>112</a>
              <span className="unified-sos-divider" aria-hidden="true">·</span>
              <a href="tel:108" aria-label={t('Call ambulance at 108')}>108</a>
            </div>
            <a href="/account#customer-account" className="unified-sign-in-button" aria-label={t('Sign In')}>
              <User size={16} aria-hidden="true" />
              <span>{t('Sign In')}</span>
            </a>
          </nav>
        </header>
      )}
      {isConsumerShell && authenticated && !hideConsumerHeader && (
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
              gridTemplateColumns: 'auto minmax(0, 1fr)',
              gap: 8,
              padding: `6px ${isCompactViewport ? 8 : 12}px`,
              background: 'var(--color-surface, #fff)',
            }}
          >
            <>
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
            </>
          </header>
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
      {showCustomerNavigation && !isCompactViewport && <nav
        aria-label={t('Customer destinations')}
        style={{
          position: 'sticky',
          top: 56,
          zIndex: 49,
          display: 'flex',
          height: 44,
          alignItems: 'stretch',
          gap: 8,
          padding: '0 12px',
          overflowX: 'auto',
          borderBottom: '1px solid var(--color-border, #e2e8f0)',
          background: 'var(--color-surface, #fff)',
          whiteSpace: 'nowrap',
        }}
      >
        {customerDestinations.map(({ label, href, Icon }) => {
          const pathname = window.location.pathname
          const searchParams = new URLSearchParams(window.location.search)
          const active = href === '/shop'
            ? pathname === '/shop' && searchParams.get('page') !== 'pharmacies'
            : href === '/shop?page=pharmacies'
              ? pathname === '/shop' && (searchParams.get('page') === 'pharmacies' || searchParams.has('pharmacy'))
              : pathname === href || (href === '/health-hub' && pathname === '/awareness')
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
      {showCustomerNavigation && isCompactViewport && <BottomNav />}

      <div className="unified-app-shell-content">{children}</div>
      <SiteFooter showAppDownloads={resolvedVariant === 'consumer_web'} />
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} appVariant={resolvedVariant} />
      {authenticated && <GlobalCommandBar />}
    </UiAppShell>
  )
}
