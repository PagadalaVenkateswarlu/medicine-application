import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { getIdentityPlatformErrorMessage, identityPlatformAuth, isIdentityPlatformConfigured } from './lib/identityPlatform'
import { getRequiredMfaStatus } from './lib/identityPlatformMfaPolicy'
import { apiRequest } from './lib/api'
import { getAuthContinueUrl } from './lib/authContinueUrl'
import { clearDevAuthSession, devAuthEnabled, getDevAuthUser, isDevAuthUser, startDevAuthSession } from './lib/devAuth'
import { isLocalDemoBuild, isLocalDemoMode } from './lib/localDemoMode'
import { followSystemTheme, getInitialTheme, savePalettePreference, saveThemePreference } from './lib/themePreference'
import AccessibilityControls from './AccessibilityControls'
import IdentityPlatformMfa from './IdentityPlatformMfa'
import { paletteOptions } from './lib/themePalettes'
import MedicineLabelInformation from './MedicineLabelInformation'
import MedicineProductImage from './MedicineProductImage'
import PageGuideDialog from './PageGuide'
import { StoreFeatureAvailability } from './FeatureAvailability'
import PlatformAdmin from './PlatformAdmin'
import FeedbackModal from './components/feedback/FeedbackModal'
import { OwnerStaffNavigation } from './components/layout/AppShell'
import OutbreakSignals from './components/OutbreakSignals'
import OwnerAnalyticsWorkspace from './components/OwnerAnalyticsWorkspace'
import StoreDemandForecast from './components/StoreDemandForecast'
import StoreOperationsWorkbench from './components/StoreOperationsWorkbench'
import FdeOnboardingCopilot from './components/FdeOnboardingCopilot'
import { formatLocalizedDate, formatLocalizedDateTime, translateTemplate, useLocalization } from './lib/localization'
import LanguageSelector from './LanguageSelector'
import MedVBrand from './MedVBrand'
import ReadAloudButton from './ReadAloudButton'
import { StorefrontAdmin, StorefrontChatInbox, StorefrontProfile } from './Storefront'
import VoiceInputButton from './VoiceInputButton'
import { getCommandCenterTab, getUrlTab, pushAppView, replaceAppView, isAppHistoryEntry } from './utils/platformNavigation'
import { storeFeedbackWorkspaceGroup, storeWorkspaceGroups } from './lib/providerFeatureNavigation'
import ModernSubTabs from './components/ui/ModernSubTabs'
import { EmptyStatePanel, KpiStatCard } from './components/ui/DashboardPrimitives'
import PharmacyCommandCenter from './pages/PharmacyCommandCenter'
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getIdTokenResult,
  getMultiFactorResolver,
  multiFactor,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as identityPlatformSignOut,
  updateProfile,
  verifyPasswordResetCode,
} from '@firebase/auth'
import './App.css'

const supplierSites = [
  { match: /cipla/i, name: 'Cipla', domain: 'cipla.com', url: 'https://www.cipla.com/' },
  { match: /sun pharma|sun pharmaceutical/i, name: 'Sun Pharma', domain: 'sunpharma.com', url: 'https://sunpharma.com/' },
  { match: /abbott/i, name: 'Abbott', domain: 'abbott.com', url: 'https://www.abbott.com/' },
  { match: /\busv\b/i, name: 'USV', domain: 'usv.in', url: 'https://www.usv.in/' },
  { match: /dr\.?\s*reddy/i, name: 'Dr. Reddy’s Laboratories', domain: 'drreddys.com', url: 'https://www.drreddys.com/' },
]

function getSupplierSite(company) {
  return supplierSites.find((supplier) => supplier.match.test(company || ''))
}

function supplierSearchUrl(supplier, medicine) {
  const search = `site:${supplier.domain} ${medicine} ${supplier.name} product`
  return `https://www.google.com/search?q=${encodeURIComponent(search)}`
}

const navGroups = [...storeWorkspaceGroups, storeFeedbackWorkspaceGroup]
const feedbackWorkspacePage = 'Share feedback'

function workspaceForPage(page) {
  return navGroups.find(({ items }) => items.some(([label]) => label === page))?.id || 'orders'
}

function workspaceSelectionFromUrl(activePage) {
  const requestedId = new URL(window.location.href).searchParams.get('workspace')
  return navGroups.some(({ id }) => id === requestedId)
    ? { activePage, id: requestedId }
    : null
}

const staffNavigation = new Set(['Overview', 'Inventory', 'Out of stock', 'Sales'])
const staffSectionPermission = {
  Overview: 'inventory',
  Inventory: 'inventory',
  'Out of stock': 'inventory',
  Sales: 'sales',
}
const staffPermissionChoices = [
  { key: 'inventory', label: 'Inventory access', description: 'Overview, Inventory, and Out of stock' },
  { key: 'sales', label: 'Sales entry', description: 'Current non-prescription sales' },
]
const defaultStaffPermissions = staffPermissionChoices.map(({ key }) => key)
const refreshIntervalMs = 60 * 1000

function FilterSelect({ label, value, options, onChange, className = '', suggestion = null }) {
  const { t } = useLocalization()
  const id = useId()
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const optionRefs = useRef([])
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
  const [activeIndex, setActiveIndex] = useState(selectedIndex)
  const [open, setOpen] = useState(false)
  const [popoverStyle, setPopoverStyle] = useState(null)
  const selectedOption = options[selectedIndex]

  const updatePopoverPlacement = useCallback(() => {
    const bounds = rootRef.current?.getBoundingClientRect()
    if (!bounds) return
    const width = Math.min(320, window.innerWidth - 28)
    const left = Math.max(14, Math.min(bounds.right - width, window.innerWidth - width - 14))
    const availableHeight = window.innerHeight - bounds.bottom - 16
    setPopoverStyle({
      left: `${left - bounds.left}px`,
      right: 'auto',
      width: `${width}px`,
      maxHeight: `${Math.max(80, Math.min(380, availableHeight))}px`,
    })
  }, [])

  useEffect(() => {
    if (!open) return undefined
    window.addEventListener('resize', updatePopoverPlacement)
    return () => window.removeEventListener('resize', updatePopoverPlacement)
  }, [open, updatePopoverPlacement])

  useEffect(() => {
    if (!open) return undefined
    function dismissOutside(event) {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false)
        setPopoverStyle(null)
      }
    }
    function dismissOnEscape(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        setPopoverStyle(null)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [open])

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.focus()
  }, [activeIndex, open])

  function toggleMenu() {
    if (!open) {
      setActiveIndex(selectedIndex)
      updatePopoverPlacement()
    } else {
      setPopoverStyle(null)
    }
    setOpen((current) => !current)
  }

  function moveActiveOption(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current) => (current + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setActiveIndex(event.key === 'Home' ? 0 : options.length - 1)
    }
  }

  function selectOption(option) {
    onChange(option.value)
    setOpen(false)
    setPopoverStyle(null)
    triggerRef.current?.focus()
  }

  return <div className={`filter-select ${className}`} ref={rootRef}>
    <button
      ref={triggerRef}
      type="button"
      className="filter-select-trigger"
      aria-label={t(label)}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={`${id}-options`}
      onClick={toggleMenu}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          setActiveIndex(selectedIndex)
          updatePopoverPlacement()
          setOpen(true)
        }
      }}
    >
      <span>{selectedOption?.label || value}</span>
      <span className="filter-select-chevron" aria-hidden="true">⌄</span>
    </button>
    {open && <div className="filter-select-popover" style={popoverStyle}>
      {suggestion && <div className="filter-select-smart">
        <span>{t('Smart suggestion · based on this page')}</span>
        <button type="button" onClick={() => selectOption(suggestion)}>
          <strong>{suggestion.label}</strong>
          {suggestion.description && <small>{t(suggestion.description)}</small>}
        </button>
        <small>{t('Uses visible records only; no data is sent to an AI service.')}</small>
      </div>}
      <div className="filter-select-options" id={`${id}-options`} role="listbox" aria-label={translateTemplate(t, '{label} options', { label: t(label) })}>
        {options.map((option, index) => <button
          key={option.value}
          ref={(element) => { optionRefs.current[index] = element }}
          type="button"
          className="filter-select-option"
          role="option"
          aria-selected={option.value === value}
          tabIndex={activeIndex === index ? 0 : -1}
          onClick={() => selectOption(option)}
          onKeyDown={moveActiveOption}
        >
          <strong>{t(option.label)}</strong>
          {option.description && <small>{t(option.description)}</small>}
        </button>)}
      </div>
    </div>}
  </div>
}

function staffCanAccessPage(page, permissions) {
  if (page === feedbackWorkspacePage) return true
  return staffNavigation.has(page) && permissions.includes(staffSectionPermission[page])
}

function firstStaffPage(permissions) {
  return staffCanAccessPage('Overview', permissions) ? 'Overview' : 'Sales'
}
const customerPrivacyNoticeVersion = '2026-12-05-v2'

function getAuthErrorMessage(error, t) {
  return getIdentityPlatformErrorMessage(error, t)
}

const tourSteps = [
  { page: 'Overview', icon: 'grid', description: 'A quick summary of stock, sales, low-stock medicines, and recent activity.' },
  { page: 'Inventory', icon: 'box', description: 'Keep medicine names, brands, manufacturers, categories, prices, and quantities together.' },
  { page: 'Out of stock', icon: 'alert', description: 'See medicines with zero units separately so restocking needs are easy to spot.' },
  { page: 'Sales', icon: 'trend', description: 'Save the medicine, quantity, price, and optional customer details for each sale.' },
  { page: 'Bills', icon: 'receipt', description: 'Review saved sales and purchases, and print customer-ready sales receipts.' },
  { page: 'Purchases', icon: 'cart', description: 'Store supplier, medicine, quantity, unit cost, and purchase totals.' },
  { page: 'Online orders', icon: 'globe', description: 'Manage storefront requests; prescription review and completion are test simulations only and cannot authorize dispensing.' },
  { page: 'Profile', icon: 'store', description: 'Manage the public store details, customer contact information, and nearby-search location.' },
  { page: 'Calendar', icon: 'calendar', description: 'Browse recorded sales, purchases, and orders received from connected providers.' },
  { page: 'Notifications', icon: 'inbox', description: 'Review saved stock alerts and sale, purchase, and order activity in one place.' },
  { page: 'Customer history', icon: 'users', description: 'Search consented customer records and view previous sale items as an owner-only reference.' },
  { page: 'New medicines', icon: 'bookmark', description: 'Save medicines you may want to add, check, or discuss with suppliers later.' },
  { page: 'Reports', icon: 'chart', description: 'Compare sales, purchases, and stock summaries across reporting periods.' },
  { page: 'AI insights', icon: 'spark', description: 'Review explainable operational observations based on medicine sales and stock levels. These are not medical advice.' },
  { page: 'Feature status', icon: 'spark', description: 'Check which pharmacy modules are enabled, what is only a scaffold, and which provider or safety reviews remain.' },
  { page: 'Connections', icon: 'link', description: 'See supplier suggestions based on medicine companies and open public supplier searches. Availability is not verified.' },
]

const money = (value) => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

function Icon({ name, size = 18 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    box: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 8 9 5 9-5M3 8v9l9 5 9-5V8M12 13v9" /></>,
    alert: <><path d="M10.3 4.3 2.5 18a2 2 0 0 0 1.8 3h15.4a2 2 0 0 0 1.8-3L13.7 4.3a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4m0 4h.01" /></>,
    trend: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
    cart: <><circle cx="9" cy="21" r="1" /><circle cx="19" cy="21" r="1" /><path d="M2 3h2l2.7 12.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6L22 8H5" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    store: <><path d="M3 10h18v10H3z" /><path d="M2 10 4 4h16l2 6M8 20v-6h8v6M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" /></>,
    inbox: <><path d="M4 4h16v16H4z" /><path d="M4 13h4l2 3h4l2-3h4" /><path d="M9 9h6" /></>,
    chat: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></>,
    compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
    bookmark: <><path d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18l-6-4-6 4V4Z" /></>,
    chart: <><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-5 5" /></>,
    receipt: <><path d="M4 3h16v18l-3-2-3 2-2-2-3 2-2-2-3 2V3Z" /><path d="M8 8h8M8 12h8M8 16h4" /></>,
    print: <><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v7H6zM18 12h.01" /></>,
    spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 14 1 2.5 2.5 1-2.5 1L19 21l-1-2.5-2.5-1 2.5-1L19 14Z" /></>,
    link: <><path d="M10 13a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 2.9l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 21.1l1.7-1.7" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
    moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    arrow: <><path d="M5 12h14m-7-7 7 7-7 7" /></>,
    arrowLeft: <><path d="M19 12H5m7 7-7-7 7-7" /></>,
    pill: <><path d="m10.5 20.5 10-10a5.7 5.7 0 0 0-8-8l-10 10a5.7 5.7 0 0 0 8 8Z" /><path d="m8.5 8.5 7 7" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5m5 5H9" /></>,
    filter: <><path d="M4 7h16M7 12h10m-7 5h4" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>,
    palette: <><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4 1.9 1.9 0 0 1 1.4-3.2H18a3 3 0 0 0 3-3c0-4.6-4-8.4-9-8.4Z" /><path d="M7.5 10h.01M10 7.5h.01M14 7.5h.01" /></>,
    refresh: <><path d="M20 11a8 8 0 0 0-14.9-3L3 11" /><path d="M3 4v7h7M4 13a8 8 0 0 0 14.9 3L21 13" /><path d="M21 20v-7h-7" /></>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.pill}</svg>
}

function Brand({ compact = false }) {
  return <MedVBrand className="brand" compact={compact} />
}

function TeamAccess() {
  const { language, t } = useLocalization()
  const [invitations, setInvitations] = useState([])
  const [email, setEmail] = useState('')
  const [defaultPermissions, setDefaultPermissions] = useState(defaultStaffPermissions)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const invitationsRefreshInFlight = useRef(false)
  const invitationsLastRefreshAt = useRef(0)
  const invitationsActive = useRef(false)

  async function refreshInvitations() {
    const result = await apiRequest('/api/team/invitations')
    setInvitations(result)
  }

  useEffect(() => {
    invitationsActive.current = true

    async function loadInvitations(force = false) {
      if (!invitationsActive.current || invitationsRefreshInFlight.current || (!force && Date.now() - invitationsLastRefreshAt.current < 10_000)) return
      invitationsRefreshInFlight.current = true
      invitationsLastRefreshAt.current = Date.now()
      try {
        const result = await apiRequest('/api/team/invitations')
        if (invitationsActive.current) {
          setInvitations(result)
          setError('')
        }
      } catch (requestError) {
        if (invitationsActive.current) setError(requestError.message)
      } finally {
        invitationsRefreshInFlight.current = false
      }
    }

    const refreshWhenActive = () => {
      if (document.visibilityState === 'visible') void loadInvitations()
    }
    const timer = window.setInterval(refreshWhenActive, refreshIntervalMs)
    window.addEventListener('focus', refreshWhenActive)
    document.addEventListener('visibilitychange', refreshWhenActive)
    void loadInvitations(true)
    return () => {
      invitationsActive.current = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshWhenActive)
      document.removeEventListener('visibilitychange', refreshWhenActive)
    }
  }, [])

  async function invite(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiRequest('/api/team/invitations', {
        method: 'POST',
        body: { email, permissions: defaultPermissions },
      })
      setEmail('')
      setMessage(isLocalDemoMode()
        ? t('Mock invitation recorded locally. No email was sent; use the mock sales-staff role to test permissions.')
        : t('Invitation sent. It expires in 24 hours.'))
      await refreshInvitations()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  function toggleInvitationPermission(invitationId, permission) {
    setInvitations((current) => current.map((invitation) => {
      if (invitation.id !== invitationId) return invitation
      const permissions = invitation.permissions || []
      return {
        ...invitation,
        permissions: permissions.includes(permission)
          ? permissions.filter((value) => value !== permission)
          : [...permissions, permission],
      }
    }))
  }

  async function savePermissions(event, invitation) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await apiRequest(`/api/team/invitations/${invitation.id}/permissions`, {
        method: 'PUT',
        body: { permissions: invitation.permissions || [] },
      })
      setInvitations((current) => current.map((item) => item.id === invitation.id
        ? { ...item, permissions: result.permissions }
        : item))
      setMessage(translateTemplate(t, 'Access saved for {email}.', { email: invitation.email }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function revoke(invitation) {
    if (!window.confirm(translateTemplate(t, 'Remove staff access for {email}?', { email: invitation.email }))) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (invitation.accepted_by) {
        await apiRequest(`/api/team/staff/${encodeURIComponent(invitation.accepted_by)}`, { method: 'DELETE' })
      } else {
        await apiRequest(`/api/team/invitations/${invitation.id}`, { method: 'DELETE' })
      }
      setMessage(t('Staff access or invitation revoked.'))
      await refreshInvitations()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageHeading eyebrow="STORE OWNER CONTROLS" title="Team access." description="Invite staff and review access to this store." />
    <section className="panel privacy-settings-panel">
      <div className="panel-heading"><div><span className="panel-kicker">{t('OWNER-CONTROLLED ACCESS')}</span><h2>{t('Choose staff sections')}</h2></div></div>
      <p>{t('Grant only the sections each person needs. Inventory access includes Overview, Inventory, and Out of stock. Sales entry allows current non-prescription sales and returns only eligible in-stock items. Bills, purchases, customer history, reports, privacy tools, and team management remain owner-only regardless of these selections.')}</p>
      {error && <p className="auth-alert auth-alert-error" role="alert">{error}</p>}
      {message && <p className="auth-alert" role="status">{message}</p>}
      <form className="team-invite-form" onSubmit={invite}>
        <label>{t('Staff email')}<input type="email" required maxLength="254" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="staff@example.com" /></label>
        <fieldset className="team-permission-fieldset">
          <legend>{t('Default access for this invitation')}</legend>
          <div className="team-permission-options">{staffPermissionChoices.map((choice) => <label className="team-permission-option" key={choice.key}>
            <input type="checkbox" checked={defaultPermissions.includes(choice.key)} onChange={() => setDefaultPermissions((current) => current.includes(choice.key) ? current.filter((value) => value !== choice.key) : [...current, choice.key])} />
            <span><strong>{t(choice.label)}</strong><small>{t(choice.description)}</small></span>
          </label>)}</div>
        </fieldset>
        <button className="primary-button" type="submit" disabled={busy || !email.trim()}><Icon name="plus" size={15} /> {busy ? t('Please wait…') : t('Send staff invitation')}</button>
      </form>
      <p className="detail-note">{t('Invitations expire after 24 hours and require verification of the invited email. Access changes are checked by the API, not just hidden in the menu.')}</p>
    </section>
    <section className="panel privacy-history-panel">
      <div className="panel-heading"><div><span className="panel-kicker">{t('CURRENT AND RECENT ACCESS')}</span><h2>{t('Staff invitations')}</h2></div><span className="channel-tag">{invitations.length}</span></div>
      {invitations.length ? <div className="privacy-audit-list">{invitations.map((invitation) => <div className="team-access-item" key={invitation.id}>
        <div className="privacy-audit-row team-access-row"><strong>{invitation.email}</strong><span>{invitation.status === 'accepted' ? t('Staff access active') : translateTemplate(t, 'Invitation {status}', { status: invitation.status })}</span><time>{invitation.status === 'pending' ? translateTemplate(t, 'Expires {date}', { date: formatLocalizedDateTime(invitation.expires_at, language) }) : formatLocalizedDate(invitation.created_at, language)}</time>{['pending', 'accepted'].includes(invitation.status) && <button className="text-button" type="button" disabled={busy} onClick={() => void revoke(invitation)}>{invitation.status === 'accepted' ? t('Remove access') : t('Revoke invitation')}</button>}</div>
        {['pending', 'accepted'].includes(invitation.status) && <form className="team-staff-permission-form" onSubmit={(event) => void savePermissions(event, invitation)}>
          <fieldset className="team-permission-fieldset">
            <legend>{t('Allowed sections')}</legend>
            <div className="team-permission-options">{staffPermissionChoices.map((choice) => <label className="team-permission-option" key={choice.key}>
              <input type="checkbox" checked={(invitation.permissions || []).includes(choice.key)} onChange={() => toggleInvitationPermission(invitation.id, choice.key)} />
              <span><strong>{t(choice.label)}</strong><small>{t(choice.description)}</small></span>
            </label>)}</div>
          </fieldset>
          <button className="secondary-button" type="submit" disabled={busy}>{t('Save access')}</button>
        </form>}
      </div>)}</div> : <div className="calendar-empty"><strong>{t('No staff invitations')}</strong><p>{t('Invite a team member when you are ready.')}</p></div>}
    </section>
  </>
}

function App() {
  const { language, t } = useLocalization()
  const tRef = useRef(t)
  tRef.current = t
  const notificationsRef = useRef([])
  const notificationWriteQueue = useRef(Promise.resolve())
  const allowUnverifiedSession = useRef(false)
  const verificationPendingRef = useRef(false)
  const authActionInProgress = useRef(false)
  const [signedIn, setSignedIn] = useState(false)
  const [syntheticEnvironmentState, setSyntheticEnvironmentState] = useState('unknown')
  const [authRole, setAuthRole] = useState('owner')
  const [staffPermissions, setStaffPermissions] = useState([])
  const [authUser, setAuthUser] = useState(null)
  const [authReady, setAuthReady] = useState(() => !identityPlatformAuth)
  const [isCompactShell, setIsCompactShell] = useState(() =>
    window.matchMedia('(max-width: 767px)').matches)
  const [authMode, setAuthMode] = useState('sign-in')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [accountAlreadyExists, setAccountAlreadyExists] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [mfaEnrollmentUser, setMfaEnrollmentUser] = useState(null)
  const [mfaResolver, setMfaResolver] = useState(null)
  const [authEmail, setAuthEmail] = useState('')
  const [staffInviteToken, setStaffInviteToken] = useState(() => {
    const urlToken = new URL(window.location.href).searchParams.get('staffInvite')
    if (urlToken) sessionStorage.setItem('vm-staff-invite', urlToken)
    return urlToken || sessionStorage.getItem('vm-staff-invite') || ''
  })
  const [verificationPending, setVerificationPending] = useState(false)
  const [passwordResetCode, setPasswordResetCode] = useState('')
  const [workspaceLoading, setWorkspaceLoading] = useState(false)
  const [workspaceError, setWorkspaceError] = useState('')
  const [storeName, setStoreName] = useState('')
  const [theme, setTheme] = useState(getInitialTheme)
  useEffect(() => followSystemTheme(setTheme), [])
  const [palette, setPalette] = useState(() => localStorage.getItem('vm-palette') || 'sage')
  const [idleLockMinutes, setIdleLockMinutes] = useState(() => {
    const saved = Number(localStorage.getItem('vm-idle-lock-minutes'))
    return [1, 2, 5, 10].includes(saved) ? saved : 5
  })
  const [active, setActive] = useState(() => getUrlTab('Overview'))
  // In-app back stack. The URL is the source of truth for the current page;
  // this ref only tracks which history entries we pushed so Back can tell
  // "go to the previous page in this app" apart from "leave the app".
  const appHistoryRef = useRef(null)
  if (appHistoryRef.current === null) {
    const initialTab = getUrlTab('Overview')
    appHistoryRef.current = { stack: [{ tab: initialTab, workspace: workspaceForPage(initialTab) }], index: 0 }
  }
  const [workspaceSelection, setWorkspaceSelection] = useState(() => workspaceSelectionFromUrl(getUrlTab('Overview')))
  const activeWorkspaceId = workspaceSelection?.activePage === active
    ? workspaceSelection.id
    : workspaceForPage(active)
  const activeWorkspace = navGroups.find(({ id }) => id === activeWorkspaceId) || navGroups[0]
  useEffect(() => {
    // Keep the current history entry in sync without creating extra entries:
    // page navigation pushes an app-view entry in navigateToSection itself.
    const current = window.history.state
    const workspace = workspaceForPage(active)
    const commandCenter = signedIn && ['owner', 'staff'].includes(authRole)
    const currentUrl = new URL(window.location.href)
    const inSync = isAppHistoryEntry(current)
      && current.tab === active
      && current.workspace === workspace
      && (!commandCenter || (
        currentUrl.pathname === '/command-center'
        && currentUrl.searchParams.get('tab') === getCommandCenterTab(active)
      ))
    if (inSync) return
    appHistoryRef.current = { stack: [{ tab: active, workspace }], index: 0 }
    replaceAppView({
      tab: active,
      workspace,
      ...(commandCenter ? {
        route: '/command-center',
        searchParams: { tab: getCommandCenterTab(active), workspace: null },
      } : {}),
    })
  }, [active, signedIn, authRole])
  useEffect(() => {
    const syncFromUrl = () => {
      const nextActivePage = getUrlTab('Overview')
      const nextWorkspace = workspaceForPage(nextActivePage)
      setActive(nextActivePage)
      setWorkspaceSelection(workspaceSelectionFromUrl(nextActivePage))
      const stack = appHistoryRef.current
      const restored = { tab: nextActivePage, workspace: nextWorkspace }
      if (stack.index > 0 && stack.stack[stack.index - 1]?.tab === restored.tab && stack.stack[stack.index - 1]?.workspace === restored.workspace) {
        stack.index -= 1
      } else {
        const match = stack.stack.findIndex((entry) => entry.tab === restored.tab && entry.workspace === restored.workspace)
        if (match === -1) {
          stack.stack.length = 0
          stack.stack.push(restored)
          stack.index = 0
        } else {
          stack.stack.length = match + 1
          stack.index = match
        }
      }
    }
    window.addEventListener('popstate', syncFromUrl)
    return () => window.removeEventListener('popstate', syncFromUrl)
  }, [])
  const [medicines, setMedicines] = useState([])
  const [query, setQuery] = useState('')
  const [inventorySearchQuery, setInventorySearchQuery] = useState('')
  const [category, setCategory] = useState('All categories')
  const [sort, setSort] = useState('sales')
  const [modal, setModal] = useState(false)
  const [labelInfoMedicine, setLabelInfoMedicine] = useState(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const profileRef = useRef(null)
  const paletteRef = useRef(null)
  const notificationRef = useRef(null)
  const [tourOpen, setTourOpen] = useState(false)
  const [tourStep, setTourStep] = useState(0)
  const [detailView, setDetailView] = useState(null)
  const [transactionModal, setTransactionModal] = useState(null)
  const [selectedSupplier, setSelectedSupplier] = useState('')
  const [calendarOffset, setCalendarOffset] = useState(0)
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: '', brand: '', strength: '', dosage_form: '', route: '', storageType: '', company: '', category: 'Pain relief', stock: '', price: '', batchNumber: '', batchExpiryDate: '', publicListed: false, prescriptionRequired: false })
  const [savedNotes, setSavedNotes] = useState([])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)')
    const syncViewport = () => setIsCompactShell(mediaQuery.matches)
    mediaQuery.addEventListener('change', syncViewport)
    return () => mediaQuery.removeEventListener('change', syncViewport)
  }, [])

  useEffect(() => {
    if (!signedIn) return undefined
    let active = true
    void apiRequest('/api/features')
      .then((settings) => {
        if (typeof settings.synthetic_test_mode !== 'boolean') {
          throw new Error('Synthetic environment status is missing.')
        }
        if (active) setSyntheticEnvironmentState(settings.synthetic_test_mode ? 'synthetic' : 'production')
      })
      .catch(() => {
        if (active) setSyntheticEnvironmentState('unavailable')
      })
    return () => { active = false }
  }, [signedIn])
  const [purchases, setPurchases] = useState([])
  const [sales, setSales] = useState([])
  const [printRecord, setPrintRecord] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState(null)
  const [receiptVpa, setReceiptVpa] = useState('')
  const [receiptSettings, setReceiptSettings] = useState({})
  const [receiptSettingsError, setReceiptSettingsError] = useState('')
  const [receiptSettingsLoading, setReceiptSettingsLoading] = useState(false)
  const [onlineOrders, setOnlineOrders] = useState([])
  const [notifications, setNotifications] = useState([])
  const [privacySettings, setPrivacySettings] = useState({ customer_retention_months: 24, transaction_retention_months: '', privacy_contact_email: '' })
  const [auditEvents, setAuditEvents] = useState([])
  const [privacyRequests, setPrivacyRequests] = useState([])
  const [pageGuideOpen, setPageGuideOpen] = useState(false)

  useEffect(() => {
    if (!profileOpen && !paletteOpen && !notificationOpen) return undefined

    function dismissOutside(event) {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false)
      if (!paletteRef.current?.contains(event.target)) setPaletteOpen(false)
      if (!notificationRef.current?.contains(event.target)) setNotificationOpen(false)
    }

    function dismissOnEscape(event) {
      if (event.key === 'Escape') {
        setProfileOpen(false)
        setPaletteOpen(false)
        setNotificationOpen(false)
      }
    }

    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [profileOpen, paletteOpen, notificationOpen])

  useEffect(() => {
    if (!staffInviteToken) return
    const url = new URL(window.location.href)
    url.searchParams.delete('staffInvite')
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`)
    setAuthMode('sign-in')
    setAuthMessage(tRef.current('You have a staff invitation. Sign in or create an account using the invited email address to accept it.'))
  }, [])

  useEffect(() => {
    let active = true
    let authActionPending = Boolean(new URL(window.location.href).searchParams.get('oobCode'))
    const resolveUser = async (user) => {
      if (!active) return
      const devUser = getDevAuthUser()
      if (devUser) {
        if (devUser.devRole === 'customer') {
          window.location.replace('/shop')
          return
        }
        const isPlatformAdmin = devUser.devRole === 'platform_admin'
        setAuthUser(devUser)
        setAuthRole(isPlatformAdmin ? 'platform_admin' : devUser.devRole === 'staff' ? 'staff' : 'owner')
        setStaffPermissions([])
        setActive(isPlatformAdmin ? 'Recall registry' : 'Overview')
        setStoreName(isPlatformAdmin ? 'Platform administration' : '')
        setSignedIn(true)
        setWorkspaceLoading(!isPlatformAdmin)
        if (isPlatformAdmin) {
          setMedicines([])
          setSales([])
          setPurchases([])
          setSavedNotes([])
          setNotifications([])
          notificationsRef.current = []
          setOnlineOrders([])
          setAuditEvents([])
          setPrivacyRequests([])
          setPrivacySettings({ customer_retention_months: 24, transaction_retention_months: '', privacy_contact_email: '' })
        }
        setWorkspaceError('')
        setAuthError('')
        setAuthReady(true)
        return
      }
      if (!user) {
        setAuthUser(null)
        setMfaEnrollmentUser(null)
        setMfaResolver(null)
        setAuthRole('owner')
        setStaffPermissions([])
        setActive('Overview')
        setSignedIn(false)
        setStoreName('')
        setMedicines([])
        setSales([])
        setPurchases([])
        setSavedNotes([])
        setNotifications([])
        notificationsRef.current = []
        setOnlineOrders([])
        setAuditEvents([])
        setPrivacyRequests([])
        setPrivacySettings({ customer_retention_months: 24, transaction_retention_months: '', privacy_contact_email: '' })
        setPrivacySettings({ customer_retention_months: 24, transaction_retention_months: '', privacy_contact_email: '' })
        if (!authActionPending) setAuthReady(true)
        return
      }

      const tokenResult = await getIdTokenResult(user)
      const signInProvider = tokenResult.claims.firebase?.sign_in_provider
      if (
        signInProvider === 'phone'
        && user.phoneNumber
        && (tokenResult.claims.store_role == null || tokenResult.claims.store_role === 'customer')
      ) {
        window.location.replace('/shop')
        return
      }
      if (signInProvider !== 'password') {
        setAuthUser(null)
        setSignedIn(false)
        setAuthError(tRef.current('Store and administrator access requires email and password sign-in.'))
        if (!authActionPending) setAuthReady(true)
        void identityPlatformSignOut(identityPlatformAuth).catch(() => {})
        return
      }
      if (!user.emailVerified) {
        setAuthUser(null)
        setSignedIn(false)
        setAuthMessage(tRef.current('Verify your email address using the link we sent before signing in.'))
        if (!allowUnverifiedSession.current && !verificationPendingRef.current) void identityPlatformSignOut(identityPlatformAuth).catch(() => {})
        if (!authActionPending) setAuthReady(true)
        return
      }

      verificationPendingRef.current = false
      setVerificationPending(false)
      if (tokenResult.claims.store_role === 'customer') {
        window.location.replace('/shop')
        return
      }

      const isPlatformAdmin = tokenResult.claims.platform_admin === true
      const role = isPlatformAdmin
        ? 'platform_admin'
        : tokenResult.claims.store_role === 'staff'
          ? 'staff'
          : 'owner'
      const mfaStatus = import.meta.env.DEV
        ? 'verified'
        : getRequiredMfaStatus(role, tokenResult.claims, multiFactor(user).enrolledFactors)
      if (mfaStatus !== 'verified') {
        setAuthUser(user)
        setAuthRole(role)
        setSignedIn(false)
        setWorkspaceLoading(false)
        setMfaResolver(null)
        if (mfaStatus === 'enroll') {
          setMfaEnrollmentUser(user)
          setAuthError('')
          setAuthMessage('')
        } else {
          setMfaEnrollmentUser(null)
          setAuthMessage('')
          setAuthError(tRef.current('Your account has an authenticator configured, but this sign-in did not verify TOTP. Confirm that Identity Platform requires the configured second factor, then sign in again.'))
          void identityPlatformSignOut(identityPlatformAuth).catch((error) => {
            setAuthError(getAuthErrorMessage(error, tRef.current))
          })
        }
        if (!authActionPending) setAuthReady(true)
        return
      }

      setMfaEnrollmentUser(null)
      setMfaResolver(null)
      setAuthUser(user)
      if (isPlatformAdmin) {
        setAuthRole('platform_admin')
        setStaffPermissions([])
        setActive('Recall registry')
        setStoreName('Platform administration')
        setSignedIn(true)
        setWorkspaceLoading(false)
        setMedicines([])
        setSales([])
        setPurchases([])
        setSavedNotes([])
        setNotifications([])
        notificationsRef.current = []
        setOnlineOrders([])
        setAuditEvents([])
        setPrivacyRequests([])
        setWorkspaceError('')
        setAuthError('')
        if (!authActionPending) setAuthReady(true)
        return
      }
      setAuthRole(role)
      setStaffPermissions([])
      setActive('Overview')

      setSignedIn(true)
      setWorkspaceLoading(true)
      setWorkspaceError('')
      setAuthError('')
      if (!authActionPending) setAuthReady(true)
    }

    const unsubscribe = identityPlatformAuth
      ? onAuthStateChanged(identityPlatformAuth, (user) => {
        void resolveUser(user).catch((error) => {
          if (!active) return
          setAuthError(translateTemplate(tRef.current, 'Could not verify your sign-in session: {message}', { message: error.message }))
          setSignedIn(false)
          if (!authActionPending) setAuthReady(true)
        })
      })
      : () => {}

    async function handleAuthAction() {
      const url = new URL(window.location.href)
      const mode = url.searchParams.get('mode')
      const code = url.searchParams.get('oobCode')
      if (!mode || !code) return
      if (mode === 'signIn') {
        setAuthMessage(tRef.current('Store sign-in uses your email address and password.'))
        window.history.replaceState({}, document.title, url.pathname)
        return
      }
      try {
        if (mode === 'verifyEmail') {
          await applyActionCode(identityPlatformAuth, code)
          await identityPlatformSignOut(identityPlatformAuth)
          setAuthMode('sign-in')
          setAuthMessage(tRef.current('Email verified. You can now sign in with your email and password.'))
        } else if (mode === 'resetPassword') {
          await verifyPasswordResetCode(identityPlatformAuth, code)
          await identityPlatformSignOut(identityPlatformAuth)
          setPasswordResetCode(code)
          setAuthMode('update-password')
          setAuthMessage(tRef.current('Choose a new password for your account.'))
        }
      } catch {
        setAuthError(tRef.current('This email action link is invalid or has expired. Request a new link and try again.'))
        setAuthMode('sign-in')
      } finally {
        window.history.replaceState({}, document.title, url.pathname)
      }
    }
    if (identityPlatformAuth) {
      void handleAuthAction().finally(() => {
        authActionPending = false
        if (active) setAuthReady(true)
      })
    } else {
      void resolveUser(null).finally(() => {
        if (active) setAuthReady(true)
      })
    }

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!signedIn || !authUser || authRole === 'platform_admin') return undefined
    let active = true
    let refreshing = false
    let lastRefreshAt = 0

    async function loadWorkspace(force = false) {
      if (!active || refreshing || (!force && Date.now() - lastRefreshAt < 10_000)) return
      refreshing = true
      lastRefreshAt = Date.now()
      try {
        const workspace = await apiRequest('/api/workspace')
        const privacy = authRole === 'owner' ? await apiRequest('/api/privacy') : null
        if (!active) return
        setWorkspaceError('')
        const collections = workspace.data || {}
        setStoreName(workspace.store?.store_name || '')
        setStaffPermissions(authRole === 'staff' ? workspace.staff_permissions || [] : [])
        setMedicines(collections.medicines || [])
        setSales(collections.sales || [])
        setPurchases(collections.purchases || [])
        setSavedNotes(collections.notes || [])
        setNotifications(collections.notifications || [])
        notificationsRef.current = collections.notifications || []
        setOnlineOrders(collections.online_orders || [])
        if (privacy) {
          setPrivacySettings({
            customer_retention_months: privacy.settings.customer_retention_months,
            transaction_retention_months: privacy.settings.transaction_retention_months ?? '',
            privacy_contact_email: privacy.settings.privacy_contact_email || '',
          })
          setAuditEvents(privacy.audit || [])
          setPrivacyRequests(privacy.requests || [])
        } else {
          setPrivacySettings({ customer_retention_months: 24, transaction_retention_months: '', privacy_contact_email: '' })
          setAuditEvents([])
          setPrivacyRequests([])
        }
      } catch (error) {
        if (!active) return
        setStaffPermissions([])
        setWorkspaceError(translateTemplate(tRef.current, 'Could not load your store data. {message}', { message: error instanceof Error ? error.message : tRef.current('Unexpected error') }))
      } finally {
        refreshing = false
        if (active) setWorkspaceLoading(false)
      }
    }

    const refreshWhenActive = () => {
      if (document.visibilityState === 'visible') void loadWorkspace()
    }
    const timer = window.setInterval(refreshWhenActive, refreshIntervalMs)
    window.addEventListener('focus', refreshWhenActive)
    document.addEventListener('visibilitychange', refreshWhenActive)
    void loadWorkspace(true)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshWhenActive)
      document.removeEventListener('visibilitychange', refreshWhenActive)
    }
  }, [signedIn, authUser, authRole])

  useEffect(() => {
    if (!signedIn) return undefined
    let timer
    const resetIdleTimer = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void signOut(t('Session locked after inactivity. Sign in to continue.'))
      }, idleLockMinutes * 60 * 1000)
    }
    const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'scroll']
    activityEvents.forEach((eventName) => window.addEventListener(eventName, resetIdleTimer, { passive: true }))
    resetIdleTimer()
    return () => {
      window.clearTimeout(timer)
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, resetIdleTimer))
    }
  }, [signedIn, idleLockMinutes])

  useEffect(() => {
    if (authRole !== 'staff' || staffPermissions.length === 0) return
    if (!staffCanAccessPage(active, staffPermissions)) setActive(firstStaffPage(staffPermissions))
  }, [authRole, active, staffPermissions])

  useEffect(() => {
    if (!detailView) return undefined
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setDetailView(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [detailView])

  useEffect(() => {
    if (!printRecord) return undefined
    const handleAfterPrint = () => setPrintRecord(null)
    const printTimeout = window.setTimeout(() => window.print(), 150)
    window.addEventListener('afterprint', handleAfterPrint)
    return () => {
      window.clearTimeout(printTimeout)
      window.removeEventListener('afterprint', handleAfterPrint)
    }
  }, [printRecord])

  useEffect(() => {
    if (!receiptPreview || authRole !== 'owner' || isLocalDemoBuild() || isLocalDemoMode() || isDevAuthUser(authUser)) {
      return undefined
    }
    let active = true
    apiRequest('/api/store/compliance/receipt-settings')
      .then((settings) => {
        if (!active) return
        setReceiptSettings(settings)
        setReceiptVpa(settings.upi_vpa || '')
      })
      .catch((error) => {
        if (active) setReceiptSettingsError(error instanceof Error ? error.message : 'Store receipt settings could not be loaded.')
      })
      .finally(() => {
        if (active) setReceiptSettingsLoading(false)
      })
    return () => { active = false }
  }, [receiptPreview, authRole, authUser])

  const stockCount = medicines.reduce((sum, item) => sum + item.stock, 0)
  const outOfStock = medicines.filter((item) => item.stock === 0)
  const lowStock = medicines.filter((item) => item.stock > 0 && item.stock <= 20)
  const unreadNotifications = notifications.filter((item) => !item.read).length
  const availableTourSteps = authRole === 'owner'
    ? tourSteps
    : tourSteps.filter((step) => staffCanAccessPage(step.page, staffPermissions)).map((step) => (
      step.page === 'Sales'
        ? { ...step, description: 'Record a current sale from in-stock, non-prescription medicines. Past bills and customer details are restricted to the store owner.' }
        : step
    ))
  const filteredMedicines = useMemo(() => medicines
    .filter((item) => active !== 'Out of stock' || item.stock === 0)
    .filter((item) => category === 'All categories' || item.category === category)
    .filter((item) => `${item.name} ${item.generic} ${item.brand} ${item.company}`.toLowerCase().includes(inventorySearchQuery.toLowerCase()))
    .sort((a, b) => sort === 'sales' && authRole === 'owner' ? b.sales - a.sales : sort === 'stock' ? a.stock - b.stock : a.name.localeCompare(b.name)), [medicines, active, category, inventorySearchQuery, sort, authRole])

  async function saveCollection(collection, payload) {
    if (!authUser) {
      setNotice(t('Your session expired. Sign in again before saving changes.'))
      return false
    }
    try {
      await apiRequest(`/api/workspace/${collection}`, { method: 'PUT', body: { payload } })
      return true
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not save your changes: {message}', { message: error instanceof Error ? error.message : t('Network error') }))
      return false
    }
  }

  async function addNotification(notification) {
    const write = notificationWriteQueue.current.then(async () => {
      const next = [{ id: Date.now(), time: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }), read: false, ...notification }, ...notificationsRef.current].slice(0, 60)
      const saved = await saveCollection('notifications', next)
      if (saved) {
        notificationsRef.current = next
        setNotifications(next)
      }
      return saved
    })
    const result = write.catch((error) => {
      setNotice(translateTemplate(t, 'Could not save your notification: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return false
    })
    notificationWriteQueue.current = result.then(() => undefined)
    return result
  }

  async function markAllNotificationsRead() {
    const write = notificationWriteQueue.current.then(async () => {
      const next = notificationsRef.current.map((item) => ({ ...item, read: true }))
      if (await saveCollection('notifications', next)) {
        notificationsRef.current = next
        setNotifications(next)
      }
    })
    notificationWriteQueue.current = write.catch((error) => {
      setNotice(translateTemplate(t, 'Could not update notifications: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
    })
    await notificationWriteQueue.current
  }

  async function openNotification(notification) {
    const write = notificationWriteQueue.current.then(async () => {
      const next = notificationsRef.current.map((item) => item.id === notification.id ? { ...item, read: true } : item)
      if (await saveCollection('notifications', next)) {
        notificationsRef.current = next
        setNotifications(next)
      }
    })
    notificationWriteQueue.current = write.catch((error) => {
      setNotice(translateTemplate(t, 'Could not update this notification: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
    })
    await notificationWriteQueue.current
    setNotificationOpen(false)
    setDetailView({ type: 'notification', data: notification })
  }

  function startTour() {
    const currentStep = availableTourSteps.findIndex((step) => step.page === active)
    setTourStep(currentStep === -1 ? 0 : currentStep)
    setTourOpen(true)
  }

  function selectTourStep(step) {
    const next = Math.min(availableTourSteps.length - 1, Math.max(0, step))
    setTourStep(next)
    navigateToSection(availableTourSteps[next].page)
  }

  function moveTour(direction) {
    selectTourStep(tourStep + direction)
  }

  function navigateToSection(page) {
    if (authRole === 'platform_admin' && page !== 'Recall registry') return
    if (authRole !== 'platform_admin' && page === 'Recall registry') return
    if (authRole === 'staff' && !staffCanAccessPage(page, staffPermissions)) return
    const workspace = workspaceForPage(page)
    const commandCenter = ['owner', 'staff'].includes(authRole)
    const routeOptions = commandCenter
      ? { route: '/command-center', searchParams: { tab: getCommandCenterTab(page), workspace: null } }
      : {}
    const stack = appHistoryRef.current
    const current = window.history.state
    if (isAppHistoryEntry(current) && current.tab === page && current.workspace === workspace) {
      // Same view: update the entry instead of stacking a duplicate.
      replaceAppView({
        tab: page,
        workspace,
        ...routeOptions,
      })
    } else {
      if (stack.index < stack.stack.length - 1) stack.stack.length = stack.index + 1
      stack.stack.push({ tab: page, workspace })
      stack.index = stack.stack.length - 1
      pushAppView({
        tab: page,
        workspace,
        ...routeOptions,
      })
    }
    setActive(page)
    setQuery('')
    setInventorySearchQuery('')
    if (tourOpen) {
      const step = availableTourSteps.findIndex((item) => item.page === page)
      if (step !== -1) setTourStep(step)
    }

  }

  function goBackInWorkspace() {
    const stack = appHistoryRef.current
    if (stack.index > 0) {
      window.history.back()
      return
    }
    // First app entry (e.g. opened straight on a sub-page): stay in the app.
    const overview = { tab: 'Overview', workspace: workspaceForPage('Overview') }
    stack.stack.length = 0
    stack.stack.push(overview)
    stack.index = 0
    replaceAppView(overview)
    setActive('Overview')
    setQuery('')
    setInventorySearchQuery('')
    setWorkspaceSelection(workspaceSelectionFromUrl('Overview'))
  }

  function beginAuthAction() {
    if (authActionInProgress.current) return false
    authActionInProgress.current = true
    setAuthBusy(true)
    return true
  }

  function endAuthAction() {
    authActionInProgress.current = false
    setAuthBusy(false)
  }

  async function completeStaffInvitation(user) {
    if (!staffInviteToken || !user.emailVerified) return false
    await apiRequest('/api/team/invitations/accept', {
      method: 'POST',
      body: { token: staffInviteToken },
    })
    setStaffInviteToken('')
    sessionStorage.removeItem('vm-staff-invite')
    await identityPlatformSignOut(identityPlatformAuth)
    setAuthUser(null)
    setAuthRole('owner')
    setStaffPermissions([])
    setActive('Overview')
    setAuthMode('sign-in')
    setAuthMessage(t('Invitation accepted. Sign in again to access the store.'))
    return true
  }

  function verificationActionSettings() {
    const path = staffInviteToken
      ? `/?staffInvite=${encodeURIComponent(staffInviteToken)}`
      : '/'
    return { url: getAuthContinueUrl(path) }
  }

  async function handleAuthSubmit(event) {
    event.preventDefault()
    if (!identityPlatformAuth || !beginAuthAction()) return
    setAuthError('')
    setAccountAlreadyExists(false)
    setAuthMessage('')
    const data = new FormData(event.currentTarget)
    const email = data.get('email')?.toString().trim()
    const password = data.get('password')?.toString()
    try {
      if (authMode === 'sign-up') {
        if (!password || password.length < 12) throw new Error(t('Use a password with at least 12 characters.'))
        allowUnverifiedSession.current = true
        const credential = await createUserWithEmailAndPassword(identityPlatformAuth, email, password)
        const storeName = data.get('store_name')?.toString().trim()
        if (storeName) await updateProfile(credential.user, { displayName: storeName })
        await sendEmailVerification(credential.user, verificationActionSettings())
        await identityPlatformSignOut(identityPlatformAuth)
        setAuthMessage(t('Check your email to verify your account, then sign in.'))
        setAuthMode('sign-in')
      } else if (authMode === 'recovery') {
        await sendPasswordResetEmail(identityPlatformAuth, email, { url: getAuthContinueUrl('/') })
        setAuthMessage(t('If an account exists for that email, a password reset link has been sent.'))
      } else if (authMode === 'update-password') {
        if (!password || password.length < 12) throw new Error(t('Use a password with at least 12 characters.'))
        if (!passwordResetCode) throw new Error(t('Request a new password reset link to continue.'))
        await confirmPasswordReset(identityPlatformAuth, passwordResetCode, password)
        setPasswordResetCode('')
        setAuthMode('sign-in')
        setAuthMessage(t('Password updated. Sign in with your new password.'))
      } else {
        allowUnverifiedSession.current = true
        const credential = await signInWithEmailAndPassword(identityPlatformAuth, email, password)
        if (!credential.user.emailVerified) {
          verificationPendingRef.current = true
          setVerificationPending(true)
          setAuthMessage(t('Your email is not verified yet. Check the verification email already sent, or request one new email below.'))
        } else if (await completeStaffInvitation(credential.user)) {
          return
        }
        allowUnverifiedSession.current = false
      }
    } catch (error) {
      if (error?.code === 'auth/multi-factor-auth-required' && identityPlatformAuth) {
        try {
          setMfaResolver(getMultiFactorResolver(identityPlatformAuth, error))
          setMfaEnrollmentUser(null)
          setAuthError('')
          setAuthMessage('')
          return
        } catch (resolverError) {
          setAuthError(getAuthErrorMessage(resolverError, t))
          return
        }
      }
      const emailAlreadyInUse = authMode === 'sign-up' && error?.code === 'auth/email-already-in-use'
      setAccountAlreadyExists(emailAlreadyInUse)
      setAuthError(getAuthErrorMessage(error, t))
      if (authMode === 'sign-up' && identityPlatformAuth?.currentUser && !identityPlatformAuth.currentUser.emailVerified) {
        await identityPlatformSignOut(identityPlatformAuth).catch(() => {})
      }
    } finally {
      allowUnverifiedSession.current = false
      endAuthAction()
    }
  }

  async function resendVerificationEmail() {
    const user = identityPlatformAuth?.currentUser
    if (!user || user.emailVerified) {
      setAuthError(t('Your sign-in session expired. Sign in again to request a verification email.'))
      verificationPendingRef.current = false
      setVerificationPending(false)
      return
    }

    if (!beginAuthAction()) return
    setAuthError('')
    setAuthMessage('')
    try {
      await sendEmailVerification(user, verificationActionSettings())
      await identityPlatformSignOut(identityPlatformAuth)
      verificationPendingRef.current = false
      setVerificationPending(false)
      setAuthMessage(t('A verification email has been sent. Check your inbox and spam folder before requesting another.'))
    } catch (error) {
      setAuthError(getAuthErrorMessage(error, t))
    } finally {
      endAuthAction()
    }
  }

  async function cancelPendingVerification() {
    if (!identityPlatformAuth || !beginAuthAction()) return
    setAuthError('')
    try {
      await identityPlatformSignOut(identityPlatformAuth)
      verificationPendingRef.current = false
      setVerificationPending(false)
      setAuthMessage(t('Signed out. Sign in again after verifying your email.'))
    } catch (error) {
      setAuthError(getAuthErrorMessage(error, t))
    } finally {
      endAuthAction()
    }
  }

  async function signOut(message = '') {
    try {
      if (isDevAuthUser(authUser)) clearDevAuthSession()
      if (identityPlatformAuth) await identityPlatformSignOut(identityPlatformAuth)
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not sign out: {message}', { message: error.message }))
      return
    }
    setSignedIn(false)
    setWorkspaceLoading(false)
    setAuthUser(null)
    setStaffPermissions([])
    setAuthMode('sign-in')
    setAuthError('')
    setAuthMessage(message)
    setStoreName('')
    setMedicines([])
    setSales([])
    setPurchases([])
    setSavedNotes([])
    setNotifications([])
    notificationsRef.current = []
    setOnlineOrders([])
    setAuditEvents([])
    setPrivacyRequests([])
    setPrivacySettings({ customer_retention_months: 24, transaction_retention_months: '', privacy_contact_email: '' })
  }

  function continueAsDevelopmentRole(role) {
    try {
      startDevAuthSession(role)
      setAuthUser(getDevAuthUser())
      const isPlatformAdmin = role === 'platform_admin'
      setAuthRole(isPlatformAdmin ? 'platform_admin' : role === 'staff' ? 'staff' : 'owner')
      setStaffPermissions([])
      setActive(isPlatformAdmin ? 'Recall registry' : 'Overview')
      setStoreName(isPlatformAdmin ? t('Platform administration') : '')
      setSignedIn(true)
      setWorkspaceLoading(!isPlatformAdmin)
      setWorkspaceError('')
      setAuthError('')
      setAuthMessage('')
      setAuthReady(true)
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : t(isLocalDemoBuild() ? 'Could not start the mock demo session.' : 'Could not start the local development session.'))
    }
  }

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    saveThemePreference(next)
  }

  function choosePalette(value) {
    setPalette(value)
    savePalettePreference(value)
    setPaletteOpen(false)
  }

  function printBill(record) {
    openReceiptPreview(record)
  }

  function openReceiptPreview(record) {
    const shouldLoadSettings = authRole === 'owner'
      && !isLocalDemoBuild()
      && !isLocalDemoMode()
      && !isDevAuthUser(authUser)
    setReceiptSettings({})
    setReceiptVpa('')
    setReceiptSettingsError('')
    setReceiptSettingsLoading(shouldLoadSettings)
    setReceiptPreview(record)
  }

  function printReceiptPreview() {
    if (!receiptPreview) return
    setPrintRecord({
      ...receiptPreview,
      storeName,
      storeDlNumber: [receiptSettings.form20_license_number, receiptSettings.form21_license_number].filter(Boolean).join(' / '),
      storeGstin: receiptSettings.gstin || '',
      upiVpa: /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,63}$/.test(receiptVpa.trim())
        ? receiptVpa.trim()
        : null,
    })
  }

  async function savePrivacySettings(event) {
    event.preventDefault()
    if (!authUser) return
    const formData = new FormData(event.currentTarget)
    const customerRetention = Number(formData.get('customer_retention_months'))
    const transactionRetentionValue = String(formData.get('transaction_retention_months') || '').trim()
    const transactionRetention = transactionRetentionValue ? Number(transactionRetentionValue) : null
    const privacyContactEmail = String(formData.get('privacy_contact_email') || '').trim()
    if (!Number.isInteger(customerRetention) || customerRetention < 1 || customerRetention > 120) {
      setNotice(t('Customer retention must be between 1 and 120 months.'))
      return
    }
    if (transactionRetention !== null && (!Number.isInteger(transactionRetention) || transactionRetention < 1 || transactionRetention > 1200)) {
      setNotice(t('Transaction retention must be between 1 and 1200 months, or left unset.'))
      return
    }
    try {
      await apiRequest('/api/privacy', {
        method: 'PUT',
        body: {
          customer_retention_months: customerRetention,
          transaction_retention_months: transactionRetention,
          privacy_contact_email: privacyContactEmail || null,
        },
      })
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not save privacy settings: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return
    }
    setPrivacySettings({
      customer_retention_months: customerRetention,
      transaction_retention_months: transactionRetention ?? '',
      privacy_contact_email: privacyContactEmail,
    })
    await refreshPrivacyHistory()
    setNotice(t('Privacy and retention settings saved.'))
  }

  async function refreshPrivacyHistory() {
    try {
      const history = await apiRequest('/api/privacy')
      setAuditEvents(history.audit || [])
      setPrivacyRequests(history.requests || [])
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not refresh privacy history: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return
    }
  }

  async function eraseCustomerData(request) {
    let result
    try {
      result = await apiRequest('/api/privacy/customer-erasure', {
        method: 'POST',
        body: {
          name: request.name || null,
          phone: request.phone || null,
          verification_method: request.verificationMethod,
          identity_verified: request.identityVerified,
        },
      })
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not complete the customer data request: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return false
    }
    try {
      const workspace = await apiRequest('/api/workspace')
      setSales(workspace.data?.sales || [])
    } catch (error) {
      setNotice(translateTemplate(t, 'Erasure was processed, but sales could not be refreshed: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return true
    }
    await refreshPrivacyHistory()
    const count = Number(result.records_anonymized) || 0
    setNotice(translateTemplate(t, '{count} transaction records anonymized. Financial transaction fields were retained.', { count }))
    return true
  }

  async function downloadExport(scope, payload) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${scope === 'customer_export' ? 'customer-data' : 'store-data'}-${new Date().toISOString().slice(0, 10)}.json`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }

  async function exportStoreData() {
    let payload
    try {
      payload = await apiRequest('/api/privacy/export')
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not export store data: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return false
    }
    await refreshPrivacyHistory()
    return downloadExport('store_export', payload)
  }

  async function exportCustomerData(request) {
    let matchingSales
    try {
      matchingSales = await apiRequest('/api/privacy/customer-export', {
        method: 'POST',
        body: {
          name: request.name || null,
          phone: request.phone || null,
          verification_method: request.verificationMethod,
          identity_verified: request.identityVerified,
        },
      })
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not export customer data: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return false
    }
    const records = Array.isArray(matchingSales) ? matchingSales : []
    const payload = { exportedAt: new Date().toISOString(), customerSales: records }
    await refreshPrivacyHistory()
    return downloadExport('customer_export', payload)
  }

  async function addMedicine(event) {
    event.preventDefault()
    const item = {
      name: form.name.trim(),
      generic: form.name.trim(),
      brand: form.brand || '—',
      strength: form.strength.trim() || null,
      dosage_form: form.dosage_form.trim() || null,
      route: form.route.trim() || null,
      storage_type: form.storageType || null,
      company: form.company,
      category: form.category,
      stock: Number(form.stock) || 0,
      price: Number(form.price) || 0,
      sales: 0,
      expiry: null,
      batch_number: form.batchNumber.trim() || null,
      batch_expiry_date: form.batchExpiryDate || null,
      icon: 'pill',
      tone: 'mint',
      public_listed: Boolean(form.publicListed),
      prescription_required: Boolean(form.prescriptionRequired),
    }
    if (!item.name) return
    let savedMedicine
    try {
      savedMedicine = await apiRequest('/api/medicines', { method: 'POST', body: item })
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not add this medicine: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return
    }
    setMedicines([savedMedicine, ...medicines])
    setModal(false)
    setForm({ name: '', brand: '', strength: '', dosage_form: '', route: '', storageType: '', company: '', category: 'Pain relief', stock: '', price: '', batchNumber: '', batchExpiryDate: '', publicListed: false, prescriptionRequired: false })
    setNotice(translateTemplate(t, '{medicine} added to inventory', { medicine: item.name }))
    window.setTimeout(() => setNotice(''), 2800)
  }

  async function saveMedicineLabelInformation(medicine, information) {
    try {
      const updated = await apiRequest(`/api/medicines/${medicine.id}`, {
        method: 'PUT',
        body: {
          name: medicine.name,
          generic: medicine.generic || '',
          brand: medicine.brand || '',
          strength: medicine.strength || null,
          dosage_form: medicine.dosage_form || null,
          route: medicine.route || null,
          storage_type: medicine.storage_type || null,
          company: medicine.company || '',
          category: medicine.category || 'Other',
          stock: medicine.stock,
          price: medicine.price,
          sales: medicine.sales,
          expiry: medicine.expiry || null,
          batch_number: medicine.batch_number || null,
          batch_expiry_date: medicine.batch_expiry_date || null,
          icon: medicine.icon || 'pill',
          tone: medicine.tone || 'mint',
          public_listed: Boolean(medicine.public_listed),
          prescription_required: Boolean(medicine.prescription_required),
          label_information: information,
        },
      })
      setMedicines((current) => current.map((item) => item.id === medicine.id ? updated : item))
      setLabelInfoMedicine(null)
      setNotice(translateTemplate(t, 'Manufacturer-label information saved for {medicine}', { medicine: medicine.name }))
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not save medicine information: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
    }
  }

  async function deleteMedicine(id) {
    const item = medicines.find((medicine) => medicine.id === id)
    try {
      await apiRequest(`/api/medicines/${id}`, { method: 'DELETE' })
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not remove this medicine: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
      return
    }
    setMedicines((current) => current.filter((medicine) => medicine.id !== id))
    setNotice(translateTemplate(t, '{medicine} removed from inventory', { medicine: item?.name || t('Medicine') }))
    window.setTimeout(() => setNotice(''), 2800)
  }

  async function toggleMedicineListing(id, publicListed) {
    const medicine = medicines.find((item) => item.id === id)
    if (!medicine) return
    try {
      const updated = await apiRequest(`/api/medicines/${id}`, {
        method: 'PUT',
        body: {
          name: medicine.name,
          generic: medicine.generic || '',
          brand: medicine.brand || '',
          strength: medicine.strength || null,
          dosage_form: medicine.dosage_form || null,
          route: medicine.route || null,
          storage_type: medicine.storage_type || null,
          company: medicine.company || '',
          category: medicine.category || 'Other',
          stock: medicine.stock,
          price: medicine.price,
          sales: medicine.sales,
          expiry: medicine.expiry || null,
          batch_number: medicine.batch_number || null,
          batch_expiry_date: medicine.batch_expiry_date || null,
          icon: medicine.icon || 'pill',
          tone: medicine.tone || 'mint',
          public_listed: publicListed,
          prescription_required: medicine.prescription_required,
        },
      })
      setMedicines((current) => current.map((item) => item.id === id ? updated : item))
      setNotice(updated.image_cleanup_warning
        || translateTemplate(t, publicListed ? '{medicine} is listed in the public store.' : '{medicine} was removed from the public store.', { medicine: medicine.name }))
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not update public listing: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
    }
  }

  async function uploadMedicinePhoto(id, file) {
    try {
      const updated = await apiRequest(`/api/medicines/${id}/image`, { method: 'PUT', body: file })
      setMedicines((current) => current.map((item) => item.id === id ? updated : item))
      setNotice(updated.image_cleanup_warning || translateTemplate(t, 'Product photo saved for {medicine}.', { medicine: updated.name }))
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not upload this product photo: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
    }
  }

  async function removeMedicinePhoto(id) {
    try {
      const updated = await apiRequest(`/api/medicines/${id}/image`, { method: 'DELETE' })
      setMedicines((current) => current.map((item) => item.id === id ? updated : item))
      setNotice(updated.image_cleanup_warning || translateTemplate(t, 'Product photo removed for {medicine}.', { medicine: updated.name }))
    } catch (error) {
      setNotice(translateTemplate(t, 'Could not remove this product photo: {message}', { message: error instanceof Error ? error.message : t('Unexpected error') }))
    }
  }

  async function saveNote(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = data.get('medicine')?.toString().trim()
    if (!name) return
    const next = [{ name, company: data.get('company')?.toString() || 'Not specified', date: formatLocalizedDate(new Date(), language), status: 'To review' }, ...savedNotes]
    if (!await saveCollection('notes', next)) return
    setSavedNotes(next)
    event.currentTarget.reset()
  }

  function openTransaction(type, supplier = '', medicineId = null) {
    if (authRole === 'staff' && type === 'sale' && !staffPermissions.includes('sales')) {
      setNotice(t('The store owner has not granted sales access.'))
      return
    }
    setSelectedSupplier(supplier)
    setTransactionModal({ type, medicineId })
  }

  async function saveTransaction(transaction) {
    if (authRole === 'staff' && transaction.type === 'sale' && !staffPermissions.includes('sales')) {
      setNotice(t('The store owner has not granted sales access.'))
      return false
    }
    if (authRole === 'staff' && transaction.type !== 'sale') {
      setNotice(t('Sales staff can record sales only. Ask the store owner to record purchases.'))
      return false
    }
    const medicine = medicines.find((item) => item.id === Number(transaction.medicineId))
    if (!medicine) return false
    if (transaction.type === 'sale' && medicine.prescription_required && (authRole !== 'owner' || !transaction.pharmacistReviewCompleted)) {
      setNotice(t('A responsible pharmacist must review prescription requirements and eligibility before this sale.'))
      return false
    }
    const quantity = Number(transaction.quantity)
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      setNotice(t('Enter a whole quantity greater than zero.'))
      return false
    }
    if (transaction.type === 'sale' && quantity > medicine.stock) {
      setNotice(translateTemplate(t, 'Only {count} units of {medicine} are currently in stock', { count: medicine.stock, medicine: medicine.name }))
      window.setTimeout(() => setNotice(''), 3500)
      return false
    }
    const customer = String(transaction.customer || '').trim().slice(0, 100)
    const phone = String(transaction.phone || '').trim().slice(0, 32)
    if (transaction.type === 'sale' && (customer || phone) && !privacySettings.privacy_contact_email) {
      setNotice(t('Configure a monitored privacy contact email before saving customer details.'))
      return false
    }
    if (transaction.type === 'sale' && (customer || phone) && !transaction.customerConsent) {
      setNotice(t('Confirm the customer agreed before saving their contact details.'))
      return false
    }

    let result
    try {
      result = await apiRequest('/api/transactions', {
        method: 'POST',
        body: {
          type: transaction.type,
          medicineId: medicine.id,
          quantity,
          unitPrice: Number(transaction.unitPrice),
          customer: customer || null,
          phone: phone || null,
          customerConsent: Boolean(transaction.customerConsent),
          pharmacistReviewCompleted: Boolean(transaction.pharmacistReviewCompleted),
          ...(transaction.type === 'sale' && transaction.gstSlab
            ? { gst_slab: Number(transaction.gstSlab) }
            : {}),
          ...(transaction.type === 'purchase' ? {
            batch_number: transaction.batchNumber || null,
            batch_expiry_date: transaction.batchExpiryDate || null,
          } : {}),
        },
      })
    } catch (requestError) {
      setNotice(translateTemplate(t, 'Could not record this transaction: {message}', { message: requestError instanceof Error ? requestError.message : t('Network error') }))
      return false
    }
    const record = result.transaction
    let notificationFailures = 0
    if (transaction.type === 'purchase') {
      const next = [record, ...purchases]
      setPurchases(next)
      setMedicines(medicines.map((item) => item.id === medicine.id ? result.medicine : item))
      const notificationSaved = authRole !== 'owner' || await addNotification({
        kind: 'purchase',
        title: `Purchase received: ${medicine.name}`,
        detail: `${quantity} units from ${record.company} · ${money(record.amount)}`,
        page: 'Purchases',
        createdAt: new Date().toISOString(),
      })
      if (!notificationSaved) notificationFailures += 1
    } else {
      if (authRole === 'owner') setSales([record, ...sales])
      setMedicines(medicines.map((item) => item.id === medicine.id ? result.medicine : item))
      const notificationSaved = authRole !== 'owner' || await addNotification({
        kind: 'sale',
        title: `Sale recorded: ${medicine.name}`,
        detail: `${quantity} units · ${money(record.amount)}`,
        page: 'Sales',
        createdAt: new Date().toISOString(),
      })
      if (!notificationSaved) notificationFailures += 1
    }
    if (authRole === 'owner' && transaction.type === 'sale' && medicine.stock - quantity <= 20) {
      const notificationSaved = await addNotification({
        kind: 'stock',
        title: `${medicine.name} is running low`,
        detail: `${medicine.stock - quantity} units remain after this sale.`,
        page: medicine.stock - quantity === 0 ? 'Out of stock' : 'Inventory',
        createdAt: new Date().toISOString(),
      })
      if (!notificationSaved) notificationFailures += 1
    }
    setTransactionModal(null)
    if (authRole === 'owner' && transaction.type === 'sale') {
      openReceiptPreview({
        ...record,
        gst_slab: transaction.gstSlab ? Number(transaction.gstSlab) : null,
        batch_number: medicine.batch_number || null,
        batch_expiry_date: medicine.batch_expiry_date || null,
      })
    }
    setNotice(notificationFailures
      ? t(transaction.type === 'purchase' ? 'Purchase saved, but a notification could not be saved.' : 'Sale saved, but a notification could not be saved.')
      : translateTemplate(t, transaction.type === 'purchase' ? 'Purchase recorded for {medicine}' : 'Sale recorded for {medicine}', { medicine: medicine.name }))
    window.setTimeout(() => setNotice(''), 2800)
    return true
  }

  if (!authReady) return <main className="auth-page auth-loading"><p>{t('Checking your secure session…')}</p></main>

  if (signedIn && workspaceLoading) return <main className="auth-page auth-loading"><p>{t('Loading your private store workspace…')}</p></main>

  if (signedIn && workspaceError) return <main className="auth-page auth-loading"><section className="auth-form-wrap"><h2>{t('Store data unavailable')}</h2><p className="auth-alert auth-alert-error">{workspaceError}</p><button className="primary-button auth-submit" onClick={() => window.location.reload()}>{t('Retry')}</button>{import.meta.env.DEV && devAuthEnabled && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true' && <button className="text-button" onClick={() => continueAsDevelopmentRole('owner')}>{t(isLocalDemoBuild() ? 'Continue with local mock data' : 'Continue with local development demo')}</button>}<button className="text-button" onClick={signOut}>{t('Sign out')}</button></section></main>

  if (!signedIn) return <main
    className={`auth-page minimal-auth-page ${theme === 'dark' ? 'dark-theme' : ''} palette-${palette}`}
    style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}
  >
    <section className="auth-panel minimal-auth-panel" style={{ flex: 1, display: 'grid', placeItems: 'center', padding: '24px 16px' }}>
      <div className="auth-form-wrap" id="auth-form-wrap">
        <a className="auth-back-link" href="/shop">← {t('Nearby Shops')}</a>
        {mfaResolver || mfaEnrollmentUser
          ? <IdentityPlatformMfa
            user={mfaEnrollmentUser}
            resolver={mfaResolver}
            onChallengeComplete={() => {
              setMfaResolver(null)
              setAuthError('')
            }}
            onEnrollmentComplete={() => {
              setMfaEnrollmentUser(null)
              setAuthUser(null)
              setAuthRole('owner')
              setAuthMode('sign-in')
              setAuthError('')
              setAuthMessage(t('Authenticator setup is complete. Sign in again to verify TOTP.'))
            }}
            onCancel={() => {
              setMfaEnrollmentUser(null)
              setMfaResolver(null)
              setAuthUser(null)
              setAuthMode('sign-in')
              setAuthError('')
              setAuthMessage('')
            }}
          />
          : <>
        {authMode === 'sign-in' && <>
          <span className="form-kicker">{t('PHARMACY WORKSPACE')}</span>
          <div className="auth-heading-row"><h2>{t('Welcome back')}</h2></div>
          <p className="form-description">{t('Use your store account to continue.')}</p>
        </>}
        {authMode !== 'sign-in' && <>
          <span className="form-kicker">{t('WELCOME TO YOUR WORKSPACE')}</span>
          <div className="auth-heading-row">
            <h2>{t(authMode === 'sign-up' ? 'Create your store account' : authMode === 'recovery' ? 'Reset your password' : 'Choose a new password')}</h2>
          </div>
          <p className="form-description">{t('Create a private workspace for your store.')}</p>
        </>}
        {devAuthEnabled && !verificationPending && <section className="auth-demo-panel" aria-labelledby="auth-demo-title">
          <div className="auth-demo-heading">
            <span className="form-kicker">{t(isLocalDemoBuild() ? 'LOCAL DEMO ACCESS' : 'LOCAL DEVELOPMENT ACCESS')}</span>
            <h3 id="auth-demo-title">{t('Choose a workspace to preview')}</h3>
            <p>{t('Uses synthetic local data. These are not production accounts.')}</p>
          </div>
          <div className="dev-auth-actions">
            <button className="text-button" type="button" onClick={() => continueAsDevelopmentRole('owner')}>{t(isLocalDemoBuild() ? 'Continue as mock store owner' : 'Continue as local development store owner')}<Icon name="arrow" size={16} /></button>
            <button className="text-button" type="button" onClick={() => continueAsDevelopmentRole('staff')}>{t(isLocalDemoBuild() ? 'Continue as mock sales staff' : 'Continue as local development sales staff')}<Icon name="arrow" size={16} /></button>
            <button className="text-button" type="button" onClick={() => continueAsDevelopmentRole('platform_admin')}>{t(isLocalDemoBuild() ? 'Continue as mock platform admin' : 'Continue as local development platform admin')}<Icon name="arrow" size={16} /></button>
          </div>
        </section>}
        {devAuthEnabled && !isIdentityPlatformConfigured && !verificationPending && <p className="auth-demo-signin-note" role="note">{t('Secure email sign-in is unavailable in this local demo. Use one of the sample workspaces above.')}</p>}
        {!isIdentityPlatformConfigured && !devAuthEnabled && <p className="auth-alert auth-alert-error">{t('Secure sign-in is unavailable until the Google Identity Platform web API key, auth domain, project ID, and app ID are configured. Copy .env.example to .env.local and set all four values.')}</p>}
        {devAuthEnabled && !isLocalDemoBuild() && <p className="auth-alert" role="note">{t('Local development sign-in is enabled. It is not a real account and must only be used with a local development API and test data.')}</p>}
        {authError && <p className="auth-alert auth-alert-error" role="alert">{authError}</p>}
        {accountAlreadyExists && <div className="auth-existing-account-actions">
          <button type="button" onClick={() => { setAuthMode('sign-in'); setAuthError(''); setAccountAlreadyExists(false); setAuthMessage(t('Sign in with the email already registered to your account.')) }}>{t('Go to sign in')}</button>
          <button type="button" onClick={() => { setAuthMode('recovery'); setAuthError(''); setAccountAlreadyExists(false); setAuthMessage(t('Enter the account email and we will send a password reset link if it exists.')) }}>{t('Reset password')}</button>
        </div>}
        {authMessage && <p className="auth-alert" role="status">{authMessage}</p>}
        {verificationPending ? <div className="auth-form">
          <button className="primary-button auth-submit" type="button" onClick={resendVerificationEmail} disabled={authBusy || !isIdentityPlatformConfigured}>{t(authBusy ? 'Please wait…' : 'Send verification email')} <Icon name="arrow" size={17} /></button>
          <button className="text-button" type="button" onClick={cancelPendingVerification} disabled={authBusy}>{t('Sign out')}</button>
        </div> : <form className="auth-form" onSubmit={handleAuthSubmit}>
          {authMode === 'sign-up' && <><label htmlFor="store-name">{t('Store name')}</label><input id="store-name" name="store_name" type="text" maxLength="120" autoComplete="organization" required /></>}
          {authMode !== 'update-password' && <><label htmlFor="email">{t('Email address')}</label><input id="email" name="email" type="email" autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} required /></>}
          {authMode !== 'recovery' && <><div className="password-label"><label htmlFor="password">{t(authMode === 'update-password' ? 'New password' : 'Password')}</label>{authMode === 'sign-in' && <button type="button" onClick={() => { setAuthMode('recovery'); setAuthError(''); setAuthMessage('') }}>{t('Forgot password?')}</button>}</div><input id="password" name="password" type="password" autoComplete={authMode === 'sign-in' ? 'current-password' : 'new-password'} minLength="12" required />{(authMode === 'sign-up' || authMode === 'update-password') && <small className="auth-password-hint">{t('Use at least 12 characters. Choose a unique password.')}</small>}</>}
          <button className="primary-button auth-submit" type="submit" disabled={authBusy || !isIdentityPlatformConfigured || (authMode === 'update-password' && !passwordResetCode)}>{t(authBusy ? 'Please wait…' : authMode === 'sign-up' ? 'Create account' : authMode === 'recovery' ? 'Send reset link' : authMode === 'update-password' ? 'Update password' : 'Sign in')} <Icon name="arrow" size={17} /></button>
        </form>}
        {!verificationPending && <div className="signup-prompt">{authMode === 'sign-in' ? <>{t('New to Venkateswara?')} <button type="button" onClick={() => { setAuthMode('sign-up'); setAuthError(''); setAuthMessage('') }}>{t('Create account')}</button></> : <button type="button" onClick={() => { setAuthMode('sign-in'); setAuthError(''); setAuthMessage('') }}>{t('Back to sign in')}</button>}</div>}
        {!verificationPending && <a className="customer-store-link" href="/shop">{t('Customer store: browse pharmacies and medicines')}</a>}
        <div className="auth-trust"><Icon name="check" size={15} /> {t('A calmer way to run your medical store.')}</div>
          </>}
      </div>
      <footer className="auth-footer" style={{ alignSelf: 'stretch' }}><span>{t('© 2026 MedVaidya')}</span><a href="mailto:support@venkateswaramedical.com">{t('Need a hand?')}</a></footer>
    </section>
    {notice && <div className="toast"><span className="toast-check"><Icon name="check" size={15} /></span>{notice}</div>}
  </main>

  return <div className={`app-shell antialiased ${theme === 'dark' ? 'dark-theme' : ''} palette-${palette}`} style={{ display: 'block', minHeight: '100vh' }}>
    <main className="main-panel" style={{ minWidth: 0 }}>
      <header className="topbar" style={{ position: 'sticky', top: 0, zIndex: 20, height: 56, minHeight: 56, padding: isCompactShell ? '0 12px' : '0 24px' }}>
        {!isCompactShell && <div className="breadcrumb">
          {active !== 'Overview' && <button type="button" className="topbar-back" onClick={goBackInWorkspace} aria-label={t('Back')}>←</button>}
          <span>{t(activeWorkspace.label)}</span><span className="crumb-slash">/</span><strong>{t(active)}</strong>
        </div>}
        <div className="topbar-actions" style={isCompactShell ? { width: 'auto', flex: 1, justifyContent: 'flex-end' } : undefined}>
          <span className="today-label">{formatLocalizedDate(new Date(), language, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
          {authRole !== 'platform_admin' && <button className="tour-button" onClick={startTour} aria-label={`${t('Tour section')}: ${t(active)}`} aria-expanded={tourOpen}><span className="tour-button-icon"><Icon name="compass" size={16} /><i><Icon name="spark" size={9} /></i></span><span className="tour-button-copy"><strong>{t('Tour section')}</strong></span><Icon name="arrow" size={14} /></button>}
          {!isCompactShell && <button className="icon-button" aria-label={t('Get help')} title={t('Get help')} onClick={() => setPageGuideOpen(true)}><Icon name="spark" size={16} /></button>}
          <button className="icon-button theme-toggle" aria-label={t('Toggle color theme')} title={t('Toggle color theme')} onClick={toggleTheme}><Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} /></button>
          <div className="palette-wrap" ref={paletteRef}>
            <button className="icon-button" aria-label={t('Choose color palette')} aria-expanded={paletteOpen} title={t('Choose color palette')} onClick={() => setPaletteOpen(!paletteOpen)}><Icon name="palette" size={18} /></button>
            {paletteOpen && <div className="palette-menu"><strong>{t('Workspace colors')}</strong><span>{t('Choose an accent palette')}</span>{paletteOptions.map(([value, label, color]) => <button key={value} className={palette === value ? 'selected' : ''} onClick={() => choosePalette(value)}><i style={{ background: color }}></i>{t(label)}{palette === value && <Icon name="check" size={14} />}</button>)}</div>}
          </div>
          <div className="app-shell-utility-controls">
            <LanguageSelector compact />
            <AccessibilityControls compact shellControls />
            <div className="app-shell-sos-pill" role="group" aria-label={t('Emergency calls')}>
              <strong>{t('SOS')}</strong>
              <a href="tel:112" aria-label={t('Call emergency services at 112')}>112</a>
              <a href="tel:108" aria-label={t('Call ambulance at 108')}>108</a>
            </div>
          </div>
          {authRole === 'owner' && <div className="notification-wrap" ref={notificationRef}>
            <button className="icon-button notification-button" aria-label={unreadNotifications ? translateTemplate(t, 'Notifications, {count} unread', { count: unreadNotifications }) : t('Notifications')} aria-expanded={notificationOpen} title={t('Notifications')} onClick={() => setNotificationOpen(!notificationOpen)}><Icon name="bell" size={18} />{unreadNotifications > 0 && <span className="notification-count">{unreadNotifications > 9 ? '9+' : unreadNotifications}</span>}</button>
            {notificationOpen && <NotificationPopover notifications={notifications} onOpen={openNotification} onViewAll={() => { setNotificationOpen(false); navigateToSection('Notifications') }} onMarkAllRead={markAllNotificationsRead} />}
          </div>}
          <div className="profile-wrap" ref={profileRef}>
            <button className="profile-button" aria-expanded={profileOpen} onClick={() => setProfileOpen(!profileOpen)} aria-label={t('Open profile menu')}><span className="profile-avatar">{(authUser?.email || 'S').slice(0, 1).toUpperCase()}</span><span className="profile-copy"><strong>{storeName}</strong><small>{t(authRole === 'staff' ? 'Sales staff' : authRole === 'platform_admin' ? 'Platform admin' : 'Store owner')}</small></span></button>
            {profileOpen && <div className="profile-menu"><strong>{storeName}</strong><span>{authUser?.email}</span><label className="idle-lock-setting">{t('Auto-lock after inactivity')}<select value={idleLockMinutes} onChange={(event) => { const minutes = Number(event.target.value); setIdleLockMinutes(minutes); localStorage.setItem('vm-idle-lock-minutes', String(minutes)) }}><option value={1}>1 {t('minute')}</option><option value={2}>2 {t('minutes')}</option><option value={5}>5 {t('minutes')}</option><option value={10}>10 {t('minutes')}</option></select></label>{authRole === 'owner' && <button onClick={() => { setProfileOpen(false); navigateToSection('Privacy & data') }}><Icon name="users" size={15} /> {t('Privacy & data')}</button>}<button onClick={() => { setProfileOpen(false); void signOut() }}><Icon name="logout" size={15} /> {t('Sign out')}</button></div>}
          </div>
        </div>
      </header>

      <OwnerStaffNavigation
        role={authRole}
        activePage={active}
        canAccessPage={(page) => staffCanAccessPage(page, staffPermissions)}
        onNavigate={navigateToSection}
        orderCount={onlineOrders.length}
      />

      <div className="page-content" style={isCompactShell ? { paddingBottom: 0 } : undefined}>
        {active === 'Overview' && authRole === 'owner' && <PharmacyCommandCenter
          medicines={medicines}
          orders={onlineOrders}
          sales={sales}
          canManagePharmacistActions
          isDemoMode={isDevAuthUser(authUser)}
          onCounterSale={() => openTransaction('sale')}
          onNavigate={navigateToSection}
        />}
        {active === 'Overview' && authRole === 'staff' && <Overview medicines={medicines} sales={sales} stockCount={stockCount} lowStock={lowStock} outOfStock={outOfStock} orderCount={onlineOrders.length} setActive={navigateToSection} onNewSale={() => openTransaction('sale')} canRecordSale={staffPermissions.includes('sales')} isStaff />}
        {(active === 'Inventory' || active === 'Out of stock') && <Inventory medicines={filteredMedicines} allMedicines={medicines} query={query} setQuery={setQuery} onSearch={(value = query) => setInventorySearchQuery(value)} category={category} setCategory={setCategory} sort={sort} setSort={setSort} isOut={active === 'Out of stock'} isDemoMode={isDevAuthUser(authUser)} onAdd={() => setModal(true)} onDelete={deleteMedicine} onTogglePublic={toggleMedicineListing} onUploadImage={uploadMedicinePhoto} onRemoveImage={removeMedicinePhoto} onEditLabelInformation={setLabelInfoMedicine} canManageInventory={authRole === 'owner'} canManagePublic={authRole === 'owner'} />}
        {active === 'Sales' && authRole === 'owner' && <Transactions kind="Sales" records={sales} onRecord={() => openTransaction('sale')} />}
        {active === 'Sales' && authRole === 'staff' && <StaffSales medicines={medicines} canViewInventory={staffPermissions.includes('inventory')} onRecord={() => openTransaction('sale')} onSearchInventory={() => navigateToSection('Inventory')} onViewOutOfStock={() => navigateToSection('Out of stock')} />}
        {active === 'Bills' && authRole === 'owner' && <Bills sales={sales} purchases={purchases} onPrintBill={printBill} onRecordSale={() => openTransaction('sale')} onRecordPurchase={() => openTransaction('purchase')} />}
        {active === 'Purchases' && authRole === 'owner' && <Transactions kind="Purchases" records={purchases} onRecord={() => openTransaction('purchase')} />}
        {active === 'Online orders' && authRole === 'owner' && <StorefrontAdmin />}
        {active === feedbackWorkspacePage && <FeedbackModal open inline onClose={goBackInWorkspace} appVariant="pharmacy_pos" />}
        {active === 'Smart import' && authRole === 'owner' && <>
          <StoreOperationsWorkbench
            medicines={medicines}
            demoMode={isLocalDemoBuild() || import.meta.env.VITE_DEMO_BUILD === 'true' || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'}
          />
          <FdeOnboardingCopilot
            storeId={authUser?.uid || ''}
            demoMode={isLocalDemoBuild() || import.meta.env.VITE_DEMO_BUILD === 'true' || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'}
          />
        </>}
        {active === 'Feature status' && authRole === 'owner' && <StoreFeatureAvailability />}
        {active === 'Profile' && authRole === 'owner' && <StorefrontProfile />}
        {active === 'Customer chat' && authRole === 'owner' && <StorefrontChatInbox />}
        {active === 'Calendar' && authRole === 'owner' && <CalendarPage offset={calendarOffset} setOffset={setCalendarOffset} orders={onlineOrders} sales={sales} purchases={purchases} onOpenPage={navigateToSection} />}
        {active === 'Notifications' && authRole === 'owner' && <NotificationsPage notifications={notifications} onOpen={openNotification} onMarkAllRead={markAllNotificationsRead} />}
        {active === 'Customer history' && authRole === 'owner' && <Customers sales={sales} onStartNewSale={() => { navigateToSection('Sales'); openTransaction('sale') }} />}
        {active === 'Team access' && authRole === 'owner' && <TeamAccess />}
        {active === 'New medicines' && authRole === 'owner' && <NewMedicines onSave={saveNote} notes={savedNotes} />}
        {active === 'Reports' && authRole === 'owner' && <Reports stockCount={stockCount} sales={sales} purchases={purchases} onOpenInventory={() => navigateToSection('Inventory')} />}
        {(active === 'Analytics' || active === 'Compliance') && authRole === 'owner' && <>
          <OwnerAnalyticsWorkspace
            key={active}
            medicines={medicines}
            orders={onlineOrders}
            sales={sales}
            initialTab={active === 'Compliance' ? 'compliance' : 'orders'}
            demoMode={isLocalDemoBuild() || import.meta.env.VITE_DEMO_BUILD === 'true' || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'}
          />
          <OutbreakSignals demoMode={isLocalDemoBuild() || import.meta.env.VITE_DEMO_BUILD === 'true' || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'} />
        </>}
        {active === 'AI insights' && authRole === 'owner' && <Insights medicines={medicines} lowStock={lowStock} outOfStock={outOfStock} onSelectInsight={(insight) => setDetailView({ type: 'insight', data: insight })} />}
        {active === 'Connections' && authRole === 'owner' && <Connections medicines={medicines} onPurchase={(company, medicineId) => openTransaction('purchase', company, medicineId)} />}
        {active === 'Privacy & data' && authRole === 'owner' && <PrivacyPage
          storeName={storeName}
          privacySettings={privacySettings}
          auditEvents={auditEvents}
          privacyRequests={privacyRequests}
          onSaveSettings={savePrivacySettings}
          onEraseCustomer={eraseCustomerData}
          onExportStore={exportStoreData}
          onExportCustomer={exportCustomerData}
        />}
        {active === 'Recall registry' && authRole === 'platform_admin' && <>
          <PlatformAdmin />
          <FdeOnboardingCopilot platformAdmin />
        </>}
      </div>
    </main>
    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false) }}><form className="medicine-modal" onSubmit={addMedicine}>
      <div className="modal-heading"><div><span className="section-eyebrow">{t('INVENTORY')}</span><h2>{t('Add a medicine')}</h2></div><button type="button" className="icon-button" onClick={() => setModal(false)} aria-label={t('Close')}><Icon name="close" /></button></div>
      <label>{t('Medicine name')}<div className="medicine-name-voice-control"><input autoFocus required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder={translateTemplate(t, 'e.g. {medicine}', { medicine: 'Paracetamol 500mg' })} /><VoiceInputButton lang={language} purpose="medicine name" onTranscript={(value) => setForm((current) => ({ ...current, name: value }))} /></div></label>
      <div className="form-row"><label>{t('Brand')}<input value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} placeholder={t('Brand name')} /></label><label>{t('Company')}<input value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} placeholder={t('Manufacturer')} /></label></div>
      <div className="form-row"><label>{t('Category')}<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{['Pain relief', 'Antibiotic', 'Vitamin', 'Allergy', 'Diabetes', 'Other'].map((value) => <option key={value} value={value}>{t(value)}</option>)}</select></label><label>{t('Units in stock')}<input type="number" min="0" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} placeholder="0" /></label></div>
      <div className="form-row"><label>{t('Batch number')}<input maxLength="100" value={form.batchNumber} onChange={(event) => setForm({ ...form, batchNumber: event.target.value })} /></label><label>{t('Batch expiry date')}<input type="date" value={form.batchExpiryDate} onChange={(event) => setForm({ ...form, batchExpiryDate: event.target.value })} /></label></div>
      {authRole === 'owner' && <label>Product storage handling<select value={form.storageType} onChange={(event) => setForm({ ...form, storageType: event.target.value })}><option value="">Not recorded</option><option value="AMBIENT">Ambient</option><option value="COLD_CHAIN">Cold chain · insulated handling required</option></select><small>Use the manufacturer label or verified product records. This does not verify store packaging, temperature, or delivery capability.</small></label>}
      <label>{t('Unit price')}<input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="₹ 0.00" /></label>
      {authRole === 'owner' && <><label className="privacy-consent"><input type="checkbox" checked={Boolean(form.publicListed)} onChange={(event) => setForm({ ...form, publicListed: event.target.checked })} /><span>{t('List this medicine in the customer catalog when the public storefront is enabled.')}</span></label><label className="privacy-consent"><input type="checkbox" checked={Boolean(form.prescriptionRequired)} onChange={(event) => setForm({ ...form, prescriptionRequired: event.target.checked })} /><span>{t('Prescription required. Only synthetic testing may simulate review; production dispensing remains disabled.')}</span></label></>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(false)}>{t('Cancel')}</button><button type="submit" className="primary-button"><Icon name="plus" size={16} /> {t('Add to inventory')}</button></div>
    </form></div>}
    {labelInfoMedicine && <MedicineLabelInformationDialog medicine={labelInfoMedicine} isDemoMode={isDevAuthUser(authUser)} onClose={() => setLabelInfoMedicine(null)} onSave={saveMedicineLabelInformation} />}
    {detailView && <DetailDialog detail={detailView} onClose={() => setDetailView(null)} onNavigate={(page) => {
      if (page === 'Out of stock') {
        setQuery('')
        setCategory('All categories')
      }
      navigateToSection(page)
    }} />}
    {transactionModal && <TransactionDialog type={transactionModal.type} medicines={medicines} initialCompany={selectedSupplier} initialMedicineId={transactionModal.medicineId} privacySettings={privacySettings} allowCustomerDetails={authRole === 'owner'} allowPrescriptionSales={authRole === 'owner'} onClose={() => setTransactionModal(null)} onOpenPrivacySettings={() => { setTransactionModal(null); navigateToSection('Privacy & data') }} onSave={saveTransaction} />}
    {tourOpen && <TourDialog step={tourStep} steps={availableTourSteps} onMove={moveTour} onClose={() => setTourOpen(false)} />}
    {pageGuideOpen && <PageGuideDialog page={active} onClose={() => setPageGuideOpen(false)} />}
    {receiptPreview && <ReceiptPreviewDialog
      record={receiptPreview}
      storeName={storeName}
      settings={receiptSettings}
      settingsError={receiptSettingsError}
      settingsLoading={receiptSettingsLoading}
      upiVpa={receiptVpa}
      onUpiVpaChange={setReceiptVpa}
      onClose={() => setReceiptPreview(null)}
      onPrint={printReceiptPreview}
    />}
    {printRecord && <PrintableBill record={printRecord} />}
    {notice && <div className="toast"><span className="toast-check"><Icon name="check" size={15} /></span>{notice}</div>}
  </div>
}

function PageHeading({ eyebrow, title, description, action }) {
  const { t } = useLocalization()
  return <div className="page-heading"><div><div className="section-eyebrow">{typeof eyebrow === 'string' ? t(eyebrow) : eyebrow}</div><h1>{typeof title === 'string' ? t(title) : title}</h1><p>{typeof description === 'string' ? t(description) : description}</p></div>{action}</div>
}

function Overview({ medicines, sales, stockCount, lowStock, outOfStock, orderCount, setActive, onNewSale, canRecordSale, isStaff }) {
  const { language, t } = useLocalization()
  const saleableCount = medicines.filter((medicine) => medicine.stock > 0 && (!isStaff || !medicine.prescription_required)).length
  const [salesRange, setSalesRange] = useState('7d')
  const now = new Date()
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const todayKey = getLocalDateKey(today)
  const rangeLabels = { '7d': 'Last 7 days', '1m': 'Last 1 month', '12m': 'Last 12 months' }
  const rangeOptions = [
    { value: '7d', label: rangeLabels['7d'], description: 'Daily totals for the past week' },
    { value: '1m', label: rangeLabels['1m'], description: 'Weekly totals for the past month' },
    { value: '12m', label: rangeLabels['12m'], description: 'Monthly totals for the past year' },
  ]
  const rangeStart = new Date(today)
  if (salesRange === '7d') rangeStart.setDate(rangeStart.getDate() - 6)
  else if (salesRange === '1m') rangeStart.setDate(rangeStart.getDate() - 29)
  else {
    rangeStart.setDate(1)
    rangeStart.setMonth(rangeStart.getMonth() - 11)
  }
  const rangeEnd = new Date(today)
  rangeEnd.setDate(rangeEnd.getDate() + 1)
  const rangeSales = sales.map((sale) => {
    const date = new Date(sale.createdAt || sale.date)
    return { date, amount: Number(sale.amount || 0) }
  }).filter((sale) => !Number.isNaN(sale.date.getTime()) && sale.date >= rangeStart && sale.date < rangeEnd)
  const bucketCount = salesRange === '7d' ? 7 : salesRange === '1m' ? 5 : 12
  const chartBuckets = Array.from({ length: bucketCount }, (_, index) => {
    const date = new Date(rangeStart)
    if (salesRange === '7d') date.setDate(rangeStart.getDate() + index)
    else if (salesRange === '1m') date.setDate(rangeStart.getDate() + index * 7)
    else date.setMonth(rangeStart.getMonth() + index)
    const amount = rangeSales.reduce((sum, sale) => {
      const bucketIndex = salesRange === '7d'
        ? Math.floor((sale.date - rangeStart) / 86_400_000)
        : salesRange === '1m'
          ? Math.floor((sale.date - rangeStart) / (7 * 86_400_000))
          : (sale.date.getFullYear() - rangeStart.getFullYear()) * 12 + sale.date.getMonth() - rangeStart.getMonth()
      return bucketIndex === index ? sum + sale.amount : sum
    }, 0)
    return { date, amount }
  })
  const chartValues = chartBuckets.map((bucket) => bucket.amount)
  const chartMax = Math.max(1, ...chartValues)
  const todaySales = sales.filter((sale) => getLocalDateKey(sale.createdAt || sale.date) === todayKey).reduce((sum, sale) => sum + Number(sale.amount || 0), 0)
  const rangeTotal = rangeSales.reduce((sum, sale) => sum + sale.amount, 0)
  const bestMedicine = medicines.slice().sort((a, b) => b.sales - a.sales)[0]
  return <>
    <PageHeading eyebrow={now.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()} title={<>{t('A good day to')} <em>{t('take care.')}</em></>} description={isStaff ? 'Check current stock and record a sale. Financial history and customer details are restricted to the store owner.' : 'A clear view of your store activity.'} action={canRecordSale && <button className="primary-button" onClick={onNewSale} disabled={!saleableCount}><Icon name="plus" size={16} /> {t('Record a sale')}</button>} />
    <div className="stats-grid" data-tour-target="Overview">
      {isStaff ? <>
        <StatCard label="Medicines listed" value={medicines.length.toLocaleString(language)} change="In this store" caption="select to search stock" icon="box" tone="mint" onClick={() => setActive('Inventory')} />
        <StatCard label="Units in stock" value={stockCount.toLocaleString(language)} change="Across listed medicines" caption="select to review inventory" icon="box" tone="blue" onClick={() => setActive('Inventory')} />
        <StatCard label="Needs attention" value={String(lowStock.length + outOfStock.length).padStart(2, '0')} change={translateTemplate(t, '{count} out of stock', { count: outOfStock.length })} caption="select to review stock" icon="alert" tone="peach" onClick={() => setActive('Out of stock')} />
        {canRecordSale && <StatCard label="Sale entry" value={t('Ready')} change="Current sales only" caption="select to record a sale" icon="trend" tone="lavender" onClick={() => setActive('Sales')} />}
      </> : <>
        <StatCard label="Today's sales" value={money(todaySales)} change="Recorded today" caption={translateTemplate(t, '{count} sales', { count: sales.filter((sale) => getLocalDateKey(sale.createdAt || sale.date) === todayKey).length })} icon="trend" tone="mint" onClick={() => setActive('Sales')} />
        <StatCard label="Items in stock" value={stockCount.toLocaleString(language)} change={translateTemplate(t, '{count} medicines', { count: medicines.length })} caption="across all categories" icon="box" tone="blue" onClick={() => setActive('Inventory')} />
        <StatCard label="Needs attention" value={String(lowStock.length + outOfStock.length).padStart(2, '0')} change={translateTemplate(t, '{count} out of stock', { count: outOfStock.length })} caption="restock when you can" icon="alert" tone="peach" onClick={() => setActive('Out of stock')} />
        <StatCard label="Online orders" value={String(orderCount).padStart(2, '0')} change="Connected provider data" caption="no channel connected" icon="globe" tone="lavender" onClick={() => setActive('Online orders')} />
      </>}
    </div>
    <div className={`overview-grid ${isStaff ? 'overview-grid-staff' : ''}`}>
      {!isStaff && <section className="panel sales-panel">
        <div className="panel-heading"><div><span className="panel-kicker">{t('A LITTLE PERSPECTIVE')}</span><h2>{t('Sales at a glance')}</h2></div><FilterSelect label={t('Filter dashboard sales by date range')} value={salesRange} options={rangeOptions.map((option) => ({ ...option, label: t(option.label), description: t(option.description) }))} onChange={setSalesRange} className="sales-range-filter" /></div>
        <div className="sales-total"><strong>{money(rangeTotal)}</strong><small>{t('recorded {range}').replace('{range}', t(rangeLabels[salesRange].toLowerCase()))}</small></div>
        <div className="chart-area"><div className="chart-y-labels"><span>{money(chartMax)}</span><span>{money(Math.round(chartMax * .66))}</span><span>{money(Math.round(chartMax * .33))}</span><span>₹0</span></div><div className="chart-bars">{chartBuckets.map(({ date, amount }, index) => <div className="chart-column" key={index}><div className="chart-bar-wrap"><div className={`chart-bar ${salesRange === '7d' && getLocalDateKey(date) === todayKey ? 'chart-bar-highlight' : ''}`} style={{ height: `${amount ? amount / chartMax * 100 : 0}%` }}><span className="bar-tooltip">{money(amount)}</span></div></div><span className="chart-day">{salesRange === '7d' ? formatLocalizedDate(date, language, { weekday: 'short' }) : salesRange === '1m' ? translateTemplate(t, 'Week {number}', { number: index + 1 }) : formatLocalizedDate(date, language, { month: 'short' })}</span></div>)}</div></div>
        <div className="chart-footer"><span><i className="legend-dot"></i> {t(rangeLabels[salesRange])}</span><button className="text-button" onClick={() => setActive('Reports')}>{t('View reports')} <Icon name="arrow" size={14} /></button></div>
      </section>}
      <section className="panel attention-panel">
        <div className="panel-heading"><div><span className="panel-kicker">{t('A FRIENDLY REMINDER')}</span><h2>{t('Stock to look at')}</h2></div><button className="more-button" onClick={() => setActive('Out of stock')}>{t('See all')} <Icon name="arrow" size={14} /></button></div>
        <div className="attention-summary"><div className="attention-counter">{outOfStock.length + lowStock.length}<span>{t('items')}</span></div><div className="attention-summary-copy"><strong>{t(outOfStock.length + lowStock.length ? 'Some shelves need a look.' : 'Your stock looks good.')}</strong><span>{t('Based on quantities currently saved.')}</span></div></div>
        <div className="attention-list">{[...outOfStock, ...lowStock].slice(0, 3).map((item) => <div className="attention-row" key={item.id}><MedicineProductImage medicineId={item.id} name={item.name} imageUrl={item.image_url} imageAvailable={item.image_available} variant="compact" /><div className="attention-medicine"><strong>{item.name}</strong><span>{item.brand} · {item.company}</span></div><span className={`stock-badge ${item.stock === 0 ? 'stock-zero' : 'stock-low'}`}>{item.stock === 0 ? t('Out of stock') : translateTemplate(t, '{count} left', { count: item.stock })}</span></div>)}</div>
        <button className="restock-button" onClick={() => setActive('Out of stock')}>{t('Review stock list')} <Icon name="arrow" size={15} /></button>
      </section>
    </div>
    {!isStaff && <StoreDemandForecast />}
    {isStaff ? <div className="lower-grid">
      <section className="panel best-panel staff-lookup-card"><div className="panel-heading"><div><span className="panel-kicker">{t('STOCK LOOKUP')}</span><h2>{t('Find a medicine')}</h2></div><span className="stat-icon icon-mint"><Icon name="search" size={17} /></span></div><p>{t('Search the store inventory to check current stock and the listed customer price.')}</p><button className="secondary-button" onClick={() => setActive('Inventory')}>{t('Search medicine stock')} <Icon name="arrow" size={14} /></button></section>
    </div> : <div className="lower-grid">
      <section className="panel best-panel"><div className="panel-heading"><div><span className="panel-kicker">{t('YOUR INVENTORY')}</span><h2>{t('Top sellers')}</h2></div><button className="more-button" onClick={() => setActive('Inventory')}>{t('Inventory')} <Icon name="arrow" size={14} /></button></div>{medicines.slice().sort((a, b) => b.sales - a.sales).slice(0, 3).map((item, index) => <div className="best-row" key={item.id}><span className="rank-number">0{index + 1}</span><MedicineProductImage medicineId={item.id} name={item.name} imageUrl={item.image_url} imageAvailable={item.image_available} variant="compact" /><div className="best-name"><strong>{item.name}</strong><span>{item.brand} · {item.category}</span></div><div className="best-sales"><strong>{item.sales}</strong><span>{t('units sold')}</span></div><span className="mini-trend">↗</span></div>)}{!medicines.length && <div className="empty-state"><strong>{t('No inventory yet')}</strong><p>{t('Add medicines to start tracking stock.')}</p></div>}</section>
      <section className="insight-card"><div className="insight-glow"></div><span className="insight-label"><Icon name="spark" size={14} /> {t('STORE INSIGHTS')}</span><h2>{bestMedicine ? <>{t('A small insight,')}<br /><em>{t('from your data.')}</em></> : <>{t('Start with')}<br /><em>{t('your store data.')}</em></>}</h2><p>{bestMedicine ? translateTemplate(t, '{medicine} is currently your top seller with {count} units sold.', { medicine: bestMedicine.name, count: bestMedicine.sales }) : t('Add inventory and record sales to see useful operational summaries here.')}</p><button className="insight-link" onClick={() => setActive('AI insights')}>{t('Explore your insights')} <Icon name="arrow" size={15} /></button><div className="insight-decoration">✳</div></section>
    </div>}
    <div className="overview-footnote"><span><i className="live-dot"></i> {t('Your workspace is up to date')}</span><span>{t('Figures are calculated from your saved records.')}</span></div>
  </>
}

function StatCard({ label, value, change, caption, icon, tone, onClick, selected }) {
  const { t } = useLocalization()
  const Card = onClick ? 'button' : 'div'
  return <Card className={`stat-card ${onClick ? 'stat-card-button' : ''} ${selected ? 'stat-card-selected' : ''}`} onClick={onClick} type={onClick ? 'button' : undefined} aria-label={onClick ? `${t(label)}: ${value}. ${t(caption)}` : undefined} aria-pressed={selected === undefined ? undefined : selected}><div className="stat-top"><span>{t(label)}</span><span className={`stat-icon icon-${tone}`}><Icon name={icon} size={17} /></span></div><div className="stat-value">{value}</div><div className="stat-bottom"><span className="stat-change">{t(change)}</span><span>{t(caption)}</span></div></Card>
}

function MedicineThumb({ tone = 'mint', icon = 'pill' }) {
  return <span className={`medicine-thumb thumb-${tone}`}><Icon name={icon} size={17} /></span>
}

function MedicinePhotoUpload({ medicine, onUpload, onRemove }) {
  const { t } = useLocalization()
  const inputId = useId()
  return <div className="medicine-photo-controls">
    <label className="medicine-photo-upload" htmlFor={inputId}>
      {t(medicine.image_available ? 'Replace pack photo' : 'Add pack photo')}
      <input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          if (file) void onUpload(medicine.id, file)
          event.currentTarget.value = ''
        }}
      />
    </label>
    {medicine.image_available && <button className="medicine-photo-remove" type="button" onClick={() => void onRemove(medicine.id)}>{t('Remove photo')}</button>}
  </div>
}

function StaffSales({ medicines, canViewInventory, onRecord, onSearchInventory, onViewOutOfStock }) {
  const { language, t } = useLocalization()
  const availableCount = medicines.filter((medicine) => medicine.stock > 0 && !medicine.prescription_required).length
  const outOfStockCount = medicines.filter((medicine) => medicine.stock === 0).length
  return <>
    <PageHeading eyebrow="SALES ENTRY" title="Record a sale." description="Search current stock and record the sale in progress. Past bills, purchase costs, and customer details are restricted to the store owner." action={<button className="primary-button" onClick={onRecord} disabled={!availableCount}><Icon name="plus" size={16} /> {t('New sale')}</button>} />
    <div className="stats-grid" data-tour-target="Sales">
      <StatCard label={canViewInventory ? 'Available medicines' : 'Sellable medicines'} value={availableCount.toLocaleString(language)} change="Currently in stock" caption={canViewInventory ? 'select to search inventory' : 'select to start a sale'} icon="box" tone="mint" onClick={canViewInventory ? onSearchInventory : onRecord} />
      {canViewInventory && <StatCard label="Out of stock" value={outOfStockCount.toLocaleString(language)} change="Not available to sell" caption="select to review stock" icon="alert" tone="peach" onClick={onViewOutOfStock} />}
    </div>
    <section className="panel staff-sales-note"><strong>{t('Transaction history is owner-only.')}</strong><p>{t('After saving, this page will not show past bill amounts or customer information. The store owner can review historical records.')}</p></section>
  </>
}

function Inventory({ medicines, allMedicines = medicines, query, setQuery, onSearch, category, setCategory, sort, setSort, isOut, isDemoMode, onAdd, onDelete, onTogglePublic, onUploadImage, onRemoveImage, onEditLabelInformation, canManageInventory, canManagePublic }) {
  const { language, t } = useLocalization()
  const categories = ['All categories', 'Pain relief', 'Antibiotic', 'Vitamin', 'Allergy', 'Diabetes', 'Other']
  const categoryOptions = categories.map((value) => {
    const count = value === 'All categories'
      ? medicines.length
      : medicines.filter((item) => item.category === value).length
    return { value, label: t(value), description: translateTemplate(t, count === 1 ? '{count} medicine shown' : '{count} medicines shown', { count }) }
  })
  const mostAtRiskCategory = categories.slice(1)
    .map((value) => ({
      value,
      count: medicines.filter((item) => item.category === value && item.stock <= 20).length,
    }))
    .filter((item) => item.count > 0)
    .sort((left, right) => right.count - left.count)[0]
  const categorySuggestion = mostAtRiskCategory && {
    value: mostAtRiskCategory.value,
    label: translateTemplate(t, 'Review {category}', { category: t(mostAtRiskCategory.value) }),
    description: translateTemplate(t, mostAtRiskCategory.count === 1 ? '{count} medicine at 20 units or less' : '{count} medicines at 20 units or less', { count: mostAtRiskCategory.count }),
  }
  const sortOptions = [
    ...(canManageInventory ? [{ value: 'sales', label: t('Best selling'), description: t('Highest recorded sales first') }] : []),
    { value: 'name', label: t('Name A–Z'), description: t('Sort alphabetically by medicine name') },
    { value: 'stock', label: t('Lowest stock'), description: t('Show the fewest units first') },
  ]
  const inventorySuggestions = [...new Set(allMedicines.flatMap((item) => [item.name, item.generic, item.brand, item.company].filter(Boolean)))].slice(0, 100)
  return <>
    <PageHeading eyebrow={isOut ? 'INVENTORY · RESTOCKING' : 'YOUR SHELVES, AT A GLANCE'} title={isOut ? 'Out of stock' : 'Medicine inventory'} description={isOut ? 'A list of essentials that could use a restock.' : canManageInventory ? 'Search and manage your medicine catalog, quantities, listed prices, and product photos.' : 'Search medicines and check current stock and listed customer prices.'} action={canManageInventory && <button className="primary-button" onClick={onAdd}><Icon name="plus" size={16} /> {t('Add medicine')}</button>} />
    <div className="inventory-summary"><div><span className="inventory-summary-icon"><Icon name="box" size={18} /></span><strong>{medicines.length}</strong><span>{t(isOut ? 'medicines to restock' : 'medicines shown')}</span></div><span className="summary-separator"></span><div><span className="inventory-summary-icon summary-attention"><Icon name="alert" size={18} /></span><strong>{medicines.filter((item) => item.stock <= 20).length}</strong><span>{t('Needs attention')}</span></div><span className="inventory-updated"><i className="live-dot"></i> {t('Updated just now')}</span></div>
    <section className="panel inventory-panel">
      <div className="inventory-toolbar" data-tour-target={isOut ? 'Out of stock' : 'Inventory'}>
        <form className="search-field inventory-search" onSubmit={(event) => { event.preventDefault(); onSearch() }}>
          <span className="inventory-search-input"><Icon name="search" size={17} /><input list="inventory-medicine-suggestions" value={query} onChange={(event) => { setQuery(event.target.value); onSearch(event.target.value) }} aria-label={t('Search store medicines')} placeholder={t('Search store medicines')} /><datalist id="inventory-medicine-suggestions">{inventorySuggestions.map((suggestion) => <option value={suggestion} key={suggestion} />)}</datalist></span>
          <button type="submit" className="search-submit-button">{t('Search')}</button>
        </form>
        <div className="toolbar-filters">
          <div className="filter-control"><Icon name="filter" size={16} /><FilterSelect label={t('Filter medicines by category')} value={category} options={categoryOptions} onChange={setCategory} suggestion={categorySuggestion} /></div>
          <div className="sort-control"><span>{t('Sort by')}</span><FilterSelect label={t('Sort medicines')} value={canManageInventory ? sort : sort === 'stock' ? 'stock' : 'name'} options={sortOptions} onChange={setSort} suggestion={{ value: 'stock', label: t('Review lowest stock'), description: t('Prioritize medicines with fewer units') }} /></div>
        </div>
      </div>
      {canManagePublic && <p className="medicine-photo-policy-note">{t('Only upload a clear photo of the exact product packaging that you own or are licensed to use. Photos on listed products are publicly visible; do not include customer details or prescription labels.')}</p>}
      <div className="table-scroll"><table className="data-table"><thead><tr><th>{t('Medicine inventory')}</th><th>{t('Company / Brand')}</th><th>{t('Category')}</th><th>{t('In stock')}</th><th>{t('Unit price')}</th>{canManageInventory && <th>{t('Sales')}</th>}<th>{t('Expiry')}</th><th>{t('Medicine information')}</th>{canManagePublic && <th>{t('Public listing')}</th>}{canManageInventory && <th></th>}</tr></thead><tbody>{medicines.map((item) => <tr key={item.id}><td><div className="medicine-cell"><MedicineProductImage medicineId={item.id} name={item.name} imageUrl={item.image_url} imageAvailable={item.image_available} variant="compact" /><div className="medicine-cell-copy"><strong>{item.name}</strong><span>{item.generic}</span>{canManagePublic && (item.public_listed ? <MedicinePhotoUpload medicine={item} onUpload={onUploadImage} onRemove={onRemoveImage} /> : <small className="product-photo-hint">{t('List this medicine to add a public pack photo.')}</small>)}</div></div></td><td><div className="company-cell"><strong>{item.company}</strong><span>{item.brand}</span></div></td><td><span className="category-chip">{t(item.category)}</span></td><td><span className={`stock-value ${item.stock === 0 ? 'stock-text-zero' : item.stock <= 20 ? 'stock-text-low' : ''}`}><i></i>{item.stock === 0 ? t('Out of stock') : translateTemplate(t, '{count} units', { count: item.stock })}</span></td><td className="price-cell">{money(item.price)}</td>{canManageInventory && <td><span className="sales-count">{item.sales} <small>{t('units')}</small></span></td>}<td className="expiry-cell">{item.expiry}</td><td className="medicine-info-cell"><div className="medicine-info-actions"><MedicineLabelInformation information={item.label_information} medicineName={item.name} />{canManageInventory && <button className="text-button" type="button" onClick={() => onEditLabelInformation(item)}>{isDemoMode ? t('Preview info workflow') : item.label_information ? t('Review / edit') : t('Add verified info')}</button>}</div></td>{canManagePublic && <td><label className="public-listing-control"><input type="checkbox" checked={Boolean(item.public_listed)} onChange={(event) => onTogglePublic(item.id, event.target.checked)} aria-label={`${t('Public listing')}: ${item.public_listed ? t('Listed') : t('List')} — ${item.name}`} />{item.public_listed ? t('Listed') : t('List')}</label></td>}{canManageInventory && <td><button className="row-delete" title={t('Remove medicine')} aria-label={`${t('Remove medicine')}: ${item.name}`} onClick={() => onDelete(item.id)}><Icon name="close" size={16} /></button></td>}</tr>)}</tbody></table>
      {medicines.length === 0 && <div className="empty-state"><span className="empty-icon"><Icon name="search" size={22} /></span><strong>{t('No medicines found')}</strong><p>{t('Try changing your search or category filter.')}</p></div>}</div>
      {canManageInventory && <div className="table-scroll responsive-table-wrap">
        <h3>{t('Exact batch & expiry details')}</h3>
        <table className="data-table responsive-health-table">
          <thead><tr><th>{t('Medicine & strength')}</th><th>{t('Stock')}</th><th>{t('Batch number')}</th><th>{t('Batch expiry date')}</th></tr></thead>
          <tbody>{medicines.map((item) => <tr key={`batch-${item.id}`}>
            <td><div className="company-cell"><strong>{item.name}</strong><span>{item.strength || t('Strength not recorded')}</span></div></td>
            <td>{item.stock}</td>
            <td>{item.batch_number || t('Batch not recorded')}</td>
            <td><span className="status-pill">{item.batch_expiry_date || t('Expiry not recorded')}</span></td>
          </tr>)}</tbody>
        </table>
      </div>}
      <div className="table-footer"><span>{t('Showing')} <strong>{medicines.length}</strong> {t('medicines')}</span><span>{canManageInventory ? t('Sales ranked by units sold') : t('Select a medicine to record its current sale')}</span></div>
    </section>
  </>
}

function MedicineLabelInformationDialog({ medicine, isDemoMode, onClose, onSave }) {
  const { t } = useLocalization()
  const information = medicine.label_information || {}
  const searchQuery = `${medicine.name} ${medicine.brand || ''} ${medicine.company || ''} official manufacturer package insert`.trim()
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`

  function submit(event) {
    event.preventDefault()
    if (isDemoMode) return
    const data = new FormData(event.currentTarget)
    void onSave(medicine, {
      uses: data.get('uses').toString().trim(),
      precautions: data.get('precautions').toString().trim(),
      side_effects: data.get('side_effects').toString().trim(),
      source_title: data.get('source_title').toString().trim(),
      source_url: data.get('source_url').toString().trim(),
      reviewer_name: data.get('reviewer_name').toString().trim(),
      pharmacist_review_confirmed: data.get('pharmacist_review_confirmed') === 'on',
    })
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <form className="medicine-modal label-information-editor" onSubmit={submit}>
      <div className="modal-heading"><div><span className="section-eyebrow">{t('MANUFACTURER LABEL')}</span><h2>{medicine.name}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t('Close')}><Icon name="close" /></button></div>
      <p className="detail-note">{t('Find the official manufacturer package insert, verify the exact product and source, then summarize only its uses, precautions, and possible side effects. Do not enter dose, duration, or treatment instructions; this form does not fetch or generate medical content.')}</p>
      {isDemoMode
        ? <p className="demo-label-info-warning" role="note">{t('This workspace contains synthetic medicines. Do not add or publish medical information for demo records.')}</p>
        : <a className="secondary-button label-search-link" href={searchUrl} target="_blank" rel="noopener noreferrer">{t('Search web for package insert')} <Icon name="arrow" size={14} /></a>}
      <label>{t('Uses stated in the label')}<textarea name="uses" required maxLength="3000" defaultValue={information.uses || ''} /></label>
      <label>{t('Precautions')}<textarea name="precautions" required maxLength="3000" defaultValue={information.precautions || ''} /></label>
      <label>{t('Possible side effects')}<textarea name="side_effects" required maxLength="3000" defaultValue={information.side_effects || ''} /></label>
      <label>{t('Manufacturer insert title')}<input name="source_title" required maxLength="200" defaultValue={information.source_title || ''} /></label>
      <label>{t('Official manufacturer insert URL')}<input name="source_url" type="url" pattern="https://.*" required maxLength="2048" placeholder="https://manufacturer.example/leaflet.pdf" defaultValue={information.source_url || ''} /></label>
      <label>{t('Responsible pharmacist name')}<input name="reviewer_name" required maxLength="120" defaultValue={information.reviewer_name || ''} /></label>
      <label className="privacy-consent"><input name="pharmacist_review_confirmed" type="checkbox" required /><span>{t('I am the responsible pharmacist and have verified this summary against the official manufacturer insert for this exact product. The app does not verify my credentials.')}</span></label>
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{t('Cancel')}</button><button type="submit" className="primary-button" disabled={isDemoMode}>{t('Save reviewed information')}</button></div>
    </form>
  </div>
}

function Transactions({ kind, records = [], onRecord }) {
  const { language, t } = useLocalization()
  const isSales = kind === 'Sales'
  const recordsPanelRef = useRef(null)
  const focusRecords = () => recordsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const recordedAmount = records.reduce((sum, record) => sum + Number(record.amount || 0), 0)
  const recordedUnits = records.reduce((sum, record) => sum + Number(record.quantity || 0), 0)
  return <>
    <PageHeading eyebrow={isSales ? 'THE MOMENTS THAT MATTER' : 'KEEPING YOUR SHELVES READY'} title={isSales ? 'Sales, thoughtfully tracked.' : 'Purchases & suppliers.'} description={isSales ? 'A clear picture of what your customers are taking home.' : 'Stay on top of incoming stock and supplier orders.'} action={<button className="primary-button" onClick={onRecord}><Icon name="plus" size={16} /> {t(isSales ? 'Record a sale' : 'Record a received purchase')}</button>} />
    <div className="stats-grid transaction-stats"><StatCard label={isSales ? 'Recorded sales' : 'Recorded purchases'} value={money(recordedAmount)} change={translateTemplate(t, '{count} saved records', { count: records.length })} caption={translateTemplate(t, '{count} units · select to review', { count: recordedUnits })} icon={isSales ? 'trend' : 'cart'} tone="mint" onClick={focusRecords} /><StatCard label={isSales ? 'Recorded bills' : 'Purchase records'} value={String(records.length).padStart(2, '0')} change="Saved to your store" caption={translateTemplate(t, '{kind} · select to review', { kind: t(isSales ? 'customer sales' : 'received purchases') })} icon="bookmark" tone="blue" onClick={focusRecords} /><StatCard label={isSales ? 'Average recorded bill' : 'Units purchased'} value={isSales ? money(records.length ? Math.round(recordedAmount / records.length) : 0) : recordedUnits.toLocaleString(language)} change={isSales ? 'Per recorded sale' : 'Across saved records'} caption={translateTemplate(t, '{kind} · select to review', { kind: t(isSales ? 'based on saved sales' : 'items received') })} icon="box" tone="lavender" onClick={focusRecords} /><StatCard label="Saved records" value={records.length.toLocaleString(language)} change="Private store data" caption="select to review this account" icon="users" tone="peach" onClick={focusRecords} /></div>
    <section ref={recordsPanelRef} className="panel transaction-panel"><div className="panel-heading" data-tour-target={kind}><div><span className="panel-kicker">{t('A LITTLE HISTORY')}</span><h2>{t(isSales ? 'Recent sales' : 'Recent purchases')}</h2></div><span className="channel-tag">{translateTemplate(t, '{count} saved', { count: records.length })}</span></div>
      {records.length ? <table className="data-table"><thead><tr><th>{t(isSales ? 'BILL / CUSTOMER' : 'ORDER / SUPPLIER')}</th><th>{t('ITEMS')}</th><th>{t('DATE & TIME')}</th><th>{t('PAYMENT')}</th><th>{t('AMOUNT')}</th><th>{t('STATUS')}</th></tr></thead><tbody>{records.map((record) => <tr key={record.id}><td><div className="company-cell"><strong>{record.reference}</strong><span>{isSales ? (record.customer || t('Walk-in customer')) : record.company}</span></div></td><td>{record.quantity} × {record.medicine}</td><td className="expiry-cell">{record.date}</td><td><span className="category-chip">{t(record.payment)}</span></td><td className="price-cell">{money(record.amount)}</td><td><span className="status-pill status-done">{t(record.status)}</span></td></tr>)}</tbody></table> : <div className="empty-state"><span className="empty-icon"><Icon name={isSales ? 'receipt' : 'cart'} size={22} /></span><strong>{t('No saved records yet')}</strong><p>{t('Records you enter for this store will appear here.')}</p></div>}
      {!isSales && records.some((record) => record.batch_number || record.batch_expiry_date) && <div className="table-scroll responsive-table-wrap">
        <h3>{t('Received purchase batches')}</h3>
        <table className="data-table responsive-health-table">
          <thead><tr><th>{t('Purchase')}</th><th>{t('Medicine')}</th><th>{t('Quantity received')}</th><th>{t('Batch number')}</th><th>{t('Batch expiry date')}</th></tr></thead>
          <tbody>{records.filter((record) => record.batch_number || record.batch_expiry_date).map((record) => <tr key={`purchase-batch-${record.id}`}>
            <td>{record.reference}</td><td>{record.medicine}</td><td>{record.quantity}</td>
            <td>{record.batch_number || t('Batch not recorded')}</td><td>{record.batch_expiry_date || t('Expiry not recorded')}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
    <div className="footnote-card"><span className="footnote-icon"><Icon name="spark" size={17} /></span><p><strong>{t(isSales ? 'Every visit is a relationship.' : 'A little planning goes a long way.')}</strong><br />{t(isSales ? 'Saved sales update stock and units sold. Only enter customer details that are necessary for your store.' : 'Received purchases update on-hand stock and are saved to your store account.')}</p></div>
  </>
}

function Bills({ sales, purchases, onPrintBill, onRecordSale, onRecordPurchase }) {
  const { language, t } = useLocalization()
  const [view, setView] = useState('sales')
  const isSales = view === 'sales'
  const records = (isSales ? sales : purchases).slice().sort((a, b) => Date.parse(b.createdAt || b.date) - Date.parse(a.createdAt || a.date))
  const salesTotal = sales.reduce((sum, record) => sum + Number(record.amount || 0), 0)
  const purchasesTotal = purchases.reduce((sum, record) => sum + Number(record.amount || 0), 0)
  const recordAction = isSales ? onRecordSale : onRecordPurchase

  return <>
    <PageHeading eyebrow="YOUR STORE’S FINANCIAL RECORDS" title="Bills & transaction history." description="Print a customer-ready receipt or review sales and received purchases saved to your store account." action={<button className="primary-button" onClick={recordAction}><Icon name="plus" size={16} /> {t(isSales ? 'Record a sale' : 'Record a purchase')}</button>} />
    <div className="stats-grid bills-stats">
      <KpiStatCard label="Sales bills" value={sales.length.toLocaleString(language)} delta="Saved" deltaTone="safe" caption={translateTemplate(t, '{amount} · select to view', { amount: money(salesTotal) })} onClick={() => setView('sales')} />
      <KpiStatCard label="Purchase records" value={purchases.length.toLocaleString(language)} delta="Received" deltaTone="safe" caption={translateTemplate(t, '{amount} · select to view', { amount: money(purchasesTotal) })} onClick={() => setView('purchases')} />
      <KpiStatCard label="Sales total" value={money(salesTotal)} delta="Saved" deltaTone="safe" caption={translateTemplate(t, '{count} units sold · select to view', { count: sales.reduce((sum, record) => sum + Number(record.quantity || 0), 0).toLocaleString(language) })} onClick={() => setView('sales')} />
      <KpiStatCard label="Purchases total" value={money(purchasesTotal)} delta="Received" deltaTone="safe" caption={translateTemplate(t, '{count} units received · select to view', { count: purchases.reduce((sum, record) => sum + Number(record.quantity || 0), 0).toLocaleString(language) })} onClick={() => setView('purchases')} />
    </div>
    <section className="panel transaction-panel bills-panel">
      <div className="panel-heading bills-heading" data-tour-target="Bills">
        <div><span className="panel-kicker">{t('SAVED ON THIS DEVICE')}</span><h2>{t(isSales ? 'Customer sales bills' : 'Purchase history')}</h2></div>
        <ModernSubTabs
          label={t('Bill history type')}
          value={isSales ? 'sales' : 'purchases'}
          onChange={(nextView) => setView(nextView)}
          tabs={[
            { id: 'sales', label: t('Sales bills'), count: sales.length },
            { id: 'purchases', label: t('Purchases'), count: purchases.length },
          ]}
        />
      </div>
      {records.length ? <div className="bill-table-wrap"><table className="data-table bill-table"><thead><tr><th>{t(isSales ? 'BILL / CUSTOMER' : 'PURCHASE / SUPPLIER')}</th><th>{t('MEDICINE')}</th><th>{t('QTY')}</th><th>{t(isSales ? 'UNIT PRICE' : 'UNIT COST')}</th><th>{t('DATE & TIME')}</th><th>{t('AMOUNT')}</th>{isSales && <th></th>}</tr></thead><tbody>
        {records.map((record) => <tr key={record.id}><td><div className="company-cell"><strong>{record.reference}</strong><span>{isSales ? (record.customer || t('Walk-in customer')) : record.company}</span></div></td><td>{record.medicine}</td><td>{record.quantity}</td><td>{money(record.unitPrice)}</td><td className="expiry-cell">{record.date}</td><td className="price-cell">{money(record.amount)}</td>{isSales && <td><button type="button" className="text-button print-button" onClick={() => onPrintBill(record)}><Icon name="print" size={14} /> {t('Print')}</button></td>}</tr>)}
      </tbody></table></div> : <EmptyStatePanel
        title={t(isSales ? 'No sales bills yet' : 'No purchase records yet')}
        description={t(isSales ? 'Record a sale to create a customer bill you can print or save as PDF.' : 'Record a received purchase to start building your purchase history.')}
        actionLabel={t(isSales ? 'Record a sale' : 'Record a purchase')}
        onAction={recordAction}
      />}
    </section>
    <div className="footnote-card"><span className="footnote-icon"><Icon name="receipt" size={17} /></span><p><strong>{t('Clear records, ready when you need them.')}</strong><br />{t("Sales bills and purchase history are saved to your account. Use Print on a sales bill to print it or choose Save as PDF in your browser's print dialog.")}</p></div>
  </>
}

function makeUpiPaymentUri(record, storeName, vpa) {
  const amount = Number(record.amount)
  if (!Number.isFinite(amount) || amount <= 0) return ''
  const params = new URLSearchParams({
    pa: vpa,
    pn: storeName || 'Medical Store',
    am: amount.toFixed(2),
    cu: 'INR',
    tn: record.reference || 'Medicine purchase',
  })
  return `upi://pay?${params.toString()}`
}

function ReceiptPreviewDialog({ record, storeName, settings, settingsError, settingsLoading, upiVpa, onUpiVpaChange, onClose, onPrint }) {
  const validVpa = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,63}$/.test(upiVpa.trim())
  const upiUri = validVpa ? makeUpiPaymentUri(record, storeName, upiVpa.trim()) : ''
  return <div className="modal-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section className="receipt-preview-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-preview-title">
      <div className="receipt-preview-heading">
        <div><span className="section-eyebrow">COUNTER SALE</span><h2 id="receipt-preview-title">Receipt ready to print</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close receipt preview"><Icon name="close" /></button>
      </div>
      <dl className="receipt-preview-summary">
        <div><dt>Bill</dt><dd>{record.reference}</dd></div>
        <div><dt>Item</dt><dd>{record.medicine}</dd></div>
        <div><dt>Total</dt><dd className="tabular-nums">{money(record.amount)}</dd></div>
        <div><dt>Batch / expiry</dt><dd>{[record.batch_number, record.batch_expiry_date].filter(Boolean).join(' · ') || 'Not recorded'}</dd></div>
        <div><dt>GST slab</dt><dd>{record.gst_slab ? `${record.gst_slab}% · owner-entered` : 'Not recorded'}</dd></div>
      </dl>
      <dl className="receipt-preview-summary">
        <div><dt>Store DL No.</dt><dd>{[settings.form20_license_number, settings.form21_license_number].filter(Boolean).join(' / ') || 'Not recorded'}</dd></div>
        <div><dt>GSTIN</dt><dd>{settings.gstin || 'Not recorded'}</dd></div>
      </dl>
      <p className="receipt-preview-warning">Store licence/GSTIN and the selected slab are self-reported. POS does not capture tax-inclusive/exclusive price basis or CGST/SGST amounts, so this slip is not a GST tax invoice.</p>
      {settingsLoading && <p role="status">Loading private receipt settings…</p>}
      {settingsError && <p className="receipt-preview-warning" role="alert">Store receipt settings could not be loaded: {settingsError}</p>}
      <label className="receipt-upi-field">Optional store UPI ID for a direct payment QR
        <input value={upiVpa} onChange={(event) => onUpiVpaChange(event.target.value)} maxLength={128} placeholder="merchant@bank" autoComplete="off" />
      </label>
      {upiUri && <div className="receipt-upi-preview">
        <QRCodeSVG value={upiUri} size={112} title="Direct UPI payment instruction QR" />
        <p>Self-reported payment instructions only. Confirm the payee details before printing. The app does not collect or verify payment.</p>
      </div>}
      <div className="receipt-preview-actions">
        <button type="button" className="secondary-button" onClick={onClose}>Close</button>
        <button type="button" className="primary-button" onClick={onPrint} disabled={settingsLoading}><Icon name="print" size={16} /> Print 80mm Bill</button>
      </div>
    </section>
  </div>
}

function PrintableBill({ record }) {
  const { t } = useLocalization()
  const upiUri = record.upiVpa
    ? makeUpiPaymentUri(record, record.storeName, record.upiVpa)
    : ''
  return <article className="print-bill">
    <header className="print-bill-header"><Brand /><span>{t('SALES RECEIPT')}</span></header>
    <div className="print-bill-store"><h1>{record.storeName || t('Venkateswara Medical Store')}</h1><p>{t('Thank you for choosing us for your care.')}</p></div>
    <div className="print-bill-legal"><span>Store DL No.: {record.storeDlNumber || 'Not recorded'}</span><span>GSTIN: {record.storeGstin || 'Not recorded'}</span><span>Details are self-reported, not independently verified</span></div>
    <div className="print-bill-meta"><div><span>{t('Bill number')}</span><strong>{record.reference}</strong></div><div><span>{t('Date & time')}</span><strong>{record.date}</strong></div><div><span>{t('Customer')}</span><strong>{record.customer || t('Walk-in customer')}</strong></div>{record.phone && <div><span>{t('Phone')}</span><strong>{record.phone}</strong></div>}</div>
    <table><thead><tr><th>{t('Item')}</th><th>{t('Qty')}</th><th>{t('Unit price')}</th><th>{t('Amount')}</th></tr></thead><tbody><tr><td>{record.medicine}<small className="print-bill-batch">Batch: {record.batch_number || 'Not recorded'} · Exp: {record.batch_expiry_date || 'Not recorded'}</small></td><td>{record.quantity}</td><td>{money(record.unitPrice)}</td><td>{money(record.amount)}</td></tr></tbody></table>
    <div className="print-bill-tax"><span>GST slab: {record.gst_slab ? `${record.gst_slab}% · self-reported` : 'Not recorded'}</span><span>CGST: Not recorded</span><span>SGST: Not recorded</span></div>
    <div className="print-bill-total"><span>{t('Total')}</span><strong>{money(record.amount)}</strong></div>
    {upiUri && <div className="print-bill-upi"><QRCodeSVG value={upiUri} size={100} title="Direct UPI payment instruction QR" /><span>Scan to pay · confirm payee details before payment</span></div>}
    <footer>{t('Payment')}: {record.payment || t('Not specified')}<br />{t('Please retain this receipt for your records.')}<br />Tax basis and CGST/SGST amounts are unavailable; this is not a GST tax invoice.</footer>
  </article>
}

function Orders({ orders, onConnect, onSelectOrder }) {
  const { t } = useLocalization()
  const ordersPanelRef = useRef(null)
  const openOrders = () => {
    if (orders.length) ordersPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else onConnect()
  }
  return <>
    <PageHeading eyebrow="FROM YOUR ONLINE CHANNELS" title="Online orders." description="Review order data only after an authorized provider integration is connected." action={<button className="secondary-button" onClick={onConnect}><Icon name="link" size={16} /> {t('Connections')}</button>} />
    <div className="stats-grid"><StatCard label="Orders received" value={String(orders.length).padStart(2, '0')} change="Provider feed only" caption={orders.length ? 'select to review orders' : 'select to connect a provider'} icon="globe" tone="mint" onClick={openOrders} /><StatCard label="Ready to pack" value={String(orders.filter((order) => order.status.toLowerCase().includes('pack')).length).padStart(2, '0')} change="From connected channels" caption={orders.length ? 'select to review orders' : 'select to connect a provider'} icon="box" tone="blue" onClick={openOrders} /><StatCard label="In progress" value={String(orders.filter((order) => !order.status.toLowerCase().includes('pack')).length).padStart(2, '0')} change="From connected channels" caption={orders.length ? 'select to review orders' : 'select to connect a provider'} icon="trend" tone="lavender" onClick={openOrders} /><StatCard label="Order value" value={money(orders.reduce((sum, order) => sum + Number(order.amountValue || 0), 0))} change="Received orders" caption={orders.length ? 'select to review orders' : 'select to connect a provider'} icon="cart" tone="peach" onClick={openOrders} /></div>
    <section ref={ordersPanelRef} className="panel transaction-panel"><div className="panel-heading" data-tour-target="Online orders"><div><span className="panel-kicker">{t('CONNECTED PROVIDER DATA')}</span><h2>{t('Recent online orders')}</h2></div><span className="channel-tag">{t('No channel connected')}</span></div>{orders.length ? <table className="data-table"><thead><tr><th>{t('ORDER')}</th><th>{t('CUSTOMER')}</th><th>{t('ITEMS')}</th><th>{t('PLACED')}</th><th>{t('AMOUNT')}</th><th>{t('STATUS')}</th><th></th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td><strong>{order.id}</strong></td><td>{order.customer}</td><td>{order.items}</td><td className="expiry-cell">{order.time}</td><td className="price-cell">{order.amount}</td><td><span className="status-pill status-pending">{t(order.status)}</span></td><td><button className="text-button" onClick={() => onSelectOrder(order)}>{t('View')} <Icon name="arrow" size={13} /></button></td></tr>)}</tbody></table> : <div className="empty-state"><span className="empty-icon"><Icon name="globe" size={22} /></span><strong>{t('No online orders')}</strong><p>{t('Orders will appear here only after a secure provider integration is configured.')}</p></div>}</section>
    <div className="integration-note"><Icon name="alert" size={18} /><div><strong>{t('External orders are not connected.')}</strong><p>{t('This workspace does not yet receive online orders. Do not rely on this page as a live provider feed.')}</p></div></div>
  </>
}

function getLocalDateKey(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function CalendarPage({ offset, setOffset, orders, sales, purchases, onOpenPage }) {
  const { language, t } = useLocalization()
  const [selectedDate, setSelectedDate] = useState(getLocalDateKey(new Date()))
  const now = new Date()
  const monthDate = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const monthStart = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
  const gridStart = new Date(monthStart)
  gridStart.setDate(gridStart.getDate() - gridStart.getDay())
  const dates = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart)
    date.setDate(gridStart.getDate() + index)
    return date
  })
  const events = [
    ...orders.map((order) => ({ id: order.id, kind: 'order', title: translateTemplate(t, 'Order {id}', { id: order.id }), detail: `${order.customer} · ${order.amount}`, page: 'Online orders', at: order.createdAt })),
    ...sales.map((sale) => ({ id: `sale-${sale.id}`, kind: 'sale', title: translateTemplate(t, 'Sale · {medicine}', { medicine: sale.medicine }), detail: translateTemplate(t, '{count} units · {amount}', { count: sale.quantity, amount: money(sale.amount) }), page: 'Sales', at: sale.createdAt || sale.date })),
    ...purchases.map((purchase) => ({ id: `purchase-${purchase.id}`, kind: 'purchase', title: translateTemplate(t, 'Purchase · {medicine}', { medicine: purchase.medicine }), detail: translateTemplate(t, '{count} units from {company}', { count: purchase.quantity, company: purchase.company }), page: 'Purchases', at: purchase.createdAt || purchase.date })),
  ]
  const eventDates = new Set(events.map((event) => getLocalDateKey(event.at)).filter(Boolean))
  const selectedEvents = events.filter((event) => getLocalDateKey(event.at) === selectedDate)
  const selected = new Date(`${selectedDate}T12:00:00`)
  return <>
    <PageHeading eyebrow="YOUR STORE, DAY BY DAY" title="The calendar." description="Browse saved transactions and orders received from connected providers." action={<button className="secondary-button" onClick={() => onOpenPage('Notifications')}><Icon name="inbox" size={15} /> {t('View notifications')}</button>} />
    <section className="panel calendar-panel">
      <div className="calendar-toolbar" data-tour-target="Calendar"><button className="icon-button" aria-label={t('Previous month')} onClick={() => setOffset(offset - 1)}>‹</button><div><span className="panel-kicker">{t('MONTH VIEW')}</span><h2>{formatLocalizedDate(monthDate, language, { month: 'long', year: 'numeric' })}</h2></div><div className="calendar-toolbar-actions"><button className="secondary-button calendar-today" onClick={() => setOffset(0)}>{t('Today')}</button><button className="icon-button" aria-label={t('Next month')} onClick={() => setOffset(offset + 1)}>›</button></div></div>
      <div className="calendar-grid">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div className="calendar-weekday" key={day}>{t(day)}</div>)}{dates.map((date) => {
        const key = getLocalDateKey(date)
        const currentMonth = date.getMonth() === monthDate.getMonth()
        return <button key={key} className={`calendar-day ${currentMonth ? '' : 'outside-month'} ${selectedDate === key ? 'selected-day' : ''} ${key === getLocalDateKey(now) ? 'today-day' : ''}`} onClick={() => { setSelectedDate(key); if (!currentMonth) setOffset(offset + (date.getFullYear() - monthDate.getFullYear()) * 12 + date.getMonth() - monthDate.getMonth()) }}><span>{date.getDate()}</span>{eventDates.has(key) && <i className="calendar-event-dot"></i>}</button>
      })}</div>
      <div className="calendar-legend"><span><i className="event-dot event-order"></i> {t('Orders')}</span><span><i className="event-dot event-sale"></i> {t('Sales')}</span><span><i className="event-dot event-purchase"></i> {t('Purchases')}</span></div>
    </section>
    <section className="panel calendar-events"><div className="panel-heading"><div><span className="panel-kicker">{t('SELECTED DAY')}</span><h2>{Number.isNaN(selected.getTime()) ? selectedDate : formatLocalizedDate(selected, language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2></div><span className="channel-tag">{selectedEvents.length} {t(selectedEvents.length === 1 ? 'event' : 'events')}</span></div>
      {selectedEvents.length ? selectedEvents.map((event) => <button className="calendar-event-row" key={event.id} onClick={() => onOpenPage(event.page)}><span className={`calendar-event-icon event-${event.kind}`}><Icon name={event.kind === 'order' ? 'globe' : event.kind === 'purchase' ? 'cart' : 'trend'} size={16} /></span><span className="calendar-event-copy"><strong>{event.title}</strong><span>{event.detail}</span></span><Icon name="arrow" size={15} /></button>) : <div className="calendar-empty"><span className="empty-icon"><Icon name="calendar" size={20} /></span><strong>{t('A clear day.')}</strong><p>{t('Recorded sales, purchases, and connected provider orders appear here by date.')}</p></div>}
    </section>
  </>
}

function notificationIcon(kind) {
  if (kind === 'order') return 'globe'
  if (kind === 'purchase') return 'cart'
  if (kind === 'sale') return 'trend'
  return 'alert'
}

function NotificationPopover({ notifications, onOpen, onViewAll, onMarkAllRead }) {
  const { language, t } = useLocalization()
  const unreadCount = notifications.filter((item) => !item.read).length
  return <section className="notification-popover"><div className="notification-popover-heading"><div><strong>{t('Notifications')}</strong><span>{unreadCount ? `${unreadCount} ${t('unread')}` : t('All caught up')}</span></div><button onClick={onMarkAllRead} disabled={!unreadCount}>{t('Mark all read')}</button></div>{notifications.slice(0, 5).map((notification) => <button key={notification.id} className={`notification-item ${notification.read ? '' : 'unread'}`} onClick={() => onOpen(notification)}><span className={`notification-icon notification-${notification.kind}`}><Icon name={notificationIcon(notification.kind)} size={16} /></span><span className="notification-copy"><strong>{notification.title}</strong><span>{notification.detail}</span><small>{notification.time || (notification.createdAt ? formatLocalizedDateTime(notification.createdAt, language) : t('Recent'))}</small></span>{!notification.read && <i className="unread-dot"></i>}</button>)}{notifications.length === 0 && <div className="notification-empty">{t('No notifications just yet.')}</div>}<button className="notification-view-all" onClick={onViewAll}>{t('View all notifications')} <Icon name="arrow" size={14} /></button></section>
}

function NotificationsPage({ notifications, onOpen, onMarkAllRead }) {
  const { language, t } = useLocalization()
  const unreadCount = notifications.filter((item) => !item.read).length
  return <>
    <PageHeading eyebrow="A LITTLE HEADS-UP" title="Notifications." description="A single place for order, stock, sale, and purchase updates recorded in this workspace." action={<button className="secondary-button" onClick={onMarkAllRead} disabled={!unreadCount}><Icon name="check" size={15} /> {t('Mark all read')}</button>} />
    <div className="notification-summary" data-tour-target="Notifications"><span className="notification-summary-icon"><Icon name="inbox" size={18} /></span><strong>{unreadCount}</strong><span>{t('unread updates')}</span><span className="notification-summary-note">{t('Saved to your store')}</span></div>
    <section className="panel notifications-list"><div className="panel-heading"><div><span className="panel-kicker">{t('LATEST UPDATES')}</span><h2>{t('Store activity')}</h2></div><span className="channel-tag">{t('Store notifications')}</span></div>{notifications.length ? notifications.map((notification) => <button className={`notification-row ${notification.read ? '' : 'unread'}`} key={notification.id} onClick={() => onOpen(notification)}><span className={`notification-icon notification-${notification.kind}`}><Icon name={notificationIcon(notification.kind)} size={17} /></span><span className="notification-copy"><strong>{notification.title}</strong><span>{notification.detail}</span><small>{notification.time || (notification.createdAt ? formatLocalizedDateTime(notification.createdAt, language) : t('Recent'))}</small></span>{!notification.read && <span className="notification-new">{t('New')}</span>}<Icon name="arrow" size={15} /></button>) : <div className="calendar-empty"><span className="empty-icon"><Icon name="inbox" size={20} /></span><strong>{t('All caught up.')}</strong><p>{t('New recorded sales, purchases, stock alerts, or connected provider orders appear here.')}</p></div>}</section>
  </>
}

function TourDialog({ step, steps, onMove, onClose }) {
  const { t } = useLocalization()
  const current = steps[step]
  const [position, setPosition] = useState(null)
  useEffect(() => {
    const target = document.querySelector(`[data-tour-target="${current.page}"]`)
    if (!target) {
      setPosition(null)
      return undefined
    }

    target.classList.add('tour-target-highlight')
    const targetRect = target.getBoundingClientRect()
    const dialog = document.querySelector('.tour-dialog')
    const dialogHeight = dialog?.getBoundingClientRect().height || 0
    const noRoomAroundTarget = targetRect.bottom + dialogHeight + 24 > window.innerHeight
      && targetRect.top - dialogHeight < 70
    if (window.innerWidth <= 700 || targetRect.top < 82 || targetRect.bottom > window.innerHeight - 36 || noRoomAroundTarget) {
      target.scrollIntoView({ behavior: 'smooth', block: window.innerWidth <= 700 ? 'start' : 'center' })
    }
    let frame
    const updatePosition = () => {
      const dialog = document.querySelector('.tour-dialog')
      if (!dialog) return
      const rect = target.getBoundingClientRect()
      const dialogRect = dialog.getBoundingClientRect()
      const margin = 12
      if (window.innerWidth <= 700) {
        const top = Math.max(margin, window.innerHeight - dialogRect.height - margin)
        const left = Math.max(margin, (window.innerWidth - dialogRect.width) / 2)
        setPosition({ top, left })
        return
      }
      const maxTop = Math.max(margin, window.innerHeight - dialogRect.height - margin)
      const below = rect.bottom + margin
      const above = rect.top - dialogRect.height - margin
      const top = below + dialogRect.height <= window.innerHeight - margin
        ? below
        : above >= margin
          ? above
          : Math.min(maxTop, Math.max(margin, below))
      const left = Math.max(margin, Math.min(window.innerWidth - dialogRect.width - margin, rect.left + rect.width / 2 - dialogRect.width / 2))
      setPosition({ top, left })
    }
    const timer = window.setTimeout(() => {
      updatePosition()
      frame = window.requestAnimationFrame(updatePosition)
    }, 250)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.clearTimeout(timer)
      if (frame) window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      target.classList.remove('tour-target-highlight')
    }
  }, [current.page, step])

  return <div className="tour-backdrop"><section className="tour-dialog" style={position ? { top: position.top, left: position.left, transform: 'none' } : undefined} role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-description"><div className="tour-dialog-top"><div className="tour-feature-icon"><Icon name={current.icon} size={22} /></div><ReadAloudButton compact text={`${t(current.page)}. ${t(current.description)}`} /></div><h2 id="tour-title">{t(current.page)}</h2><p id="tour-description">{t(current.description)}</p><div className="tour-actions"><button className="secondary-button" onClick={() => onMove(-1)} disabled={step === 0}><Icon name="arrowLeft" size={13} /> {t('Back')}</button><button className="tour-skip" onClick={onClose}>{t('Exit tour')}</button><button className="primary-button" onClick={() => onMove(1)} disabled={step === steps.length - 1}>{t('Next section')} <Icon name="arrow" size={14} /></button></div></section></div>
}

function Customers({ sales, onStartNewSale }) {
  const { language, t } = useLocalization()
  const [search, setSearch] = useState('')
  const [expandedCustomerKey, setExpandedCustomerKey] = useState('')
  const historyPanelRef = useRef(null)
  const customerSearchRef = useRef(null)
  const focusCustomerHistory = () => {
    historyPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    customerSearchRef.current?.focus({ preventScroll: true })
  }
  const groupedCustomers = Object.values(sales.reduce((groups, sale) => {
    const name = sale.customer?.trim() || ''
    const phone = sale.phone?.trim() || ''
    if (!name && !phone) return groups
    const key = (phone || name).toLowerCase()
    const customer = groups[key] || { key, name: name || t('Customer (name not provided)'), phone, visits: 0, total: 0, lastVisit: sale.createdAt || sale.date, purchases: [] }
    customer.visits += 1
    customer.total += Number(sale.amount || 0)
    if (Date.parse(sale.createdAt || sale.date) > Date.parse(customer.lastVisit)) customer.lastVisit = sale.createdAt || sale.date
    customer.purchases.push({
      medicine: sale.medicine,
      quantity: sale.quantity,
      date: sale.createdAt || sale.date,
      reference: sale.reference,
    })
    groups[key] = customer
    return groups
  }, {})).sort((a, b) => Date.parse(b.lastVisit) - Date.parse(a.lastVisit))
  const matchingCustomers = groupedCustomers.filter((person) => `${person.name} ${person.phone}`.toLowerCase().includes(search.trim().toLowerCase()))
  const toggleCustomerHistory = (key) => setExpandedCustomerKey((current) => current === key ? '' : key)
  return <>
    <PageHeading eyebrow="CONSENTED CUSTOMER RECORDS" title="Customer purchase history." description="Search prior sale records for reference. History never recommends or automatically adds a medicine to a new sale." />
    <div className="stats-grid">
      <StatCard label="Saved customers" value={groupedCustomers.length.toLocaleString(language)} change="From recorded sales" caption="with consented contact details" icon="users" tone="mint" onClick={focusCustomerHistory} />
      <StatCard label="Recorded visits" value={groupedCustomers.reduce((sum, customer) => sum + customer.visits, 0).toLocaleString(language)} change="Saved sales" caption="with customer details" icon="trend" tone="blue" onClick={focusCustomerHistory} />
      <StatCard label="Customer sales total" value={money(groupedCustomers.reduce((sum, customer) => sum + customer.total, 0))} change="From saved transactions" caption="not a clinical record" icon="receipt" tone="peach" onClick={focusCustomerHistory} />
      <StatCard label="Data minimization" value={t('Recommended')} change="Store only what is needed" caption="avoid health details" icon="alert" tone="lavender" onClick={focusCustomerHistory} />
    </div>
    <section ref={historyPanelRef} className="panel transaction-panel customer-history-panel">
      <div className="panel-heading" data-tour-target="Customer history">
        <div><span className="panel-kicker">{t('OWNER-ONLY CUSTOMER DETAILS')}</span><h2>{t('Search customers')}</h2></div>
        <label className="customer-search"><Icon name="search" size={15} /><input ref={customerSearchRef} type="search" list="customer-search-suggestions" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('Name or phone number')} aria-label={t('Search customer name or phone')} /><datalist id="customer-search-suggestions">{groupedCustomers.flatMap((person) => [<option value={person.name} label={person.phone || t('Customer name')} key={`${person.key}-name`} />, person.phone && <option value={person.phone} label={person.name} key={`${person.key}-phone`} />]).filter(Boolean)}</datalist></label>
      </div>
      {groupedCustomers.length ? matchingCustomers.length
        ? <table className="data-table">
          <thead><tr><th>{t('CUSTOMER · SELECT TO VIEW HISTORY')}</th><th>{t('PHONE')}</th><th>{t('LAST VISIT')}</th><th>{t('VISITS')}</th><th>{t('TOTAL PURCHASES')}</th></tr></thead>
          <tbody>{matchingCustomers.map((person, index) => <Fragment key={person.key}>
            <tr className="customer-history-record" onClick={() => toggleCustomerHistory(person.key)}>
              <td><button type="button" className="customer-history-toggle" aria-expanded={expandedCustomerKey === person.key}><span className={`customer-avatar avatar-${['mint', 'lavender', 'peach', 'blue'][index % 4]}`}>{person.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{person.name}</strong><small>{t(expandedCustomerKey === person.key ? 'Hide purchase history' : 'View purchase history')}</small></span></button></td>
              <td>{person.phone || t('Not provided')}</td>
              <td className="expiry-cell">{formatLocalizedDate(person.lastVisit, language)}</td>
              <td>{person.visits}</td>
              <td className="price-cell">{money(person.total)}</td>
            </tr>
            {expandedCustomerKey === person.key && <tr className="customer-history-row"><td colSpan="5"><div className="customer-history-detail">
              <strong>{translateTemplate(t, 'Previous sale items · {count} records', { count: person.purchases.length })}</strong>
              <p>{t('Reference only. Confirm the exact medicine, strength, quantity, current need, and prescription eligibility with the customer and responsible pharmacist before every sale. Nothing is auto-selected or dispensed from this history.')}</p>
              <ul>{person.purchases.slice().sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).map((purchase, purchaseIndex) => <li key={`${purchase.reference || purchase.date}-${purchaseIndex}`}><span>{formatLocalizedDate(purchase.date, language)}</span><strong>{purchase.quantity} × {purchase.medicine}</strong><small>{purchase.reference}</small></li>)}</ul>
              <button type="button" className="secondary-button" onClick={onStartNewSale}>{t('Start a new sale · recheck each item')}</button>
            </div></td></tr>}
          </Fragment>)}</tbody>
        </table>
        : <div className="empty-state"><strong>{t('No matching customers')}</strong><p>{t('Try a different name or phone number.')}</p></div>
        : <div className="empty-state"><span className="empty-icon"><Icon name="users" size={22} /></span><strong>{t('No customer records')}</strong><p>{t('Customer details appear here only when they explicitly agree to have them stored with a sale.')}</p></div>}
    </section>
    <div className="footnote-card"><span className="footnote-icon"><Icon name="alert" size={17} /></span><p><strong>{t('Protect customer privacy.')}</strong><br />{t('Only the store owner can view these records. Keep customer contact and sale history only for the configured retention period. Do not store diagnoses, prescriptions, dosage instructions, or clinical notes.')}</p></div>
  </>
}

function PrivacyPage({ storeName, privacySettings, auditEvents, privacyRequests, onSaveSettings, onEraseCustomer, onExportStore, onExportCustomer }) {
  const { language, t } = useLocalization()
  const [requestBusy, setRequestBusy] = useState(false)

  async function submitCustomerAction(event, action) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const request = {
      name: String(values.get('customer_name') || '').trim(),
      phone: String(values.get('customer_phone') || '').trim(),
      verificationMethod: String(values.get('verification_method') || ''),
      identityVerified: values.get('identity_verified') === 'on',
    }
    if (!request.name && !request.phone) {
      window.alert(t('Enter the customer name or phone used on the sale.'))
      return
    }
    if (!request.identityVerified) return
    if (action === 'erase' && !window.confirm(t('This permanently removes the matched customer name and phone from sales. Transaction details remain. Continue?'))) return
    setRequestBusy(true)
    const succeeded = await action(request)
    setRequestBusy(false)
    if (succeeded) form.reset()
  }

  return <>
    <PageHeading eyebrow="PRIVACY & DATA CONTROLS" title="Privacy, with a clear paper trail." description="Review your data, honor verified customer requests, and configure retention for this store." action={<button className="secondary-button" onClick={onExportStore}><Icon name="download" size={15} /> {t('Export store data')}</button>} />
    <section className="privacy-notice panel">
      <div className="panel-heading"><div><span className="panel-kicker">{translateTemplate(t, 'CUSTOMER PRIVACY NOTICE · {version}', { version: customerPrivacyNoticeVersion })}</span><h2>{t('What this workspace stores')}</h2></div></div>
      <p><strong>{storeName || t('Your store')}</strong> {t('uses the store dashboard to manage inventory and sales. If a customer explicitly agrees, their name and/or phone number may be stored with the medicine and sale record for transaction history and an owner-only previous-purchase reference on future visits. That history is not a recommendation and never approves or dispenses medicine. Customer contact data is optional; do not record diagnoses, prescriptions, dosage instructions, or clinical notes.')}</p>
      <p>{t('Store data is held in the configured store database and is accessible according to the store owner and staff section grants. Staff receive only owner-granted inventory and/or current sales-entry access; customer details, transaction history, bills, purchases, reports, privacy tools, and team management remain owner-only. Data is not used for advertising by this app. The store operator must provide the customer with this notice, explain the purpose, and obtain an affirmative choice before entering contact information. The store operator is responsible for a valid privacy contact, lawful basis, notices, vendor contracts, and any local language/version requirements.')}</p>
      <p>{t('Customer contact fields are scheduled for anonymization after the configured period without another recorded sale. De-identified transactions may remain until the configured transaction expiry; an unset expiry means they are retained until the operator changes the setting. Verified requests can remove customer contact fields while preserving transaction details. This notice is a product disclosure, not legal advice or a compliance certification.')}</p>
    </section>

    <section className="panel privacy-settings-panel">
      <div className="panel-heading"><div><span className="panel-kicker">{t('RETENTION SETTINGS')}</span><h2>{t('Choose how long records remain')}</h2></div></div>
      <form className="privacy-settings-form" onSubmit={onSaveSettings}>
        <div className="form-row">
          <label>{t('Customer contact data (months inactive)')}<input name="customer_retention_months" type="number" min="1" max="120" required defaultValue={privacySettings.customer_retention_months} /><small>{t('After this inactivity period, the monthly retention job strips name and phone from linked sale records.')}</small></label>
          <label>{t('Transaction expiry (months)')}<input name="transaction_retention_months" type="number" min="1" max="1200" placeholder={t('No expiry configured')} defaultValue={privacySettings.transaction_retention_months} /><small>{t('When set, the monthly job deletes older sales and purchase rows. Confirm statutory/accounting duties first.')}</small></label>
        </div>
        <label>{t('Privacy contact email')}<input name="privacy_contact_email" type="email" maxLength="254" defaultValue={privacySettings.privacy_contact_email} placeholder="privacy@your-store.example" /><small>{t('Show a monitored address to customers for requests; verify it is real and staffed before launch.')}</small></label>
        <button className="primary-button" type="submit"><Icon name="check" size={15} /> {t('Save privacy settings')}</button>
      </form>
      <p className="detail-note">{t('Retention is not automatic until the scheduled database job is enabled and monitored in the deployment environment. Until then, run and verify the retention function manually on a controlled schedule.')}</p>
    </section>

    <div className="privacy-actions-grid items-stretch">
      <section className="panel privacy-action-panel">
        <div className="panel-heading"><div><span className="panel-kicker">{t('CUSTOMER ACCESS REQUEST')}</span><h2>{t("Export a customer's sale records")}</h2></div></div>
        <p>{t("Use this after verifying the request through your store's process. The export is downloaded to this device and its metadata is added to the audit log. If searching by name alone, matching may include multiple people with the same name; prefer the phone on the original sale.")}</p>
        <form className="privacy-request-form" onSubmit={(event) => void submitCustomerAction(event, onExportCustomer)}>
          <label>{t('Customer name')}<input name="customer_name" maxLength="100" autoComplete="off" /></label>
          <label>{t('Phone number')}<input name="customer_phone" type="tel" maxLength="32" autoComplete="off" /></label>
          <label>{t('Identity verification method')}<select required name="verification_method" defaultValue=""><option value="" disabled>{t('Choose method')}</option><option value="in_person">{t('In person')}</option><option value="callback_to_on_file">{t('Callback to number already on file')}</option><option value="other">{t('Other approved method')}</option></select></label>
          <label className="privacy-consent"><input required type="checkbox" name="identity_verified" /><span>{t("I verified the requester's identity using the selected method and will not store their verification documents here.")}</span></label>
          <button type="submit" className="secondary-button" disabled={requestBusy}>{t('Verify and export matching sales')}</button>
        </form>
      </section>
      <section className="panel privacy-action-panel">
        <div className="panel-heading"><div><span className="panel-kicker">{t('CUSTOMER ERASURE REQUEST')}</span><h2>{t('Remove customer contact details')}</h2></div></div>
        <p>{t('After identity verification, this removes the matching name and phone from sales while leaving de-identified financial/stock transaction details. If searching by name alone, all exact name matches may be anonymized; use the phone on the original sale when available.')}</p>
        <form className="privacy-request-form" onSubmit={(event) => void submitCustomerAction(event, onEraseCustomer)}>
          <label>{t('Customer name')}<input name="customer_name" maxLength="100" autoComplete="off" /></label>
          <label>{t('Phone number')}<input name="customer_phone" type="tel" maxLength="32" autoComplete="off" /></label>
          <label>{t('Identity verification method')}<select required name="verification_method" defaultValue=""><option value="" disabled>{t('Choose method')}</option><option value="in_person">{t('In person')}</option><option value="callback_to_on_file">{t('Callback to number already on file')}</option><option value="other">{t('Other approved method')}</option></select></label>
          <label className="privacy-consent"><input required type="checkbox" name="identity_verified" /><span>{t("I verified the requester's identity and confirm they asked the store to remove their contact details.")}</span></label>
          <button type="submit" className="primary-button privacy-danger-button" disabled={requestBusy}>{t('Verify and anonymize')}</button>
        </form>
      </section>
    </div>

    <section className="panel privacy-history-panel">
      <div className="panel-heading"><div><span className="panel-kicker">{t('ACCESS & CHANGE HISTORY')}</span><h2>{t('Recent audit events')}</h2></div><span className="channel-tag">{translateTemplate(t, 'Latest {count}', { count: auditEvents.length })}</span></div>
      {auditEvents.length ? <div className="privacy-audit-list">{auditEvents.map((event) => <div className="privacy-audit-row" key={event.id}><strong>{event.event_type.replaceAll('_', ' ')}</strong><span>{event.collection || t('Store data')}{event.record_count !== null ? ` · ${translateTemplate(t, '{count} records', { count: event.record_count })}` : ''}</span><time>{formatLocalizedDateTime(event.created_at, language)}</time></div>)}</div> : <div className="calendar-empty"><strong>{t('No audit events yet.')}</strong><p>{t('Changes and privacy requests appear here after the migration is applied.')}</p></div>}
      <p className="detail-note">{t('Audit entries record operation, collection, time, and actor metadata—not the changed customer content. They are tenant-scoped and disappear if the store account is deleted.')}</p>
    </section>

    <section className="panel privacy-history-panel">
      <div className="panel-heading"><div><span className="panel-kicker">{t('VERIFIED REQUEST LOG')}</span><h2>{t('Completed customer erasure requests')}</h2></div><span className="channel-tag">{privacyRequests.length}</span></div>
      {privacyRequests.length ? <div className="privacy-audit-list">{privacyRequests.map((request) => <div className="privacy-audit-row" key={request.id}><strong>{t('Customer erasure completed')}</strong><span>{request.verification_method.replaceAll('_', ' ')} · {request.records_anonymized} {t('records anonymized')}</span><time>{formatLocalizedDateTime(request.completed_at, language)}</time></div>)}</div> : <div className="calendar-empty"><strong>{t('No completed requests.')}</strong><p>{t("Request logs intentionally do not retain the customer's name or phone.")}</p></div>}
    </section>
    <section className="panel privacy-action-panel">
      <div className="panel-heading"><div><span className="panel-kicker">{t('STORE ACCOUNT CLOSURE')}</span><h2>{t('Account deletion requires an operations process')}</h2></div></div>
      <p>{t('This browser app cannot delete a Google Identity Platform account or coordinate statutory retention. Do not promise store-account deletion until a privileged, monitored process is in place and the store has exported anything it must retain. Configure and monitor a privacy contact before accepting requests.')}</p>
      {privacySettings.privacy_contact_email && <a className="secondary-button" href={`mailto:${encodeURIComponent(privacySettings.privacy_contact_email)}?subject=${encodeURIComponent(t('Store account closure request'))}`}>{translateTemplate(t, 'Contact {email}', { email: privacySettings.privacy_contact_email })}</a>}
    </section>
    <div className="footnote-card"><span className="footnote-icon"><Icon name="alert" size={17} /></span><p><strong>{t('Launch readiness is still conditional.')}</strong><br />{t('Configure a monitored privacy contact, jurisdiction-specific notice/consent, a supported GCP region and vendor terms, scheduled retention, backup/restore, incident response, and an account-closure process reviewed by qualified Indian privacy/accounting counsel before using real customer data.')}</p></div>
  </>
}

function NewMedicines({ onSave, notes }) {
  const { language, t } = useLocalization()
  const [medicineDraft, setMedicineDraft] = useState('')
  return <>
    <PageHeading eyebrow="A NOTE FOR LATER" title="Something new on the shelf?" description="Keep a simple list of medicines you'd like to look into or bring in." />
    <div className="new-medicine-grid"><section className="panel note-form-panel"><div className="panel-heading" data-tour-target="New medicines"><div><span className="panel-kicker">{t('YOUR LITTLE WISHLIST')}</span><h2>{t('Note a new medicine')}</h2></div><span className="note-form-icon"><Icon name="bookmark" size={18} /></span></div><form className="note-form" onSubmit={(event) => { void onSave(event); setMedicineDraft('') }}><label>{t('Medicine name')}<div className="medicine-name-voice-control"><input required name="medicine" value={medicineDraft} onChange={(event) => setMedicineDraft(event.target.value)} placeholder={t('e.g. New brand or formulation')} /><VoiceInputButton lang={language} purpose="medicine name" onTranscript={setMedicineDraft} /></div></label><label>{t('Company / manufacturer')}<input name="company" placeholder={t('If you know it')} /></label><button type="submit" className="primary-button"><Icon name="plus" size={16} /> {t('Add to my list')}</button><p className="detail-note">{t('Keep notes about products only; do not enter customer or health information.')}</p></form></section><section className="panel notes-panel"><div className="panel-heading"><div><span className="panel-kicker">{t('WHEN YOU HAVE A MOMENT')}</span><h2>{t('On your list')}</h2></div><span className="notes-count">{notes.length}</span></div>{notes.length ? notes.map((note, index) => <div className="note-item" key={`${note.name}-${index}`}><MedicineThumb tone={index % 2 ? 'lavender' : 'mint'} /><div className="note-item-copy"><strong>{note.name}</strong><span>{note.company === 'Not specified' ? t('Not specified') : note.company} · {t('Noted')} {note.date}</span></div><span className="status-pill status-pending">{t(note.status)}</span></div>) : <div className="notes-empty"><span className="empty-icon"><Icon name="bookmark" size={20} /></span><strong>{t('A fresh page')}</strong><p>{t('Your notes will find a home here.')}</p></div>}</section></div>
  </>
}

function Reports({ stockCount, sales, purchases, onOpenInventory }) {
  const { language, t } = useLocalization()
  const [range, setRange] = useState('12m')
  const [series, setSeries] = useState('all')
  const [today] = useState(() => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    return date
  })
  const previousMonthDays = new Date(today.getFullYear(), today.getMonth(), 0).getDate()
  const oneMonthAgo = new Date(today.getFullYear(), today.getMonth() - 1, Math.min(today.getDate(), previousMonthDays))
  const rangeStart = range === '12m'
    ? new Date(today.getFullYear(), today.getMonth() - 11, 1)
    : range === '7d'
      ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)
      : oneMonthAgo
  const rangeEnd = new Date(today)
  rangeEnd.setDate(rangeEnd.getDate() + 1)
  const rangeLabels = { '7d': 'Last 7 days', '1m': 'Last 1 month', '12m': 'Last 12 months' }
  const daysInRange = Math.floor((today.getTime() - rangeStart.getTime()) / 86_400_000) + 1
  const dateFor = (record) => {
    const value = record.createdAt || record.date
    const date = value ? new Date(value) : null
    return date && !Number.isNaN(date.getTime()) ? date : null
  }
  const inRange = (record) => {
    const date = dateFor(record)
    return date && date >= rangeStart && date < rangeEnd
  }
  const rangeSales = sales.filter(inRange)
  const rangePurchases = purchases.filter(inRange)
  const totalFor = (records) => records.reduce((sum, record) => sum + Number(record.amount || 0), 0)
  const bucketCount = range === '12m' ? 12 : range === '1m' ? Math.ceil(daysInRange / 7) : 7
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    let start
    let end
    let label
    if (range === '12m') {
      start = new Date(today.getFullYear(), today.getMonth() - 11 + index, 1)
      end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
      label = formatLocalizedDate(start, language, { month: 'short' })
    } else {
      start = new Date(rangeStart)
      start.setDate(start.getDate() + index * (range === '1m' ? 7 : 1))
      end = new Date(start)
      end.setDate(end.getDate() + (range === '1m' ? 7 : 1))
      label = range === '1m' ? translateTemplate(t, 'Week {number}', { number: index + 1 }) : formatLocalizedDate(start, language, { weekday: 'short', day: 'numeric' })
    }
    const amountInBucket = (records) => records.filter((record) => {
      const date = dateFor(record)
      return date && date >= start && date < end
    }).reduce((sum, record) => sum + Number(record.amount || 0), 0)
    return { key: `${range}-${index}`, label, sales: amountInBucket(rangeSales), purchases: amountInBucket(rangePurchases) }
  })
  const showSales = series !== 'purchases'
  const showPurchases = series !== 'sales'
  const maxAmount = Math.max(1, ...buckets.flatMap((bucket) => [
    ...(showSales ? [bucket.sales] : []),
    ...(showPurchases ? [bucket.purchases] : []),
  ]))
  const salesTotal = totalFor(rangeSales)
  const purchasesTotal = totalFor(rangePurchases)
  const visibleRecordCount = (showSales ? rangeSales.length : 0) + (showPurchases ? rangePurchases.length : 0)
  return <>
    <PageHeading eyebrow="THE BIGGER PICTURE" title="Your store, in perspective." description="A clear look at how your sales, purchases, and shelves are doing." />
    <div className="stats-grid"><StatCard label="Total sales" value={money(salesTotal)} change={translateTemplate(t, '{count} recorded bills · {range}', { count: rangeSales.length, range: t(rangeLabels[range]) })} caption="select to show sales" icon="trend" tone="mint" selected={series === 'sales'} onClick={() => setSeries('sales')} /><StatCard label="Total purchases" value={money(purchasesTotal)} change={translateTemplate(t, '{count} received purchases · {range}', { count: rangePurchases.length, range: t(rangeLabels[range]) })} caption="select to show purchases" icon="cart" tone="peach" selected={series === 'purchases'} onClick={() => setSeries('purchases')} /><StatCard label="Available units" value={stockCount.toLocaleString(language)} change="Across all medicines" caption="select to review inventory" icon="box" tone="blue" onClick={onOpenInventory} /><StatCard label="Saved transactions" value={(rangeSales.length + rangePurchases.length).toLocaleString(language)} change={translateTemplate(t, 'Sales and purchases · {range}', { range: t(rangeLabels[range]) })} caption="select to show both series" icon="chart" tone="lavender" selected={series === 'all'} onClick={() => setSeries('all')} /></div>
    <section className="panel report-panel"><div className="panel-heading" data-tour-target="Reports"><div><span className="panel-kicker">{t('RECORDED TRANSACTIONS')}</span><h2>{t('Sales & purchases')}</h2></div><div className="report-period"><FilterSelect label={t('Filter reports by date range')} value={range} options={[{ value: '7d', label: 'Last 7 days', description: 'Focus on the most recent activity' }, { value: '1m', label: 'Last 1 month', description: 'Review recent monthly activity' }, { value: '12m', label: 'Last 12 months', description: 'See the longer-term pattern' }]} onChange={setRange} /></div></div>{visibleRecordCount ? <div className="report-chart">{buckets.map((bucket) => <div className="report-chart-group" key={bucket.key}><div className="report-bars">{showSales && <span title={translateTemplate(t, 'Sales: {amount}', { amount: money(bucket.sales) })} style={{ height: `${bucket.sales ? bucket.sales / maxAmount * 100 : 0}%` }}></span>}{showPurchases && <i title={translateTemplate(t, 'Purchases: {amount}', { amount: money(bucket.purchases) })} style={{ height: `${bucket.purchases ? bucket.purchases / maxAmount * 100 : 0}%` }}></i>}</div><small>{bucket.label}</small></div>)}</div> : <div className="report-empty">{translateTemplate(t, 'No saved {series} in {range}.', { series: t(series === 'all' ? 'sales or purchases' : series), range: t(rangeLabels[range].toLowerCase()) })}</div>}<div className="report-legend"><button type="button" aria-pressed={series === 'sales'} onClick={() => setSeries(series === 'sales' ? 'all' : 'sales')}><i className="legend-dot"></i> {t('Sales')}</button><button type="button" aria-pressed={series === 'purchases'} onClick={() => setSeries(series === 'purchases' ? 'all' : 'purchases')}><i className="legend-dot legend-purchase"></i> {t('Purchases')}</button></div></section>
    <div className="footnote-card"><span className="footnote-icon"><Icon name="chart" size={17} /></span><p><strong>{t('Reports use saved records.')}</strong><br />{t('No projected, sample, or illustrative totals are shown. Confirm reports against your original accounting records.')}</p></div>
  </>
}

function Insights({ medicines, lowStock, outOfStock, onSelectInsight }) {
  const { t } = useLocalization()
  const best = medicines.slice().sort((a, b) => b.sales - a.sales)[0]
  const slow = medicines.slice().sort((a, b) => a.sales - b.sales)[0]
  return <>
    <PageHeading eyebrow="A FRESH PERSPECTIVE" title={<>{t('Little patterns.')} <em>{t('Better days.')}</em></>} description="Practical observations to help you stay a step ahead. This preview uses simple stock and sales rules." action={<span className="ai-ready"><i></i> {t('Insights are up to date')}</span>} />
    <div className="ai-hero" data-tour-target="AI insights"><div className="ai-hero-icon"><Icon name="spark" size={22} /></div><div><span>{t('YOUR STORE DATA')}</span><h2>{t('A few things worth noticing.')}</h2><p>{t('These are operational summaries calculated from the inventory you have recorded.')}</p></div><div className="ai-hero-orb">✳</div></div>
    <div className="insights-grid"><InsightCard icon="trend" tone="mint" tag="MOVING WELL" title={best ? translateTemplate(t, '{medicine} is a favourite.', { medicine: best.name }) : t('Top sellers will appear here.')} description={best ? translateTemplate(t, '{count} units sold according to your saved inventory. Consider checking availability before reordering.', { count: best.sales }) : t('Add medicines and record sales to calculate best sellers from your store data.')} onSelect={() => onSelectInsight({ icon: 'trend', tone: 'mint', tag: 'MOVING WELL', title: best ? translateTemplate(t, '{medicine} is a favourite.', { medicine: best.name }) : t('Top sellers will appear here.'), description: best ? translateTemplate(t, '{count} units sold according to your saved inventory.', { count: best.sales }) : t('No inventory or sales data is available yet.'), recommendation: t('Review stock on hand and confirm demand with your supplier before reordering.') })} /><InsightCard icon="alert" tone="peach" tag="A GENTLE NUDGE" title={translateTemplate(t, '{count} items could use a look.', { count: lowStock.length + outOfStock.length })} description={translateTemplate(t, '{outOfStock} medicines are out of stock and {lowStock} are running low, based on your saved inventory.', { outOfStock: outOfStock.length, lowStock: lowStock.length })} onSelect={() => onSelectInsight({ icon: 'alert', tone: 'peach', tag: 'A GENTLE NUDGE', title: t('Stock may need a look.'), description: translateTemplate(t, '{outOfStock} medicines are out of stock and {lowStock} are running low.', { outOfStock: outOfStock.length, lowStock: lowStock.length }), recommendation: t('Review the out-of-stock list, then confirm requirements and supplier availability.') })} /><InsightCard icon="box" tone="lavender" tag="A MOMENT TO REVIEW" title={slow ? translateTemplate(t, '{medicine} is moving more slowly.', { medicine: slow.name }) : t('Inventory trends need saved sales.')} description={slow ? translateTemplate(t, '{count} units sold as recorded in your inventory. Review expiry dates and demand before your next purchase.', { count: slow.sales }) : t('Record sales to compare medicine movement.')} onSelect={() => onSelectInsight({ icon: 'box', tone: 'lavender', tag: 'A MOMENT TO REVIEW', title: slow ? translateTemplate(t, '{medicine} sales.', { medicine: slow.name }) : t('Inventory trends need saved sales.'), description: slow ? translateTemplate(t, '{count} units sold according to your saved inventory.', { count: slow.sales }) : t('No sales data is available yet.'), recommendation: t('Review the product expiry date and compare actual sales before adjusting purchases.') })} /><InsightCard icon="spark" tone="blue" tag="A USEFUL REMINDER" title={t('Protect customer privacy.')} description={t('Only save customer contact details when needed. Do not use this app to store diagnoses or clinical notes.')} onSelect={() => onSelectInsight({ icon: 'spark', tone: 'blue', tag: 'A USEFUL REMINDER', title: t('Protect customer privacy.'), description: t('Collect only information needed for store operations.'), recommendation: t('Do not store clinical notes or sensitive health information here; consult your privacy obligations before collecting personal data.') })} /></div>
    <div className="ai-disclaimer"><Icon name="check" size={15} /><span>{t('Operational summaries only; these are not medical advice and do not determine treatment suitability.')}</span></div>
  </>
}

function InsightCard({ icon, tone, tag, title, description, onSelect }) {
  const { t } = useLocalization()
  return <article className="panel insight-detail" role="button" tabIndex={0} aria-label={`${t('View insight:')} ${title}`} onClick={onSelect} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect() } }}><span className={`stat-icon icon-${tone}`}><Icon name={icon} size={17} /></span><span className="panel-kicker">{t(tag)}</span><h3>{title}</h3><p>{description}</p><span className="text-button">{t('View details')} <Icon name="arrow" size={14} /></span></article>
}

function TransactionDialog({ type, medicines, initialCompany, initialMedicineId, privacySettings, allowCustomerDetails, allowPrescriptionSales, onClose, onOpenPrivacySettings, onSave }) {
  const { t } = useLocalization()
  const isPurchase = type === 'purchase'
  const availableMedicines = isPurchase ? medicines : medicines.filter((item) => item.stock > 0 && (allowPrescriptionSales || !item.prescription_required))
  const initialMedicine = isPurchase
    ? availableMedicines.find((item) => item.id === Number(initialMedicineId))
      || availableMedicines.find((item) => item.company === initialCompany)
      || availableMedicines[0]
    : undefined
  const [medicineId, setMedicineId] = useState(String(initialMedicine?.id || ''))
  const selectedMedicine = availableMedicines.find((item) => item.id === Number(medicineId))
  const [unitPrice, setUnitPrice] = useState(String(selectedMedicine?.price || ''))

  function submit(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    onSave({
      type,
      medicineId,
      quantity: formData.get('quantity'),
      unitPrice: formData.get('unitPrice'),
      customer: formData.get('customer'),
      phone: formData.get('phone'),
      customerConsent: formData.get('customerConsent') === 'on',
      pharmacistReviewCompleted: formData.get('pharmacistReviewCompleted') === 'on',
      gstSlab: formData.get('gstSlab') || null,
      batchNumber: formData.get('batchNumber'),
      batchExpiryDate: formData.get('batchExpiryDate'),
    })
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <form className="medicine-modal transaction-modal" onSubmit={submit}>
      <div className="modal-heading"><div><span className="section-eyebrow">{t(isPurchase ? 'RECEIVED STOCK' : 'CUSTOMER SALE')}</span><h2>{t(isPurchase ? 'Record a purchase' : 'Record a sale')}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t('Close')}><Icon name="close" /></button></div>
      <label>{t('Medicine')}<select required disabled={!availableMedicines.length} value={medicineId} onChange={(event) => { setMedicineId(event.target.value); setUnitPrice(String(availableMedicines.find((item) => item.id === Number(event.target.value))?.price || '')) }}>{!isPurchase && <option value="">{t('Select a medicine')}</option>}{availableMedicines.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.company || t('Company not listed')} ({item.stock} {t('in stock')})</option>)}</select></label>
      {!availableMedicines.length && <p className="detail-note" role="status">{t(isPurchase ? 'Add a medicine to the inventory before recording a purchase.' : allowPrescriptionSales ? 'No in-stock medicines are available to sell.' : 'No in-stock non-prescription medicines are available. Ask the owner/pharmacist to handle prescription-required items.')}</p>}
      {selectedMedicine && <div className="transaction-stock-note"><Icon name="box" size={15} /> {t('Current stock')} <strong>{selectedMedicine.stock}</strong> · {selectedMedicine.company || t('Company not listed')}</div>}
      <div className="form-row"><label>{t('Quantity')}<input required name="quantity" type="number" min="1" step="1" placeholder={t('Units')} /></label><label>{t('Unit')} {t(isPurchase ? 'cost' : 'price')} (₹)<input required name="unitPrice" type="number" min="0.01" step="0.01" value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} placeholder="0.00" /></label></div>
      {!isPurchase && selectedMedicine?.prescription_required && <label className="privacy-consent"><input required type="checkbox" name="pharmacistReviewCompleted" /><span>{t('I am the responsible pharmacist and have reviewed prescription requirements and eligibility for sale.')}</span></label>}
      {!isPurchase && allowCustomerDetails && <label>GST slab for this sale
        <select name="gstSlab" defaultValue="">
          <option value="">Not recorded</option>
          <option value="5">5%</option>
          <option value="12">12%</option>
          <option value="18">18%</option>
        </select>
        <small>Enter the slab from verified tax records. This is a self-reported classification; tax amounts are not calculated.</small>
      </label>}
      {isPurchase ? <label>{t('Supplier / company')}<input value={selectedMedicine?.company || initialCompany} readOnly /></label> : allowCustomerDetails ? <><div className="form-row"><label>{t('Customer name')}<input name="customer" maxLength="100" autoComplete="off" placeholder={t('Optional')} /></label><label>{t('Phone number')}<input name="phone" type="tel" maxLength="32" autoComplete="off" placeholder={t('Optional')} /></label></div><label className="privacy-consent"><input name="customerConsent" type="checkbox" disabled={!privacySettings.privacy_contact_email} /> <span>{translateTemplate(t, 'I confirm the customer was told their name/phone and medicine sale may be kept for store records and shown to the owner as a read-only reference on a future visit, for up to {months} months of inactivity, and explicitly agreed. The history does not recommend or authorize a repeat sale. Privacy contact: {email}.', { months: privacySettings.customer_retention_months, email: privacySettings.privacy_contact_email || t('not configured') })}</span></label>{!privacySettings.privacy_contact_email && <div className="detail-note">{t('A monitored privacy contact must be configured before saving customer details.')} <button type="button" className="text-button" onClick={onOpenPrivacySettings}>{t('Open Privacy & data settings')}</button></div>}<div className="detail-note">{t('Leave customer details blank if they do not agree. Do not enter diagnoses, prescriptions, dosage instructions, or clinical notes. Notice version')} {customerPrivacyNoticeVersion}.</div></> : <div className="detail-note">{t('Customer contact details are restricted to the store owner. Do not enter customer-identifying information here.')}</div>}
      {isPurchase && <div className="form-row" key={`batch-${medicineId}`}><label>{t('Batch number')}<input name="batchNumber" maxLength="100" defaultValue={selectedMedicine?.batch_number || ''} /></label><label>{t('Batch expiry date')}<input name="batchExpiryDate" type="date" defaultValue={selectedMedicine?.batch_expiry_date || ''} /></label></div>}
      <div className="detail-note">{t(isPurchase ? 'On save, quantity is added to stock and this purchase is saved in Purchases.' : 'On save, quantity is deducted from stock and added to medicine sales.')}</div>
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{t('Cancel')}</button><button type="submit" className="primary-button"><Icon name="check" size={15} /> {t(isPurchase ? 'Save purchase' : 'Save sale')}</button></div>
    </form>
  </div>
}

function DetailDialog({ detail, onClose, onNavigate }) {
  const { language, t } = useLocalization()
  const isOrder = detail.type === 'order'
  const isNotification = detail.type === 'notification'
  const order = detail.data
  const insight = detail.data
  const notification = detail.data
  return <div className="modal-backdrop detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }} onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
    <section className="detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-title">
      <div className="modal-heading"><div><span className="section-eyebrow">{t(isOrder ? 'ONLINE ORDER · PROVIDER DATA' : isNotification ? 'STORE NOTIFICATION' : insight.tag)}</span><h2 id="detail-title">{isOrder ? translateTemplate(t, 'Order {id}', { id: order.id }) : isNotification ? notification.title : insight.title}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t('Close details')}><Icon name="close" /></button></div>
      {isOrder ? <><div className="detail-order-summary"><span className="customer-avatar avatar-mint">{order.customer.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><div><strong>{order.customer}</strong><span>{order.time} · {order.items}</span></div><span className="status-pill status-pending">{t(order.status)}</span></div><div className="detail-info-grid"><div><span>{t('ORDER TOTAL')}</span><strong>{order.amount}</strong></div><div><span>{t('ORDER SOURCE')}</span><strong>{order.source || t('Connected provider')}</strong></div></div><p className="detail-note">{t('Order details were received from a configured provider connection.')}</p></> : isNotification ? <><div className={`detail-feature-icon icon-${notification.tone || 'mint'}`}><Icon name={notificationIcon(notification.kind)} size={21} /></div><p className="detail-description">{notification.detail}</p><div className="detail-notification-meta"><span>{t('Received')}</span><strong>{notification.time || (notification.createdAt ? formatLocalizedDateTime(notification.createdAt, language) : t('Recent'))}</strong></div>{notification.page && <p className="detail-note">{t('Related section:')} {t(notification.page)}</p>}</> : <><div className={`detail-feature-icon icon-${insight.tone}`}><Icon name={insight.icon} size={21} /></div><p className="detail-description">{insight.description}</p><div className="detail-recommendation"><strong>{t('Consider')}</strong><p>{insight.recommendation}</p></div><p className="detail-note">{t('Operational observation based on saved inventory. This is not medical advice.')}</p></>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{t('Close')}</button>{isNotification && notification.page ? <button type="button" className="primary-button" onClick={() => { onClose(); onNavigate(notification.page) }}>{t('Open related section')} <Icon name="arrow" size={15} /></button> : !isOrder && !isNotification && <button type="button" className="primary-button" onClick={onClose}>{t('Got it')} <Icon name="check" size={15} /></button>}</div>
    </section>
  </div>
}

function Connections({ medicines, onPurchase }) {
  const { t } = useLocalization()
  const reorderMedicines = medicines.filter((medicine) => medicine.stock <= 20)
  const supplierGroups = reorderMedicines.reduce((groups, medicine) => {
    const company = medicine.company?.trim() || t('Company not listed')
    if (!groups[company]) groups[company] = []
    groups[company].push(medicine)
    return groups
  }, {})
  const suppliers = Object.entries(supplierGroups)
    .map(([company, items]) => ({
      company,
      items: items.sort((a, b) => b.sales - a.sales),
      urgency: items.reduce((score, item) => score + (item.stock === 0 ? 100 : 20 - item.stock) + item.sales / 10, 0),
      site: getSupplierSite(company),
    }))
    .sort((a, b) => b.urgency - a.urgency)

  return <>
    <PageHeading eyebrow="REORDERING, MADE A LITTLE EASIER" title="Your suppliers, by what’s needed." description="Suggested from your low-stock medicines and recorded sales. Choose a company to search its public site or record a received purchase." />
    <div className="connection-banner"><span className="connection-banner-icon"><Icon name="spark" size={20} /></span><div><strong>{t('Based on your shelves, not a medical recommendation.')}</strong><p>{t('Companies are grouped from inventory records. Low stock and faster-moving items appear first. Public searches do not confirm price, stock, or supplier authorization.')}</p></div></div>
    {suppliers.length > 0 ? <div className="supplier-list">{suppliers.map((supplier, index) => <article className={`panel supplier-card supplier-tone-${index % 4}`} key={supplier.company}>
      <div className="supplier-card-top"><span className="supplier-icon"><Icon name="cart" size={19} /></span><span className={`supplier-priority priority-${index % 4}`}>{t(supplier.items.some((item) => item.stock === 0) ? 'Out of stock' : 'Running low')}</span></div>
      <div className="supplier-heading" data-tour-target={index === 0 ? 'Connections' : undefined}><div><span className="panel-kicker">{t('SUGGESTED SUPPLIER')}</span><h2>{supplier.company}</h2></div><span className="supplier-medicine-count">{translateTemplate(t, supplier.items.length === 1 ? '{count} medicine to review' : '{count} medicines to review', { count: supplier.items.length })}</span></div>
      <div className="supplier-medicines">{supplier.items.slice(0, 4).map((medicine) => <div className="supplier-medicine" key={medicine.id}><MedicineProductImage medicineId={medicine.id} name={medicine.name} imageUrl={medicine.image_url} imageAvailable={medicine.image_available} variant="compact" /><div className="supplier-medicine-copy"><strong>{medicine.name}</strong><span>{medicine.brand} · {medicine.sales} {t('sold')}</span></div><span className={`stock-badge ${medicine.stock === 0 ? 'stock-zero' : 'stock-low'}`}>{medicine.stock === 0 ? t('Out of stock') : translateTemplate(t, '{count} left', { count: medicine.stock })}</span></div>)}</div>
      {supplier.items.length > 4 && <span className="supplier-extra">{translateTemplate(t, 'and {count} more low-stock medicines', { count: supplier.items.length - 4 })}</span>}
      <div className="supplier-actions">{supplier.site ? <a className="secondary-button" href={supplierSearchUrl(supplier.site, supplier.items[0].name)} target="_blank" rel="noreferrer"><Icon name="search" size={15} /> {translateTemplate(t, 'Search on {company} site', { company: supplier.site.name })} <Icon name="arrow" size={13} /></a> : <a className="secondary-button" href={`https://www.google.com/search?q=${encodeURIComponent(`${supplier.company} ${supplier.items[0].name} official website`)}`} target="_blank" rel="noreferrer"><Icon name="search" size={15} /> {t('Search supplier online')} <Icon name="arrow" size={13} /></a>}<button className="primary-button" onClick={() => onPurchase(supplier.company, supplier.items[0].id)}><Icon name="plus" size={15} /> {t('Record purchase')}</button></div>
      <span className="supplier-site-note">{supplier.site ? translateTemplate(t, 'Search is limited to {domain}; availability is not verified.', { domain: supplier.site.domain }) : t('No official company domain configured; opening a general web search.')}</span>
    </article>)}</div> : <section className="panel supplier-empty" data-tour-target="Connections"><span className="empty-icon"><Icon name="check" size={20} /></span><strong>{t('All stocked up for now.')}</strong><p>{t('Supplier suggestions will appear when medicines have 20 units or fewer.')}</p><button className="secondary-button" onClick={() => onPurchase('', medicines[0]?.id)}><Icon name="plus" size={15} /> {t('Record a purchase')}</button></section>}
    <div className="footnote-card"><span className="footnote-icon"><Icon name="alert" size={17} /></span><p><strong>{t('Purchase tracking stays with your store.')}</strong><br />{t('Recording a received purchase here adds units to inventory and saves the supplier, medicine, quantity, unit cost, and date in Purchases. Supplier links open public search results only; live supplier stock and ordering require an approved provider API.')}</p></div>
  </>
}

export default App
