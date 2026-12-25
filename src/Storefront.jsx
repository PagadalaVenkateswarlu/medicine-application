import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Activity,
  ArrowUpRight,
  Baby,
  BadgePercent,
  Camera,
  ChevronRight,
  CircleHelp,
  Database,
  Droplets,
  FileText,
  HeartPulse,
  Languages,
  Leaf,
  MapPin,
  Pill,
  Phone,
  ShieldPlus,
  Sparkles,
  Utensils,
  Users,
  Wind,
} from 'lucide-react'
import {
  applyActionCode,
  getIdTokenResult,
  onAuthStateChanged,
  reload,
  signOut,
} from '@firebase/auth'
import { apiRequest, publicApiRequest } from './lib/api'
import { getCurrentPosition } from './lib/geolocation'
import { identityPlatformAuth, isIdentityPlatformConfigured } from './lib/identityPlatform'
import { loadGoogleMapsLibraries } from './lib/googleMaps'
import { locationAddressFromGeocoder } from './lib/locationAddress'
import { loadFeatureSettings } from './lib/featureFlags'
import { useLocalization } from './lib/localization'
import { isLocalDemoBuild, isLocalDemoMode } from './lib/localDemoMode'
import { groupExactCatalogListings } from './lib/catalogPriceComparison'
import { localDemoProviderNames } from './lib/localDemoData'
import {
  customerSearchLocationChangeEvent,
  customerSearchLocationUpdateEvent,
} from './lib/customerSearchLocationEvents'
import { customerSignInOpenEvent } from './lib/customerSignInEvents'
import { followSystemTheme, getInitialTheme, savePalettePreference, saveThemePreference, themeChangeEvent } from './lib/themePreference'
import AccessibilityControls from './AccessibilityControls'
import MedicineCabinet from './MedicineCabinet'
import CaregiverAndSosPanel from './components/CaregiverAndSosPanel'
import CheckoutPaymentPanel, { getDeliveryWindows } from './components/CheckoutPaymentPanel'
import HealthcareIllustration from './components/HealthcareIllustrations'
import VisionPillScanner from './components/VisionPillScanner'
import LongitudinalHealthCard from './components/LongitudinalHealthCard'
import DoseTimelineCard from './components/DoseTimelineCard'
import HomeVitalsCard from './components/HomeVitalsCard'
import InsurancePrecheckCard from './components/InsurancePrecheckCard'
import AntiCounterfeitCard from './components/AntiCounterfeitCard'
import VoiceAssistantPanel from './components/VoiceAssistantPanel'
import ClinicalCareCards from './components/ClinicalCareCards'
import PreCheckoutClinicalShield from './components/PreCheckoutClinicalShield'
import ModernSubTabs from './components/ui/ModernSubTabs'
import SlideOverDrawer from './components/ui/SlideOverDrawer'
import CustomerFeatureWorkbench from './components/CustomerFeatureWorkbench'
import MedicineProductImage from './MedicineProductImage'
import ExactSaltSavingsBar from './components/ExactSaltSavingsBar'
import { DiagnosticServiceArtwork, HealthCategoryIllustration } from './HealthIllustration'
import { paletteOptions } from './lib/themePalettes'
import MedVBrand from './MedVBrand'
import { PhoneOtpSignIn } from './PhoneVerification'
import MedicineLabelInformation from './MedicineLabelInformation'
import ClinicVerificationApplication from './ClinicVerificationApplication'
import { clearDevAuthSession, devAuthEnabled, getDevAuthUser, isDevAuthUser, startDevAuthSession } from './lib/devAuth'
import GoogleLocationPicker from './GoogleLocationPicker'
import VoiceInputButton from './VoiceInputButton'
import { demoConditionCategories, demoImagingCategories } from './lib/demoDiagnosticCategories'
import { demoDiagnosticListings } from './lib/demoDiagnosticListings'
import { FEATURE_PHOTOS, QUICK_ORDER_PHOTOS } from './lib/featurePhotoCatalog'
import { getWhatsAppSupportUrl } from './lib/supportContact'
import {
  customerNavigationPageIds,
} from './lib/customerFeatureNavigation'
import { goBackInApp } from './utils/platformNavigation'
import './Storefront.css'

const privacyNoticeVersion = '2026-11-09-v1'
const inboxRefreshIntervalMs = 60 * 1000
const mockDeliveryStatusSequence = [
  'request_queued_mock',
  'courier_assigned_mock',
  'picked_up_mock',
  'out_for_delivery_mock',
  'delivered_mock',
]
const diagnosticCategoryById = new Map(
  [...demoImagingCategories, ...demoConditionCategories].map((category) => [category.id, category]),
)
const categoryDisplayNames = new Map([
  ['allergy', 'Allergy Essentials'],
  ['baby care', 'Baby & Child Care'],
  ['cold and cough', 'Cold, Cough & Fever'],
  ['cold & cough', 'Cold, Cough & Fever'],
  ['digestive care', 'Digestive Health Products'],
  ['eye care', 'Eye Care Essentials'],
  ['first aid', 'First Aid Essentials'],
  ['first aid and wound care', 'First Aid & Wound Care'],
  ['health devices', 'Health & Wellness Devices'],
  ['medical devices', 'Health & Wellness Devices'],
  ['nutrition', 'Nutrition & Supplements'],
  ['other', 'Other listed products'],
  ['pain relief', 'Pain Relief Essentials'],
  ['personal care', 'Personal Care Essentials'],
  ['skin care', 'Skin Care Essentials'],
  ['vitamins', 'Vitamins & Supplements'],
  ['vitamin', 'Vitamins & Supplements'],
  ['cardiac care', 'Heart & Cardiac Care'],
  ['diabetes care', 'Diabetes Care'],
  ['respiratory care', 'Respiratory Care'],
  ['neurology', 'Neurology & Brain Care'],
  ['orthopaedics', 'Orthopaedics & Bone Care'],
  ['dermatology', 'Dermatology & Skin Care'],
  ['infectious disease', 'Infectious Disease Care'],
  ['oncology', 'Cancer Care'],
  ['endocrine and metabolic', 'Endocrine & Metabolic Care'],
  ['genito urinary', 'Genito-Urinary Care'],
  ['ear nose throat', 'Ear, Nose & Throat Care'],
  ['sexual wellness', 'Sexual Wellness'],
  ['women health', 'Women’s Health'],
  ['men health', 'Men’s Health'],
  ['elder care', 'Elder Care'],
  ['pregnancy and maternal care', 'Pregnancy & Maternal Care'],
  ['dental care', 'Dental Care'],
  ['ayurvedic care', 'Ayurvedic Care'],
  ['homeopathic care', 'Homeopathic Care'],
  ['sports nutrition', 'Sports Nutrition'],
  ['vaccines', 'Vaccines'],
  ['hospital supplies', 'Hospital & Clinic Supplies'],
  ['lab and diagnostics', 'Lab & Diagnostic Products'],
])

const medicineIndustryCategories = [
  'allergy',
  'baby care',
  'cold and cough',
  'digestive care',
  'eye care',
  'first aid and wound care',
  'health devices',
  'nutrition',
  'pain relief',
  'personal care',
  'skin care',
  'vitamins',
  'cardiac care',
  'diabetes care',
  'respiratory care',
  'neurology',
  'orthopaedics',
  'dermatology',
  'infectious disease',
  'oncology',
  'endocrine and metabolic',
  'genito urinary',
  'ear nose throat',
  'sexual wellness',
  'women health',
  'men health',
  'elder care',
  'pregnancy and maternal care',
  'dental care',
  'ayurvedic care',
  'homeopathic care',
  'sports nutrition',
  'vaccines',
  'hospital supplies',
  'lab and diagnostics',
]

const healthConditionTiles = [
  { label: 'Diabetes Care', category: 'diabetes care', Icon: Droplets },
  { label: 'Cardiac Care', category: 'cardiac care', Icon: HeartPulse },
  { label: 'Stomach Care', category: 'digestive care', Icon: Utensils },
  { label: 'Pain Relief', category: 'pain relief', Icon: Pill },
  { label: 'Liver Care', category: 'liver care', Icon: Activity },
  { label: 'Respiratory', category: 'respiratory care', Icon: Wind },
  { label: 'Cold & Immunity', category: 'cold and cough', Icon: ShieldPlus },
  { label: 'Skin Care', category: 'skin care', Icon: Sparkles },
  { label: 'Baby Care', category: 'baby care', Icon: Baby },
  { label: 'Ayurveda', category: 'ayurvedic care', Icon: Leaf },
]

const careHubTabs = [
  { id: 'cabinet', label: 'Cabinet & Reminders' },
  { id: 'caregiver', label: 'Caregiver & Offline SOS' },
  { id: 'labs', label: 'Labs & Vitals' },
  { id: 'ai', label: 'AI Care & Consents' },
]

const categoryIllustrationKinds = [
  ['allergy', 'allergy'],
  ['anaemia', 'anaemia'],
  ['baby', 'baby'],
  ['bone', 'bone'],
  ['cancer', 'cancer'],
  ['diabetes', 'diabetes'],
  ['device', 'device'],
  ['digestive', 'digestive'],
  ['eye', 'eye'],
  ['fever', 'fever'],
  ['fertility', 'fertility'],
  ['heart', 'heart'],
  ['cardiac', 'heart'],
  ['hormone', 'hormones'],
  ['immunity', 'immunity'],
  ['kidney', 'kidney'],
  ['liver', 'liver'],
  ['lung', 'lungs'],
  ['pain', 'pain-relief'],
  ['neurology', 'brain'],
  ['brain', 'brain'],
  ['orthopaedic', 'bone'],
  ['dermatology', 'skin-care'],
  ['infectious', 'immunity'],
  ['oncology', 'cancer'],
  ['endocrine', 'hormones'],
  ['metabolic', 'hormones'],
  ['genito', 'prostate'],
  ['ear', 'health-package'],
  ['sexual', 'fertility'],
  ['women', 'pregnancy'],
  ['men', 'health-package'],
  ['elder', 'health-package'],
  ['pregnancy', 'pregnancy'],
  ['prostate', 'prostate'],
  ['skin', 'skin-care'],
  ['thyroid', 'thyroid'],
  ['vitamin', 'vitamins'],
  ['sports', 'vitamins'],
  ['vaccine', 'immunity'],
  ['hospital', 'health-package'],
  ['clinic', 'health-package'],
  ['lab', 'device'],
  ['diagnostic', 'device'],
  ['dental', 'health-package'],
  ['ayurvedic', 'health-package'],
  ['homeopathic', 'health-package'],
]

function getCategoryIllustrationKind(category = '') {
  const normalized = category.toLocaleLowerCase()
  return categoryIllustrationKinds.find(([match]) => normalized.includes(match))?.[1] || 'health-package'
}

function getMedicineSubcategory(medicine) {
  return medicine.generic?.trim()
    || medicine.brand?.trim()
    || medicine.category?.trim()
    || 'Other listed products'
}

function getCareHubTabFromUrl() {
  const requestedTab = new URLSearchParams(window.location.search).get('tab')
  return getCareHubTabFromUrlValue(requestedTab)
}

function getCareHubTabFromUrlValue(requestedTab) {
  if (['family-care', 'cabinet', 'refill'].includes(requestedTab)) return 'cabinet'
  if (['caregiver', 'offline-sos', 'sos'].includes(requestedTab)) return 'caregiver'
  if (['labs', 'report', 'biomarkers'].includes(requestedTab)) return 'labs'
  if (['abdm', 'clinic-qr', 'insurance', 'teleconsult', 'consults'].includes(requestedTab)) return 'ai'
  return 'ai'
}

function CareHubTabNavigation({ tabs, activeTab, onSelect }) {
  return (
    <>
      <ModernSubTabs
        label="Care and records sections"
        value={activeTab}
        onChange={onSelect}
        tabs={tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          controls: `care-panel-${tab.id}`,
        }))}
      />
    </>
  )
}

function getStorefrontRouteFromLocation() {
  const searchParams = new URLSearchParams(window.location.search)
  const page = searchParams.get('page')
  if (window.location.pathname === '/awareness') {
    return { page: 'home', category: null, pharmacyId: '' }
  }
  if (window.location.pathname === '/cabinet') {
    return { page: 'cabinet', category: null, pharmacyId: '' }
  }
  if (window.location.pathname === '/orders') {
    return { page: 'requests', category: null, pharmacyId: '' }
  }
  if (window.location.pathname === '/health-hub') {
    return { page: 'care', category: null, pharmacyId: '' }
  }
  if (window.location.pathname === '/account') {
    return {
      page: searchParams.get('tab') === 'orders' ? 'requests' : 'account',
      category: null,
      pharmacyId: '',
    }
  }
  if (page === 'diagnostic-category') {
    const category = diagnosticCategoryById.get(searchParams.get('category'))
    return category && isLocalDemoBuild()
      ? { page, category }
      : { page: 'care', category: null }
  }
  const resolvedPage = customerNavigationPageIds.has(page) ? page : 'home'
  return {
    page: resolvedPage,
    category: null,
    pharmacyId: resolvedPage === 'pharmacies' ? searchParams.get('pharmacy') || '' : '',
    medicineId: resolvedPage === 'pharmacies' ? searchParams.get('medicine') || '' : '',
  }
}

function returnToCustomerHome() {
  const url = new URL(window.location.href)
  if (url.pathname === '/account') url.pathname = '/shop'
  url.hash = ''
  window.history.replaceState(window.history.state, document.title, `${url.pathname}${url.search}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

function getCategoryDisplayName(category) {
  const normalized = category.trim().replace(/[\s_-]+/g, ' ').toLocaleLowerCase()
  return categoryDisplayNames.get(normalized) || category.replaceAll('_', ' ').trim()
}

function getStorefrontMedicineMrp(medicine) {
  const value = medicine.mrp ?? medicine.mrp_price ?? medicine.max_retail_price
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null
}

function getStorefrontMedicinePack(medicine) {
  return medicine.pack_size || medicine.pack || medicine.pack_description || null
}

function getStorefrontMedicineDosageForm(medicine) {
  return medicine.dosage_form || medicine.form || null
}

function getOrderItemSummary(order) {
  if (order.sourcing_medicine_name) {
    return `${order.sourcing_quantity} × ${order.sourcing_medicine_name}`
  }
  return order.items.map((item) => {
    const preferences = [
      item.requested_days_supply === 90 ? '90-day supply review requested' : '',
      item.refill_reminder_days_before === 5 ? '5-day refill reminder requested' : '',
      item.storage_type === 'COLD_CHAIN' ? 'cold-chain handling required' : '',
    ].filter(Boolean)
    return `${item.quantity} × ${item.name}${preferences.length ? ` (${preferences.join(', ')})` : ''}`
  }).join(', ')
}

function getFulfillmentSummary(order) {
  if (order.fulfillment_preference === 'store_pickup') {
    return `Counter pickup requested · ${order.requested_fulfillment_window || '15-minute preparation requested'} · pharmacy confirmation required`
  }
  if (order.fulfillment_preference === 'home_delivery') {
    return `Home delivery requested${order.requested_fulfillment_window ? ` · ${order.requested_fulfillment_window}` : ''} · pharmacy confirmation required`
  }
  return ''
}

function isLocationPermissionDenied(error) {
  return error?.code === 1
    || error?.code === 'OS-PLUG-GLOC-0003'
    || error?.code === error?.PERMISSION_DENIED
}

function isLocationTimeout(error) {
  return error?.code === 3
    || error?.code === 'OS-PLUG-GLOC-0010'
    || error?.code === error?.TIMEOUT
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

function downloadInvoice(order) {
  if (!order.bill) return
  const bill = order.bill
  const rows = bill.items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${item.quantity}</td><td>₹${escapeHtml(item.unit_price)}</td><td>₹${escapeHtml(item.amount)}</td></tr>`).join('')
  const fulfillmentText = order.fulfillment_preference === 'store_pickup'
    ? `Counter pickup requested; ${order.requested_fulfillment_window || '15-minute preparation requested'}; timing requires pharmacy confirmation.`
    : `${order.delivery_address || 'Delivery address not supplied'}${order.requested_fulfillment_window ? ` · Preferred window: ${order.requested_fulfillment_window}` : ''}`
  const documentText = `<!doctype html><html><meta charset="utf-8"><title>Invoice ${order.id}</title><body><h1>Electronic bill · Request #${order.id}</h1><h2>${escapeHtml(bill.store.name)}</h2><p>${escapeHtml(bill.store.address)}<br>${escapeHtml(bill.store.region)}<br>${escapeHtml(bill.store.phone)} · ${escapeHtml(bill.store.email)}</p><p>Customer: ${escapeHtml(order.customer_name)} · ${escapeHtml(order.customer_email)}<br>Fulfillment: ${escapeHtml(fulfillmentText)}</p><table border="1" cellpadding="8" cellspacing="0"><thead><tr><th>Medicine</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><p>Subtotal: ₹${escapeHtml(bill.subtotal)}<br>Delivery: ₹${escapeHtml(bill.delivery_fee)}<br>Tax: ₹${escapeHtml(bill.tax_amount)}<br><strong>Total: ₹${escapeHtml(bill.total)}</strong></p><h3>Payment details</h3><p>${escapeHtml(bill.payment_details).replace(/\n/g, '<br>')}</p><p>${escapeHtml(bill.payment_note)}</p><small>Issued ${escapeHtml(new Date(bill.issued_at).toLocaleString('en-IN'))}. Prescription medicines require pharmacist approval.</small></body></html>`
  const url = URL.createObjectURL(new Blob([documentText], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `medicine-store-invoice-${order.id}.html`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function loadCatalog(query = '', region = '', aiAssist = false, category = '') {
  const body = {
    query: query.trim(),
    region: region.trim(),
    ai_assist: aiAssist,
    category,
  }
  if (isLocalDemoBuild()) {
    const result = await publicApiRequest('/api/public/catalog', { method: 'POST', body })
    if (!Array.isArray(result)) throw new Error('Medicine search returned an invalid catalog. Please try again.')
    return isLocalDemoBuild() ? result : result.filter((store) => store?.demo_only !== true)
  }
  if (aiAssist) {
    const result = await apiRequest('/api/public/catalog', { method: 'POST', body })
    if (!Array.isArray(result)) throw new Error('Medicine search returned an invalid catalog. Please try again.')
    return isLocalDemoBuild() ? result : result.filter((store) => store?.demo_only !== true)
  }
  const response = await fetch('/api/public/catalog', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const contentType = response.headers.get('content-type') || ''
  let result
  if (contentType.includes('application/json')) {
    try {
      result = await response.json()
    } catch {
      throw new Error(`Medicine search returned an invalid response (HTTP ${response.status}). Please try again.`)
    }
  } else if (!response.ok) {
    throw new Error(`Medicine search is temporarily unavailable (HTTP ${response.status}). Please try again shortly.`)
  } else {
    throw new Error('Medicine search returned an unexpected response. Please refresh and try again.')
  }
  if (!response.ok) throw new Error(result?.detail || 'Could not load the medicine catalog.')
  if (!Array.isArray(result)) throw new Error('Medicine search returned an invalid catalog. Please try again.')
  return isLocalDemoBuild() ? result : result.filter((store) => store?.demo_only !== true)
}

async function loadNearbyCatalog(query, location, aiAssist, category = '') {
  const result = await publicApiRequest('/api/public/catalog/nearby', {
    method: 'POST',
    body: {
      query: query.trim(),
      latitude: location.latitude,
      longitude: location.longitude,
      ai_assist: aiAssist,
      category,
    },
  })
  if (!Array.isArray(result)) throw new Error('Nearby pharmacy search returned an invalid catalog. Please try again.')
  return isLocalDemoBuild() ? result : result.filter((store) => store?.demo_only !== true)
}

async function loadCatalogCategories(region, location = null) {
  const body = location
    ? { latitude: location.latitude, longitude: location.longitude }
    : { region: region.trim() }
  const result = await publicApiRequest('/api/public/catalog/categories', {
    method: 'POST',
    body,
  })
  if (!Array.isArray(result) || result.some((category) => typeof category !== 'string')) {
    throw new Error('Pharmacy product categories returned an invalid response. Please try again.')
  }
  return result
}

async function loadMedicineSuggestions(query, region, location, signal) {
  const body = { query: query.trim() }
  if (location) {
    body.latitude = location.latitude
    body.longitude = location.longitude
  } else {
    body.region = region.trim()
  }
  const result = await publicApiRequest('/api/public/catalog/suggestions', {
    method: 'POST',
    body,
    signal,
  })
  if (
    !Array.isArray(result?.suggestions)
    || result.suggestions.some((suggestion) => typeof suggestion !== 'string')
    || (result.correction !== null && typeof result.correction !== 'string')
  ) {
    throw new Error('Medicine suggestions returned an invalid response. You can still search the name you entered.')
  }
  return result
}

function medicineSuggestionKey(query, region, nearbyMode, nearbyLocation) {
  const locationKey = nearbyMode && nearbyLocation
    ? `nearby:${nearbyLocation.latitude}:${nearbyLocation.longitude}`
    : `region:${region.trim().toLocaleLowerCase()}`
  return `${locationKey}:${query.trim().toLocaleLowerCase()}`
}

function highlightMedicineSuggestion(name, query) {
  const term = query.trim()
  const matchStart = term ? name.toLocaleLowerCase().indexOf(term.toLocaleLowerCase()) : -1
  if (matchStart < 0) return name
  const matchEnd = matchStart + term.length
  return <>
    {name.slice(0, matchStart)}
    <mark className="storefront-suggestion-match">{name.slice(matchStart, matchEnd)}</mark>
    {name.slice(matchEnd)}
  </>
}

function isDemoStore(store) {
  return store.name?.startsWith('DEMO ONLY -')
    || store.address?.startsWith('DEMO ONLY -')
    || store.medicines?.some((medicine) => medicine.name?.startsWith('DEMO -'))
}

function getPharmacyMapUrl(store) {
  const hasCoordinates = Number.isFinite(store.latitude) && Number.isFinite(store.longitude)
  const query = hasCoordinates
    ? `${store.latitude},${store.longitude}`
    : [store.address, store.region, store.postal_code].filter(Boolean).join(', ') || store.name
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

function getDirectionsUrl(store) {
  const hasCoordinates = Number.isFinite(store.latitude) && Number.isFinite(store.longitude)
  const destination = hasCoordinates
    ? `${store.latitude},${store.longitude}`
    : [store.address, store.region, store.postal_code].filter(Boolean).join(', ')
  return destination
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
    : ''
}

function CustomerThemeControls({ theme, palette, paletteOpen, paletteRef, paletteMenuRef, onToggleTheme, onTogglePalette, onChoosePalette, showTheme = true }) {
  const { t } = useLocalization()
  const themeAction = t(theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode')
  const [paletteMenuPosition, setPaletteMenuPosition] = useState(null)

  useLayoutEffect(() => {
    if (!paletteOpen) return undefined

    function updatePaletteMenuPosition() {
      const toggle = paletteRef.current?.querySelector('.storefront-palette-toggle')
      const menu = paletteMenuRef.current
      if (!toggle || !menu) return

      const toggleRect = toggle.getBoundingClientRect()
      const menuRect = menu.getBoundingClientRect()
      const left = Math.max(8, Math.min(window.innerWidth - menuRect.width - 8, toggleRect.right - menuRect.width))
      const belowTop = toggleRect.bottom + 8
      const top = belowTop + menuRect.height <= window.innerHeight - 8
        ? belowTop
        : Math.max(8, toggleRect.top - menuRect.height - 8)

      setPaletteMenuPosition((current) => (
        current?.left === left && current?.top === top ? current : { left, top }
      ))
    }

    updatePaletteMenuPosition()
    window.addEventListener('resize', updatePaletteMenuPosition)
    document.addEventListener('scroll', updatePaletteMenuPosition, true)
    return () => {
      window.removeEventListener('resize', updatePaletteMenuPosition)
      document.removeEventListener('scroll', updatePaletteMenuPosition, true)
    }
  }, [paletteOpen, paletteMenuRef, paletteRef])

  return <>
    {showTheme && <button
      type="button"
      className="storefront-button secondary storefront-theme-toggle"
      aria-label={themeAction}
      aria-pressed={theme === 'dark'}
      title={themeAction}
      onClick={onToggleTheme}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24">
        {theme === 'light'
          ? <path d="M20.2 15.8A8.5 8.5 0 0 1 8.2 3.8 8.5 8.5 0 1 0 20.2 15.8Z" />
          : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>}
      </svg>
    </button>}
    <div className="storefront-palette-wrap" ref={paletteRef}>
      <button
        type="button"
        className="storefront-button secondary storefront-palette-toggle"
        aria-label={t('Choose color palette')}
        aria-expanded={paletteOpen}
        title={t('Choose color palette')}
        onClick={onTogglePalette}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M12 3a9 9 0 1 0 0 18h1.3a1.7 1.7 0 0 0 1.2-2.9 1.4 1.4 0 0 1 1-2.4h1.1A4.4 4.4 0 0 0 21 11.3C21 6.7 17 3 12 3Z" />
          <circle cx="7.5" cy="11.5" r="1" /><circle cx="10" cy="7.5" r="1" /><circle cx="14.5" cy="7.5" r="1" />
        </svg>
      </button>
    </div>
      {paletteOpen && createPortal(
        <div
          ref={paletteMenuRef}
          className={`storefront-palette-menu${theme === 'dark' ? ' storefront-theme-dark' : ''}`}
          style={paletteMenuPosition
            ? { left: `${paletteMenuPosition.left}px`, top: `${paletteMenuPosition.top}px` }
            : { visibility: 'hidden' }}
        >
          <strong>{t('Customer colors')}</strong>
          <span>{t('Choose an accent palette')}</span>
          {paletteOptions.map(([value, label, color]) => <button
            key={value}
            type="button"
            className={palette === value ? 'selected' : ''}
            aria-pressed={palette === value}
            onClick={() => onChoosePalette(value)}
          >
            <i style={{ background: color }} />{label}{palette === value && <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>}
          </button>)}
        </div>,
        document.body,
      )}
  </>
}

function StorefrontActionIcon({ name }) {
  const paths = {
    account: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
    care: <><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /><path d="M8 12h2l1-2 2 4 1-2h2" /></>,
    requests: <><path d="M8 4h8l3 3v13H5V4h3Z" /><path d="M9 10h6m-6 4h6m-6 4h4M9 4v3h7" /></>,
    chat: <><path d="M4 5h16v12H9l-5 4V5Z" /><path d="M8 10h8m-8 3h5" /></>,
    pharmacy: <><path d="M3 10h18v10H3zM2 10l2-6h16l2 6" /><path d="M8 20v-6h8v6m-4-10v-4m-2 2h4" /></>,
    review: <><path d="M7 4h10l3 3v13H5V4h2Z" /><path d="M9 11h6m-6 4h3m4-8h3m-2 5 1.5 1.5L20 11" /></>,
    privacy: <><path d="M12 3 19 6v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Z" /><path d="m9 12 2 2 4-5" /></>,
    boundaries: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9a2.5 2.5 0 1 1 4.4 1.6c-1.1 1.1-2 1.3-2 3m0 3h.1" /></>,
    payments: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18m-14 5h4" /></>,
    bank: <><path d="m3 9 9-5 9 5M5 10v8m4-8v8m6-8v8m4-8v8M3 19h18M2 21h20" /></>,
  }

  return <svg className="storefront-action-icon" aria-hidden="true" viewBox="0 0 24 24">{paths[name]}</svg>
}

function StorefrontCategoryIcon({ category }) {
  const kind = getCategoryIllustrationKind(category)
  return <span className="storefront-category-icon"><HealthCategoryIllustration kind={kind} /></span>
}

function StorefrontWelcomeIllustrationCreative() {
  return <svg className="storefront-welcome-illustration" viewBox="0 0 900 300" role="img" aria-label="Creative illustration of a connected neighborhood pharmacy experience">
    <defs>
      <linearGradient id="creative-welcome-bg" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#e8f7f1" />
        <stop offset=".58" stopColor="#f6f5ee" />
        <stop offset="1" stopColor="#e8eefb" />
      </linearGradient>
      <linearGradient id="creative-welcome-store" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#38a889" />
        <stop offset="1" stopColor="#126b5c" />
      </linearGradient>
      <linearGradient id="creative-welcome-route" x1="0" y1="0" x2="1" y2="0">
        <stop stopColor="#76b69b" />
        <stop offset="1" stopColor="#8e9dc9" />
      </linearGradient>
      <filter id="creative-welcome-shadow" x="-40%" y="-40%" width="180%" height="180%">
        <feDropShadow dx="0" dy="9" stdDeviation="9" floodColor="#315846" floodOpacity=".16" />
      </filter>
    </defs>
    <rect x="8" y="8" width="884" height="284" rx="34" fill="url(#creative-welcome-bg)" />
    <circle cx="745" cy="66" r="94" fill="#fff" opacity=".38" />
    <circle cx="120" cy="265" r="76" fill="#fff" opacity=".36" />
    <path d="M381 225c88 7 110-88 206-68 60 12 70 68 148 53" fill="none" stroke="url(#creative-welcome-route)" strokeDasharray="8 12" strokeLinecap="round" strokeWidth="5" />
    <g opacity=".62" fill="#fff">
      <path d="M494 85h48v98h-48zM548 110h57v73h-57zM773 105h38v78h-38z" />
      <path d="M504 99h10v13h-10zm20 0h10v13h-10zm-20 23h10v13h-10zm20 0h10v13h-10zm35 2h10v13h-10zm21 0h10v13h-10zm-21 22h10v13h-10zm21 0h10v13h-10z" fill="#b5cec2" />
    </g>
    <g filter="url(#creative-welcome-shadow)">
      <rect x="86" y="88" width="285" height="155" rx="20" fill="#fff" />
      <path d="M86 129h285v20H86z" fill="#f1bc72" />
      <path d="M86 129h47v20H86zm95 0h47v20h-47zm95 0h48v20h-48z" fill="#fff6e8" />
      <path d="M111 104h235l-21-30H132z" fill="url(#creative-welcome-store)" />
      <rect x="112" y="149" width="233" height="94" rx="5" fill="#f4faf6" />
      <rect x="136" y="167" width="82" height="76" rx="8" fill="#dcefe6" />
      <path d="M171 180v49m-24-24h48" stroke="#16836e" strokeLinecap="round" strokeWidth="9" />
      <rect x="235" y="165" width="86" height="78" rx="7" fill="#d7e5ef" />
      <path d="M235 178h86m-86 12h86" stroke="#fff" strokeWidth="6" />
      <path d="M253 225v-20m20 20v-28m20 28v-15" stroke="#7195b4" strokeLinecap="round" strokeWidth="8" />
      <rect x="180" y="51" width="100" height="26" rx="13" fill="#fff" />
      <path d="M198 58v12m-6-6h12" stroke="#21836d" strokeLinecap="round" strokeWidth="3" />
      <path d="M220 60h42m-42 7h30" stroke="#8ba99a" strokeLinecap="round" strokeWidth="3" />
    </g>
    <g filter="url(#creative-welcome-shadow)">
      <circle cx="582" cy="124" r="28" fill="#fff" stroke="#8bbba4" strokeWidth="5" />
      <path d="M582 110v28m-14-14h28" stroke="#e77e6e" strokeLinecap="round" strokeWidth="6" />
      <path d="M582 152c0 23 26 34 26 54a26 26 0 1 1-52 0c0-20 26-31 26-54Z" fill="#287d69" />
      <circle cx="582" cy="205" r="8" fill="#fff" />
    </g>
    <g filter="url(#creative-welcome-shadow)">
      <rect x="663" y="133" width="163" height="102" rx="18" fill="#fff" />
      <rect x="679" y="149" width="52" height="68" rx="12" fill="#eaf5ee" />
      <rect x="745" y="149" width="65" height="8" rx="4" fill="#719786" />
      <rect x="745" y="166" width="49" height="7" rx="3.5" fill="#d2dfd8" />
      <rect x="745" y="185" width="57" height="7" rx="3.5" fill="#d2dfd8" />
      <path d="M705 164v38m-19-19h38" stroke="#21836d" strokeLinecap="round" strokeWidth="7" />
      <path d="M756 207h46" stroke="#edb46f" strokeLinecap="round" strokeWidth="7" />
    </g>
    <g fill="#fff" stroke="#8bbba4" strokeWidth="3">
      <circle cx="410" cy="83" r="16" /><path d="M410 74v18m-9-9h18" />
      <circle cx="851" cy="86" r="14" /><path d="M851 78v16m-8-8h16" />
    </g>
  </svg>
}

function StorefrontWelcomeIllustration() {
  return <StorefrontWelcomeIllustrationCreative />
}

function StorefrontLocationCareIllustration() {
  return <svg className="storefront-location-care-illustration" viewBox="0 0 720 230" aria-hidden="true">
    <defs>
      <linearGradient id="location-care-bg" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#e4f4eb" />
        <stop offset=".58" stopColor="#f7f1e8" />
        <stop offset="1" stopColor="#e8eef8" />
      </linearGradient>
      <linearGradient id="location-care-awning" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#54b394" />
        <stop offset="1" stopColor="#167664" />
      </linearGradient>
      <filter id="location-care-shadow" x="-30%" y="-30%" width="160%" height="170%">
        <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#315846" floodOpacity=".14" />
      </filter>
    </defs>
    <rect width="720" height="230" rx="24" fill="url(#location-care-bg)" />
    <circle cx="605" cy="48" r="52" fill="#fff" opacity=".58" />
    <path d="M0 176c100-40 176 8 268-7 93-15 143-43 240-20 87 20 141 1 212-18v99H0Z" fill="#d5eadc" opacity=".72" />
    <path d="M126 174c61-42 121-42 190 0s112 38 178-4" fill="none" stroke="#81b7a0" strokeDasharray="7 11" strokeLinecap="round" strokeWidth="4" />
    <g filter="url(#location-care-shadow)">
      <rect x="454" y="75" width="184" height="105" rx="13" fill="#fff" />
      <path d="M444 83h204l-17-31H461Z" fill="url(#location-care-awning)" />
      <path d="M462 83h36v19h-36zm72 0h36v19h-36zm72 0h32v19h-32z" fill="#fff4e3" />
      <rect x="475" y="110" width="49" height="70" rx="7" fill="#e5f3eb" />
      <path d="M500 122v34m-17-17h34" stroke="#16836e" strokeLinecap="round" strokeWidth="7" />
      <rect x="543" y="111" width="72" height="8" rx="4" fill="#87a99a" />
      <rect x="543" y="129" width="57" height="7" rx="3.5" fill="#d5e1da" />
      <rect x="543" y="146" width="64" height="7" rx="3.5" fill="#d5e1da" />
    </g>
    <g filter="url(#location-care-shadow)">
      <circle cx="192" cy="111" r="22" fill="#f3c9a8" />
      <path d="M168 109c0-20 11-32 26-32 12 0 22 9 23 25-8-4-15-10-19-17-6 10-17 17-30 18Z" fill="#354d43" />
      <path d="M154 174c2-29 17-44 38-44s36 15 38 44Z" fill="#d98670" />
      <path d="M182 142h19v32h-19z" fill="#fff" />
      <path d="M192 149v18m-9-9h18" stroke="#30846d" strokeLinecap="round" strokeWidth="4" />
    </g>
    <g filter="url(#location-care-shadow)">
      <circle cx="358" cy="106" r="25" fill="#fff" stroke="#89bba3" strokeWidth="5" />
      <path d="M358 93v26m-13-13h26" stroke="#e77e6e" strokeLinecap="round" strokeWidth="5" />
      <path d="M358 132c0 20 22 29 22 46a22 22 0 1 1-44 0c0-17 22-26 22-46Z" fill="#287d69" />
      <circle cx="358" cy="178" r="6" fill="#fff" />
    </g>
    <g fill="#fff" stroke="#8bbba4" strokeWidth="3">
      <circle cx="83" cy="70" r="13" /><path d="M83 63v14m-7-7h14" />
      <circle cx="674" cy="120" r="11" /><path d="M674 114v12m-6-6h12" />
    </g>
    <path d="M91 196c7-18 17-26 30-26m-9 28c6-11 13-16 23-17m500 13c-5-17-14-25-27-27m10 30c-5-10-11-15-20-17" fill="none" stroke="#78a88a" strokeLinecap="round" strokeWidth="4" />
  </svg>
}

export function StorefrontWelcomeIllustrationLegacy() {
  return <svg className="storefront-welcome-illustration" viewBox="0 0 620 520" role="img" aria-label="Illustration of a pharmacist helping a family find care and medicines">
    <defs>
      <linearGradient id="welcome-bg" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#edf8f2" />
        <stop offset=".48" stopColor="#f8f4ee" />
        <stop offset="1" stopColor="#e5edf7" />
      </linearGradient>
      <linearGradient id="welcome-platform" x1="0" y1="0" x2=".8" y2="1">
        <stop stopColor="#fff" />
        <stop offset="1" stopColor="#dce9e2" />
      </linearGradient>
      <linearGradient id="welcome-green" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#64c4a3" />
        <stop offset="1" stopColor="#1d7562" />
      </linearGradient>
      <linearGradient id="welcome-peach" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#ffd8bd" />
        <stop offset="1" stopColor="#dd9d7d" />
      </linearGradient>
      <radialGradient id="welcome-glow">
        <stop stopColor="#fff" stopOpacity=".95" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
      <filter id="welcome-shadow" x="-40%" y="-40%" width="180%" height="180%">
        <feDropShadow dx="0" dy="16" stdDeviation="14" floodColor="#315846" floodOpacity=".16" />
      </filter>
      <filter id="welcome-card-shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#315846" floodOpacity=".13" />
      </filter>
    </defs>
    <rect x="12" y="12" width="596" height="496" rx="44" fill="url(#welcome-bg)" />
    <circle cx="310" cy="248" r="190" fill="url(#welcome-glow)" opacity=".75" />
    <g opacity=".58" fill="none" stroke="#a7c2b3" strokeLinecap="round" strokeWidth="2">
      <path d="M72 135c70-66 158-91 264-76 92 13 150 58 208 109" />
      <path d="M72 135l18-52m-18 52 53-5" />
      <path d="M544 168l30-38m-30 38 49 16" />
    </g>
    <ellipse cx="310" cy="438" rx="238" ry="48" fill="#b9d1c4" opacity=".42" />
    <path d="m168 406 142-84 142 84-142 82Z" fill="url(#welcome-platform)" stroke="#cadbd1" strokeWidth="3" />
    <path d="m310 322 142 84v30l-142 52Z" fill="#c1d5ca" opacity=".72" />
    <path d="m168 406 142 82v30l-142-82Z" fill="#dae7df" />
    <g filter="url(#welcome-card-shadow)">
      <g transform="translate(88 162)">
        <rect width="112" height="84" rx="18" fill="#fff" />
        <circle cx="28" cy="28" r="18" fill="#edf6f1" />
        <path d="M28 18v20m-10-10h20" stroke="#af6a82" strokeLinecap="round" strokeWidth="5" />
        <rect x="58" y="20" width="36" height="8" rx="4" fill="#8da899" />
        <rect x="58" y="36" width="28" height="7" rx="3.5" fill="#d1ddd5" />
        <path d="M20 61c22-12 45-12 70-1" fill="none" stroke="#d7e4dc" strokeLinecap="round" strokeWidth="5" />
      </g>
      <g transform="translate(420 138)">
        <rect width="112" height="86" rx="18" fill="#fff" />
        <rect x="16" y="16" width="80" height="54" rx="10" fill="#eef4fa" />
        <path d="M28 56V38m13 18V30m13 26V42m13 14V34" stroke="#7294a9" strokeLinecap="round" strokeWidth="7" />
      </g>
      <g transform="translate(70 300)">
        <rect width="126" height="74" rx="18" fill="#fff" />
        <circle cx="28" cy="37" r="17" fill="#f5eadf" />
        <path d="M28 26c-8 7-10 14-5 21m5-21c8 7 10 14 5 21" fill="none" stroke="#c68a58" strokeLinecap="round" strokeWidth="4" />
        <rect x="57" y="23" width="50" height="8" rx="4" fill="#9eb6aa" />
        <rect x="57" y="39" width="38" height="7" rx="3.5" fill="#d2ddd6" />
      </g>
      <g transform="translate(426 286)">
        <rect width="124" height="76" rx="18" fill="#fff" />
        <circle cx="28" cy="38" r="18" fill="#edf6f1" />
        <path d="M28 26v24m-12-12h24" stroke="#3d9278" strokeLinecap="round" strokeWidth="5" />
        <rect x="57" y="24" width="48" height="8" rx="4" fill="#9eb6aa" />
        <rect x="57" y="40" width="36" height="7" rx="3.5" fill="#d2ddd6" />
      </g>
    </g>
    <g filter="url(#welcome-shadow)">
      <path d="M276 172c18-22 60-22 78 0l24 118H252Z" fill="url(#welcome-green)" />
      <circle cx="315" cy="126" r="34" fill="url(#welcome-peach)" />
      <path d="M281 126c4-34 24-48 50-38 18 7 25 22 20 42-18-12-42-13-70-4Z" fill="#263d35" />
      <path d="M283 116c-4 26 8 43 32 46 25 3 43-13 43-38-18-5-43-8-75-8Z" fill="#edc29f" />
      <path d="M296 198h38l18 92h-74Z" fill="#f8fcfa" />
      <path d="M315 198v92" stroke="#b8d1c2" strokeWidth="4" />
      <circle cx="315" cy="225" r="9" fill="#b88970" />
      <path d="M315 235v34" stroke="#397c68" strokeLinecap="round" strokeWidth="5" />
      <circle cx="315" cy="270" r="6" fill="#397c68" />
      <path d="M276 210c-28 20-45 52-45 86m148-86c28 20 45 52 45 86" fill="none" stroke="#edc29f" strokeLinecap="round" strokeWidth="18" />
      <g transform="rotate(-12 212 306)">
        <rect x="190" y="278" width="52" height="82" rx="12" fill="#fff" stroke="#c7a292" strokeWidth="4" />
        <path d="M202 301h28m-28 16h22m-22 16h28" stroke="#c48d73" strokeLinecap="round" strokeWidth="4" />
      </g>
      <g transform="rotate(12 418 306)">
        <rect x="388" y="278" width="52" height="82" rx="12" fill="#fff" stroke="#c7a292" strokeWidth="4" />
        <path d="M400 301h28m-28 16h22m-22 16h28" stroke="#c48d73" strokeLinecap="round" strokeWidth="4" />
      </g>
    </g>
    <g filter="url(#welcome-card-shadow)">
      <circle cx="196" cy="360" r="29" fill="#efb19c" />
      <path d="M176 356c4-24 32-28 42-8-14 1-27 8-35 18Z" fill="#66524b" />
      <path d="M170 382c14-12 38-12 52 0l14 66h-80Z" fill="#df9da9" />
      <path d="m164 448-12 45m64-45 16 45" stroke="#52708a" strokeLinecap="round" strokeWidth="22" />
      <path d="M222 396c18 12 24 29 20 48" fill="none" stroke="#efb19c" strokeLinecap="round" strokeWidth="12" />
      <circle cx="434" cy="360" r="29" fill="#dcae87" />
      <path d="M414 356c5-23 31-28 42-7-15 0-28 8-37 17Z" fill="#3e554b" />
      <path d="M408 382c14-12 38-12 52 0l14 66h-80Z" fill="#77aaa0" />
      <path d="m402 448-12 45m64-45 16 45" stroke="#6d5d72" strokeLinecap="round" strokeWidth="22" />
      <path d="M408 396c-18 12-24 29-20 48" fill="none" stroke="#dcae87" strokeLinecap="round" strokeWidth="12" />
    </g>
    <g fill="#fff" stroke="#c4d6cc" strokeWidth="3">
      <circle cx="112" cy="92" r="18" />
      <circle cx="512" cy="92" r="18" />
      <circle cx="536" cy="246" r="14" />
      <circle cx="84" cy="248" r="14" />
    </g>
    <g fill="none" stroke="#91afa0" strokeLinecap="round" strokeWidth="4">
      <path d="M112 83v18m-9-9h18" />
      <path d="M512 83v18m-9-9h18" />
      <path d="M536 238v16m-8-8h16" />
      <path d="M84 240v16m-8-8h16" />
    </g>
  </svg>
}

function QuickOrderVisual({ visualId }) {
  const { t } = useLocalization()
  const photo = FEATURE_PHOTOS[QUICK_ORDER_PHOTOS[visualId]]

  return <figure className="storefront-quick-order-visual">
    <img src={photo.src} alt={photo.alt} loading="lazy" decoding="async" />
    <figcaption>{t('Example photo. Not a listed pharmacy or service provider.')}</figcaption>
  </figure>
}

function StorefrontHeroIllustration() {
  return <figure className="storefront-hero-figure">
    <img
      className="storefront-hero-illustration"
      src="/images/hero-care-scene.jpg"
      alt="A neighbourhood pharmacist handing a medicine bag to a customer outside a local pharmacy"
      width="1152"
      height="864"
      loading="eager"
      decoding="async"
    />
    <figcaption>Illustration · not a listed pharmacy</figcaption>
  </figure>
}

function CustomerSessionActions({ customerName, onSignOut }) {
  const { t } = useLocalization()
  return <div className="storefront-customer-session">
    <span className="storefront-customer-name" id="customer-profile">{customerName}</span>
    <button type="button" className="storefront-button secondary storefront-sign-out-icon" onClick={onSignOut} aria-label={t('Sign out {customerName}').replace('{customerName}', customerName)} title={t('Sign out')}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M13 16l4-4-4-4m4 4H3m11-9h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" /></svg>
      <span>{t('Sign out')}</span>
    </button>
  </div>
}

function CustomerRequestCartButton({ count, onClick }) {
  const { t } = useLocalization()
  const label = t('Request cart, {count} items').replace('{count}', count)
  return <button
    type="button"
    className="storefront-button secondary storefront-header-cart"
    onClick={onClick}
    aria-label={label}
    title={label}
  >
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 1.9-1.4L22 8H6" />
      <circle cx="10" cy="20" r="1" />
      <circle cx="18" cy="20" r="1" />
    </svg>
    <small aria-hidden="true">{count}</small>
  </button>
}

function CustomerAccountPanel({
  isIdentityPlatformConfigured,
  devAuthEnabled,
  onContinueAsMock,
  onSuccess,
  onSignUp,
  pendingUser,
  sessionError,
  onClose,
}) {
  return <PhoneOtpSignIn
    identityConfigured={isIdentityPlatformConfigured}
    onSuccess={onSuccess}
    onSignUp={onSignUp}
    pendingUser={pendingUser}
    sessionError={sessionError}
    onClose={onClose}
    onContinueAsMock={devAuthEnabled ? onContinueAsMock : undefined}
    variant="customer-login"
  />
}

function MedicineDetailPage({
  store,
  medicine,
  comparisonCatalog = [],
  checkoutOptions = {},
  account,
  cart,
  cartStore,
  busy,
  demoOnlyStore,
  localMockOrderMode,
  onBack,
  onAddToCart,
  onOpenSourcingRequest,
  onSignIn,
}) {
  const { t } = useLocalization()
  const item = {
    ...medicine,
    store_id: store.id,
    name: medicine.name,
    quantity: 1,
    amount: Number(medicine.price || 0),
  }
  return <section className="storefront-medicine-detail-page" aria-labelledby="storefront-medicine-detail-title">
    <nav className="storefront-pharmacy-detail-breadcrumbs" aria-label={t('Breadcrumb')}>
      <button type="button" onClick={onBack}>{t('Back to pharmacy details')}</button>
      <span aria-hidden="true">/</span>
      <span>{medicine.name}</span>
    </nav>
    <header className="storefront-medicine-detail-heading">
      <div>
        <p className="storefront-eyebrow">{t('MEDICINE DETAILS')} · {store.name}</p>
        <h1 id="storefront-medicine-detail-title">{medicine.name}</h1>
        <p>{medicine.generic ? `${t('Generic name')}: ${medicine.generic}` : t('Confirm exact product details with the pharmacy.')}</p>
      </div>
      <span className="storefront-medicine-detail-price">₹{Number(medicine.price || 0).toFixed(2)}</span>
    </header>
    <div className="storefront-medicine-detail-layout">
      <section className="storefront-medicine-detail-main">
        <MedicineProductImage
          medicineId={medicine.id}
          name={medicine.name}
          imageUrl={medicine.image_url}
          imageAvailable={medicine.image_available}
          category={medicine.category}
          demoIllustration={store.demo_only === true}
          showCaption
        />
        <dl className="storefront-medicine-detail-facts">
          {medicine.brand && <div><dt>{t('Brand')}</dt><dd>{medicine.brand}</dd></div>}
          {medicine.generic && <div><dt>{t('Generic name')}</dt><dd>{medicine.generic}</dd></div>}
          {medicine.company && <div><dt>{t('Manufacturer')}</dt><dd>{medicine.company}</dd></div>}
          {medicine.category && <div><dt>{t('Category')}</dt><dd>{medicine.category}</dd></div>}
          {medicine.storage_type && <div><dt>Storage handling</dt><dd>{medicine.storage_type === 'COLD_CHAIN' ? 'Cold chain · insulated handling required' : medicine.storage_type === 'AMBIENT' ? 'Ambient' : 'Not recorded'}</dd></div>}
          <div><dt>{t('Availability')}</dt><dd>{medicine.available ? t('Availability reported') : t('Currently out of stock')}</dd></div>
          {medicine.prescription_required && <div><dt>{t('Prescription')}</dt><dd>{t('Pharmacist review is required')}</dd></div>}
        </dl>
        <ExactSaltSavingsBar medicine={item} stores={comparisonCatalog} />
        <MedicineLabelInformation information={medicine.label_information} medicineName={medicine.name} />
        <p className="storefront-medicine-detail-disclaimer">{t('Confirm the exact product name, strength, form, availability, price, and prescription requirements with the pharmacy before requesting.')}</p>
        <div className="storefront-medicine-detail-actions">
          {demoOnlyStore
            ? <span className="storefront-demo-unavailable">{t('Demo sample · not orderable')}</span>
            : medicine.available
              ? account
                ? <button type="button" className="storefront-button" disabled={busy || cartStore !== store.id} onClick={() => onAddToCart(store.id, medicine.id)}>{cart[medicine.id] ? t('Add another') : localMockOrderMode ? t('Add to mock request') : t('Add to request')}</button>
                : <button type="button" className="storefront-button" onClick={onSignIn}>{t('Sign in to request')}</button>
              : account
                ? <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => onOpenSourcingRequest(store.id, medicine.name)}>{t('Ask this pharmacy to source')}</button>
                : <button type="button" className="storefront-button secondary" onClick={onSignIn}>{t('Sign in to request')}</button>}
        </div>
      </section>
      <CheckoutPaymentPanel
        items={[item]}
        subtotal={Number(medicine.price || 0)}
        hasCart={Boolean(account && cart[medicine.id])}
        localMockDelivery={localMockOrderMode}
        {...checkoutOptions}
      />
    </div>
  </section>
}

function PharmacyDetailsPage({
  store,
  comparisonCatalog = [],
  checkoutOptions = {},
  account,
  cart,
  cartStore,
  busy,
  catalogAiAssist,
  syntheticTestMode,
  catalogQuery,
  error,
  webSearchUrl,
  onBack,
  selectedMedicineId,
  onSelectMedicine,
  onBackToStore,
  onChooseStore,
  onOpenChat,
  onSignIn,
  onAddToCart,
  onOpenSourcingRequest,
  onOpenStockRadar,
  localMockOrderMode = false,
}) {
  const { t } = useLocalization()
  const [activeDetailTab, setActiveDetailTab] = useState('products')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [selectedSubcategory, setSelectedSubcategory] = useState('')
  const titleId = `pharmacy-details-${store.id}`
  const syntheticStore = store.demo_only === true
  const demoOnlyStore = syntheticStore && !localMockOrderMode
  const availableMedicines = store.medicines.filter((medicine) => medicine.available)
  const categories = [...new Set(store.medicines.map((medicine) => medicine.category?.trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }))
  const selectedCategoryMedicines = selectedCategory
    ? store.medicines.filter((medicine) => medicine.category === selectedCategory)
    : store.medicines
  const subcategories = [...new Set(selectedCategoryMedicines.map(getMedicineSubcategory))]
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }))
  const visibleMedicines = activeDetailTab === 'categories' && selectedCategory
    ? selectedCategoryMedicines.filter((medicine) =>
      !selectedSubcategory || getMedicineSubcategory(medicine) === selectedSubcategory)
    : store.medicines
  const categoryCounts = categories.map((category) => ({
    name: category,
    count: store.medicines.filter((medicine) => medicine.category === category).length,
  }))
  const detailTabOrder = categories.length ? ['products', 'categories'] : ['products']
  const aiCatalogMatches = store.medicines
    .filter((medicine) => medicine.ai_assisted)
    .map((medicine) => ({ store, medicine }))
  function moveDetailTab(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const currentIndex = detailTabOrder.indexOf(activeDetailTab)
    const offset = event.key === 'ArrowRight' ? 1 : -1
    const nextTab = detailTabOrder[(currentIndex + offset + detailTabOrder.length) % detailTabOrder.length]
    setActiveDetailTab(nextTab)
    document.getElementById(`${titleId}-${nextTab}-tab`)?.focus()
  }

  const selectedMedicine = store.medicines.find((medicine) => medicine.id === selectedMedicineId)
  if (selectedMedicine) {
    return <MedicineDetailPage
      store={store}
      medicine={selectedMedicine}
      comparisonCatalog={comparisonCatalog}
      checkoutOptions={checkoutOptions}
      account={account}
      cart={cart}
      cartStore={cartStore}
      busy={busy}
      demoOnlyStore={demoOnlyStore}
      localMockOrderMode={localMockOrderMode}
      onBack={onBackToStore}
      onAddToCart={onAddToCart}
      onOpenSourcingRequest={onOpenSourcingRequest}
      onSignIn={onSignIn}
    />
  }

  return <section className="storefront-pharmacy-detail-page" aria-labelledby={titleId}>
    <nav className="storefront-pharmacy-detail-breadcrumbs" aria-label={t('Breadcrumb')}>
      <button type="button" onClick={onBack}>{t('Pharmacy Directory')}</button>
      <span aria-hidden="true">/</span>
      <span>{store.name}</span>
    </nav>
    <header className="storefront-pharmacy-detail-heading">
      <div>
        <p className="storefront-eyebrow">{t('PHARMACY')} · {store.region}{store.distance_km != null && <> · {store.distance_km} {t('km away')}</>}</p>
        <h1 id={titleId}>{store.name}</h1>
        <p>{store.medicines.length} {t(store.medicines.length === 1 ? 'medicine' : 'medicines')} · {availableMedicines.length} {t('available')}</p>
      </div>
      <div className="storefront-pharmacy-detail-actions">
        {!demoOnlyStore && account && availableMedicines.length > 0 && <button type="button" className={`storefront-button ${cartStore === store.id ? '' : 'secondary'}`} onClick={() => onChooseStore(store.id)}>{cartStore === store.id ? t('Selected pharmacy') : t('Choose this pharmacy')}</button>}
        {!demoOnlyStore && <button type="button" className="storefront-button secondary" onClick={() => onOpenChat(store.id)}>{t('Chat with pharmacy')}</button>}
      </div>
    </header>
    {localMockOrderMode && syntheticStore && <p className="storefront-local-mock-order-note" role="note">
      {t('LOCAL MOCK ONLY · This synthetic catalog can create a test request in this browser. Use the prefilled demo contact details; no real pharmacy, courier, or payment provider is contacted.')}
    </p>}
    <div className="storefront-store-profile">
      <p><strong>{t('Shop address')}</strong><span>{[store.address, store.region, store.postal_code].filter(Boolean).join(', ') || t('Full address not provided by pharmacy.')}</span></p>
      <a className="storefront-map-link" href={getPharmacyMapUrl(store)} target="_blank" rel="noopener noreferrer">{t('Open pharmacy location in Google Maps')}</a>
      <div className="storefront-store-contact">
        <span><strong>{t('Phone')}</strong>{store.phone ? <a href={`tel:${encodeURIComponent(store.phone)}`}>{store.phone}</a> : <span>{t('Not provided')}</span>}</span>
        <span><strong>{t('Email')}</strong>{store.email ? <a href={`mailto:${encodeURIComponent(store.email)}`}>{store.email}</a> : <span>{t('Not provided')}</span>}</span>
      </div>
    </div>
    <div className="storefront-pharmacy-detail-content">
      <section className="storefront-pharmacy-detail-listings" aria-labelledby={`${titleId}-listings`}>
        <nav className="storefront-store-detail-tabs items-stretch" role="tablist" aria-label={t('Medicine listings')}>
          <button type="button" role="tab" id={`${titleId}-products-tab`} tabIndex={activeDetailTab === 'products' ? 0 : -1} aria-selected={activeDetailTab === 'products'} aria-controls={`${titleId}-products-panel`} className={activeDetailTab === 'products' ? 'active' : ''} onKeyDown={moveDetailTab} onClick={() => setActiveDetailTab('products')}>{t('All medicines')}</button>
          {categories.length > 0 && <button type="button" role="tab" id={`${titleId}-categories-tab`} tabIndex={activeDetailTab === 'categories' ? 0 : -1} aria-selected={activeDetailTab === 'categories'} aria-controls={`${titleId}-products-panel`} className={activeDetailTab === 'categories' ? 'active' : ''} onKeyDown={moveDetailTab} onClick={() => setActiveDetailTab('categories')}>{t('Categories')}</button>}
        </nav>
        <div id={`${titleId}-products-panel`} role="tabpanel" tabIndex={0} aria-labelledby={`${titleId}-${activeDetailTab === 'categories' ? 'categories' : 'products'}-tab`}>
          {activeDetailTab === 'categories' && <div className="storefront-store-category-tabs items-stretch" aria-label={t('Medicine categories')}>
            <button type="button" className={!selectedCategory ? 'active' : ''} aria-pressed={!selectedCategory} onClick={() => { setSelectedCategory(''); setSelectedSubcategory('') }}>{t('All categories')}</button>
            {categories.map((category) => <button type="button" className={selectedCategory === category ? 'active' : ''} aria-pressed={selectedCategory === category} key={category} onClick={() => { setSelectedCategory(category); setSelectedSubcategory('') }}>{t(category)} <span>{categoryCounts.find((item) => item.name === category)?.count}</span></button>)}
          </div>}
          {activeDetailTab === 'categories' && selectedCategory && subcategories.length > 0 && <div className="storefront-subcategory-grid" aria-label={t('Medicine subcategories')}>
            <button type="button" className={!selectedSubcategory ? 'is-selected' : ''} aria-pressed={!selectedSubcategory} onClick={() => setSelectedSubcategory('')}>
              <HealthCategoryIllustration kind={getCategoryIllustrationKind(selectedCategory)} />
              <strong>{t('All subcategories')}</strong>
              <small>{selectedCategoryMedicines.length} {t('listings')}</small>
            </button>
            {subcategories.map((subcategory) => {
              const representativeMedicine = selectedCategoryMedicines.find((medicine) => getMedicineSubcategory(medicine) === subcategory)
              const showMedicineImage = Boolean(representativeMedicine && (representativeMedicine.image_url || representativeMedicine.image_available || syntheticStore))
              return <button type="button" className={selectedSubcategory === subcategory ? 'is-selected' : ''} aria-pressed={selectedSubcategory === subcategory} key={subcategory} onClick={() => setSelectedSubcategory(subcategory)}>
                {showMedicineImage
                  ? <MedicineProductImage
                    medicineId={representativeMedicine.id}
                    name={representativeMedicine.name}
                    imageUrl={representativeMedicine.image_url}
                    imageAvailable={representativeMedicine.image_available}
                    category={representativeMedicine.category}
                    demoIllustration={syntheticStore}
                    variant="category"
                  />
                  : <HealthCategoryIllustration kind={getCategoryIllustrationKind(subcategory) === 'health-package' ? getCategoryIllustrationKind(selectedCategory) : getCategoryIllustrationKind(subcategory)} />}
                <strong>{subcategory}</strong>
                <small>{selectedCategoryMedicines.filter((medicine) => getMedicineSubcategory(medicine) === subcategory).length} {t('listings')}</small>
              </button>
            })}
          </div>}
          <div className="storefront-pharmacy-detail-listings-heading">
            <div>
              <p className="storefront-eyebrow">{t('PUBLIC PHARMACY CATALOG')}</p>
              <h2 id={`${titleId}-listings`}>{activeDetailTab === 'categories' && selectedCategory ? t(selectedCategory) : t('Listed medicines')}</h2>
            </div>
            <span>{visibleMedicines.length} {t(visibleMedicines.length === 1 ? 'listing' : 'listings')}</span>
          </div>
          {visibleMedicines.length ? <div className="storefront-medicines">{visibleMedicines.map((medicine) => <div className="storefront-medicine" key={medicine.id}>
            <MedicineProductImage
              medicineId={medicine.id}
              name={medicine.name}
              imageUrl={medicine.image_url}
              imageAvailable={medicine.image_available}
              category={medicine.category}
              demoIllustration={syntheticStore}
              showCaption
            />
            <div className="storefront-medicine-info">
              <strong>{medicine.name}</strong>
              {medicine.generic && <span>{t('Generic name')}: {medicine.generic}</span>}
              {medicine.brand && <span>{t('Brand')}: {medicine.brand}</span>}
              {medicine.company && <span>{t('Manufacturer')}: {medicine.company}</span>}
              {medicine.category && <span>{t('Category')}: {medicine.category}</span>}
              {medicine.storage_type === 'COLD_CHAIN' && <span className="storefront-cold-chain-badge">Insulated cold-chain pack required</span>}
              {medicine.ai_assisted && <small className="storefront-ai-match">{t('Possible listing match · check the exact product name, strength, and form with the pharmacy before requesting.')}</small>}
              <small>{medicine.available ? t('Availability reported') : t('Currently out of stock')}</small>
              {medicine.image_available && <small>{t('Confirm the exact product and strength with the pharmacy; this image is store-supplied.')}</small>}
              {medicine.prescription_required && <small className="prescription-note">{syntheticTestMode ? t('Prescription test · review simulation only') : t('Prescription required · pharmacist review')}</small>}
              <ExactSaltSavingsBar medicine={{ ...medicine, store_id: store.id }} stores={comparisonCatalog} />
              <MedicineLabelInformation information={medicine.label_information} medicineName={medicine.name} />
            </div>
            <div className="storefront-medicine-actions">
              <strong>₹{medicine.price}</strong>
              <button type="button" className="storefront-button secondary" onClick={() => onOpenStockRadar?.(medicine)}>Check Nearby Store Stock</button>
              <button type="button" className="storefront-button secondary" onClick={() => onSelectMedicine(medicine.id)}>{demoOnlyStore ? t('Preview checkout UI') : t('Review item & payment options')}</button>
              {demoOnlyStore ? <span className="storefront-demo-unavailable">{t('Demo sample · not orderable')}</span> : medicine.available ? account ? <button type="button" disabled={busy || cartStore !== store.id} onClick={() => onAddToCart(store.id, medicine.id)}>{cart[medicine.id] ? `Add another (${cart[medicine.id]})` : localMockOrderMode ? t('Add to mock request') : t('Add to request')}</button> : <button type="button" className="storefront-button secondary" onClick={onSignIn}>{t('Sign in to request')}</button> : account ? <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => onOpenSourcingRequest(store.id, medicine.name)}>{t('Ask this pharmacy to source')}</button> : <button type="button" className="storefront-button secondary" onClick={onSignIn}>{t('Sign in to request')}</button>}
            </div>
          </div>)}</div> : catalogQuery && activeDetailTab !== 'categories' && !error ? <div className="storefront-no-match">{t('No matching listing here. You can ask this pharmacy to source the medicine.')}
            {account && <div className="storefront-store-order-actions"><a className="storefront-button secondary" href={webSearchUrl} target="_blank" rel="noopener noreferrer">{t('Search the web')}</a><button type="button" className="storefront-button" onClick={() => onOpenSourcingRequest(store.id)}>{t('Request from {storeName}').replace('{storeName}', store.name)}</button></div>}
          </div> : <p className="storefront-no-match">{activeDetailTab === 'categories' ? t('No medicines match this category.') : t('This pharmacy has no listed medicines yet.')}</p>}
        </div>
      </section>
      <aside className="storefront-store-insights" aria-label={t('Pharmacy catalog information')}>
        <p className="storefront-eyebrow">{t('CATALOG GUIDE')}</p>
        <h2>{t('Explore this pharmacy')}</h2>
        <p>{t('This view helps you browse the pharmacy’s public listings. It does not assess whether a medicine is suitable for you.')}</p>
        <CatalogAiRecommendations
          matches={aiCatalogMatches}
          query={catalogQuery}
          enabled={Boolean(account && catalogAiAssist)}
          loading={busy}
          error={error}
          localDemo={isLocalDemoBuild()}
        />
        <div className="storefront-store-insight-counts">
          <span><strong>{store.medicines.length}</strong>{t('listed products')}</span>
          <span><strong>{availableMedicines.length}</strong>{t('reported available')}</span>
        </div>
        {categoryCounts.length > 0 && <div className="storefront-store-insight-categories">
          <h3>{t('Categories in this catalog')}</h3>
          {categoryCounts.slice(0, 5).map((category) => <button type="button" key={category.name} onClick={() => { setActiveDetailTab('categories'); setSelectedCategory(category.name) }}>
            <span>{t(category.name)}</span><strong>{category.count}</strong>
          </button>)}
        </div>}
        <div className="storefront-store-insight-note">
          <strong>{t('Ratings and sales data not provided')}</strong>
          <p>{t('No popularity or “top seller” ranking is shown without verified store data. AI features, when enabled, match public catalog names only—not treatment or substitutions.')}</p>
        </div>
      </aside>
    </div>
  </section>
}

function CatalogAiRecommendations({
  matches,
  query,
  enabled,
  loading,
  error,
  localDemo,
  onViewStore,
}) {
  const { t } = useLocalization()
  if (!enabled || !query?.trim()) return null
  const recommendations = [...matches]
    .sort((left, right) =>
      (left.medicine.ai_match_rank ?? Number.POSITIVE_INFINITY)
      - (right.medicine.ai_match_rank ?? Number.POSITIVE_INFINITY)
      || left.medicine.name.localeCompare(right.medicine.name)
    )
    .slice(0, 3)

  return <section className="storefront-ai-recommendations" aria-labelledby="storefront-ai-recommendations-title" aria-live="polite">
    <div className="storefront-ai-recommendations-heading">
      <div>
        <p className="storefront-eyebrow">{t('AI CATALOG MATCHING')}</p>
        <h2 id="storefront-ai-recommendations-title">{t('AI-assisted catalog matches')}</h2>
      </div>
      <span className="storefront-ai-recommendations-badge">{localDemo ? t('SIMULATED DEMO') : t('AI MATCHES')}</span>
    </div>
    <p className="storefront-ai-recommendations-disclaimer">{t('Matches are based only on your search and public product listings. They are not medical advice, treatment recommendations, or medicine substitutes. Confirm the exact product, strength, form, availability, and price with the pharmacy.')}</p>
    {localDemo && <p className="storefront-ai-recommendations-demo-note">{t('Local demo uses deterministic matching to preview this feature; no AI provider was contacted.')}</p>}
    {error
      ? <p className="storefront-ai-recommendations-status" role="alert">{t('AI catalog matching is unavailable: {error}').replace('{error}', error)}</p>
      : loading
        ? <p className="storefront-ai-recommendations-status" role="status">{t('Checking public catalog matches…')}</p>
        : recommendations.length
          ? <div className="storefront-ai-recommendations-grid items-stretch">
            {recommendations.map(({ store, medicine }) => <article className="storefront-ai-recommendation" key={`${store.id}-${medicine.id}`}>
              <p>{store.name} · {store.region}</p>
              <h3>{medicine.name}</h3>
              {medicine.generic && <span>{medicine.generic}</span>}
              <div className="storefront-ai-recommendation-meta">
                <strong>₹{Number(medicine.price).toFixed(2)}</strong>
                <span>{medicine.available ? 'Availability reported' : 'Currently out of stock'}</span>
              </div>
              <small>{t(medicine.ai_match_reason || 'Possible product-name match. Check exact details with the pharmacy.')}</small>
              {onViewStore && <button type="button" className="storefront-button secondary" onClick={() => onViewStore(store.id)}>View pharmacy details</button>}
            </article>)}
          </div>
          : <p className="storefront-ai-recommendations-status">{t('No AI-assisted catalog matches were found for this search. Exact public listings, if any, remain below. This feature does not suggest alternatives.')}</p>}
  </section>
}

function DiagnosticCategoryPage({
  category,
  diagnosticSort,
  diagnosticDemoList,
  setDiagnosticSort,
  toggleDiagnosticDemoItem,
  onBack,
  t,
}) {
  const [optionSearchDraft, setOptionSearchDraft] = useState('')
  const [optionQuery, setOptionQuery] = useState('')
  const isImagingCategory = demoImagingCategories.some(({ id }) => id === category.id)
  const options = [...(demoDiagnosticListings[category.id] || [])]
    .filter((option) => option.name.toLocaleLowerCase().includes(optionQuery.trim().toLocaleLowerCase()))
    .sort((left, right) => {
      if (diagnosticSort === 'name-ascending') return left.name.localeCompare(right.name)
      if (diagnosticSort === 'name-descending') return right.name.localeCompare(left.name)
      return left.sampleOrder - right.sampleOrder
    })

  return <section className="storefront-diagnostic-category-page" id="storefront-diagnostic-category-page" aria-labelledby="storefront-diagnostic-category-title">
    <nav className="storefront-diagnostic-breadcrumbs" aria-label={t('Breadcrumb')}>
      <button type="button" onClick={onBack}>{t('Health Hub')}</button>
      <span aria-hidden="true">/</span>
      <span>{t(category.name)}</span>
    </nav>
    <button type="button" className="storefront-diagnostic-category-back" onClick={onBack}>
      <span aria-hidden="true">←</span> {t('All diagnostic categories')}
    </button>
    <div className="storefront-diagnostic-category-heading">
      {isImagingCategory
        ? <DiagnosticServiceArtwork kind={category.illustration} className="storefront-diagnostic-category-artwork" />
        : <HealthCategoryIllustration kind={category.illustration} className="storefront-diagnostic-category-artwork" />}
      <div>
        <p className="storefront-eyebrow">{t('DIAGNOSTIC CATEGORY PREVIEW')}</p>
        <h1 id="storefront-diagnostic-category-title">{t(category.name)}</h1>
        <p>{t('This is a demo selection only; no provider, test, or booking is available.')}</p>
      </div>
    </div>
    <section className="storefront-diagnostic-options" id="storefront-diagnostic-options" aria-labelledby="storefront-diagnostic-options-title">
      <div className="storefront-diagnostic-options-heading">
        <div>
          <p className="storefront-eyebrow">{t('sample options')}</p>
          <h2 id="storefront-diagnostic-options-title">{t(category.name)} · {t('sample options')}</h2>
        </div>
        <span>{t('{count} sample options').replace('{count}', String(options.length))}</span>
      </div>
      <div className="storefront-diagnostic-options-toolbar">
        <form className="storefront-diagnostic-search-form" role="search" onSubmit={(event) => {
          event.preventDefault()
          setOptionQuery(optionSearchDraft.trim())
        }}>
          <label className="storefront-diagnostic-search">
            <span className="storefront-visually-hidden">{t('Search sample options')}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
            <input
              type="search"
              value={optionSearchDraft}
              onChange={(event) => setOptionSearchDraft(event.target.value)}
              placeholder={t('Search sample options')}
            />
          </label>
          <button type="submit" className="storefront-diagnostic-search-button">{t('Search')}</button>
        </form>
        <div className="storefront-diagnostic-sort" role="group" aria-label={t('Sort sample options')}>
          <strong>{t('Sort by')}</strong>
          <button type="button" aria-pressed={diagnosticSort === 'sample-order'} onClick={() => setDiagnosticSort('sample-order')}>{t('Popularity (demo)')}</button>
          <button type="button" aria-pressed={diagnosticSort === 'name-ascending'} onClick={() => setDiagnosticSort('name-ascending')}>{t('A–Z')}</button>
          <button type="button" aria-pressed={diagnosticSort === 'name-descending'} onClick={() => setDiagnosticSort('name-descending')}>{t('Z–A')}</button>
        </div>
        <small className="storefront-diagnostic-sort-note">{t('Ordering is sample-only, not real popularity.')}</small>
      </div>
      <p className="storefront-diagnostic-options-notice" role="note">{t('Synthetic examples only. Prices, collection options, providers, and availability are not real; no tests can be booked. These are not test recommendations. Ask a clinician whether a test is appropriate.')}</p>
      {options.length > 0 ? <div className="storefront-diagnostic-options-grid items-stretch">
        {options.map((option) => {
          const itemKey = `${category.id}:${option.id}`
          const isAdded = diagnosticDemoList.has(itemKey)
          return <article className="storefront-diagnostic-option" key={option.id}>
            <div className="storefront-diagnostic-option-title">
              <span>{t('SAMPLE LISTING · NOT AVAILABLE')}</span>
              <h3>{option.name}</h3>
            </div>
            <div className="storefront-diagnostic-option-prices">
              <div><span>{t('Mock price')}</span><strong>₹{option.mockPrice.toFixed(2)}</strong></div>
              <div><span>{t('Sample reference price')}</span><strong>₹{option.mockReferencePrice.toFixed(2)}</strong></div>
            </div>
            <div className="storefront-diagnostic-option-collection">
              <span>{t('Collection example · mock only')}</span>
              <strong>{t(option.sampleCollection)}</strong>
            </div>
            <button type="button" className={`storefront-button ${isAdded ? 'secondary' : ''}`} aria-pressed={isAdded} onClick={() => toggleDiagnosticDemoItem(itemKey)}>
              {isAdded ? t('Remove from demo list') : t('Add to demo list')}
            </button>
          </article>
        })}
      </div> : <div className="storefront-diagnostic-empty"><strong>{t('No sample options match your search')}</strong><p>{t('Try another search term or clear the search field.')}</p></div>}
      <p className="storefront-diagnostic-options-status" role="status">{diagnosticDemoList.size === 1
        ? t('1 item in your demo list. No booking or payment was created.')
        : t('{count} items in your demo list. No booking or payment was created.').replace('{count}', String(diagnosticDemoList.size))}</p>
    </section>
    <p className="storefront-diagnostics-disclaimer" role="note">{t('DEMO ONLY. These original illustrations are not medical advice or an offer of tests. No providers, booking, prices, or report results are connected. Ask a clinician whether any test is appropriate.')}</p>
  </section>
}

export function CustomerStorefront() {
  const offlineDemo = isLocalDemoMode()
  const { language: appLanguage, t } = useLocalization()
  const [catalog, setCatalog] = useState([])
  const [catalogCategories, setCatalogCategories] = useState([])
  const [activeStorefrontPage, setActiveStorefrontPage] = useState(() => getStorefrontRouteFromLocation().page)
  const [activeCareHubTab, setActiveCareHubTab] = useState(getCareHubTabFromUrl)
  const [query, setQuery] = useState('')
  const [suggestionData, setSuggestionData] = useState(null)
  const [suggestionFailure, setSuggestionFailure] = useState(null)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1)
  const [catalogQuery, setCatalogQuery] = useState('')
  const [catalogCategory, setCatalogCategory] = useState('')
  const [pharmacyFilter, setPharmacyFilter] = useState('')
  const [catalogSort, setCatalogSort] = useState('default')
  const [catalogView, setCatalogView] = useState('pharmacies')
  const [pharmacyDetailsId, setPharmacyDetailsId] = useState(() => getStorefrontRouteFromLocation().pharmacyId || '')
  const [pharmacyMedicineId, setPharmacyMedicineId] = useState(() => getStorefrontRouteFromLocation().medicineId || '')
  const [popupStoreId, setPopupStoreId] = useState('')
  const [visiblePharmacyCount, setVisiblePharmacyCount] = useState(6)
  const [region, setRegion] = useState('')
  const [catalogRegion, setCatalogRegion] = useState('')
  const [locationSelected, setLocationSelected] = useState(false)
  const [locationName, setLocationName] = useState('')
  const [locationLabel, setLocationLabel] = useState('')
  const [selectedMapAddress, setSelectedMapAddress] = useState(null)
  const [mapAddressDetailsOpen, setMapAddressDetailsOpen] = useState(false)
  const [caregiverNotice, setCaregiverNotice] = useState('')
  const [locationDetailsOpen, setLocationDetailsOpen] = useState(false)
  const locationControlRef = useRef(null)
  const currentLocationLookupRequestId = useRef(0)
  const [showMap, setShowMap] = useState(false)
  const [nearbyMode, setNearbyMode] = useState(false)
  const [catalogNearby, setCatalogNearby] = useState(false)
  const [nearbyLocation, setNearbyLocation] = useState(null)
  const [catalogLocation, setCatalogLocation] = useState(null)
  useEffect(() => {
    function requestLocationChange() {
      changeLocation()
    }
    window.addEventListener(customerSearchLocationChangeEvent, requestLocationChange)
    return () => window.removeEventListener(customerSearchLocationChangeEvent, requestLocationChange)
  }, [])

  useEffect(() => {
    function openCustomerSignIn() {
      setAuthPanelOpen(true)
    }
    window.addEventListener(customerSignInOpenEvent, openCustomerSignIn)
    return () => window.removeEventListener(customerSignInOpenEvent, openCustomerSignIn)
  }, [])

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(customerSearchLocationUpdateEvent, {
      detail: {
        name: locationSelected ? locationName : '',
        label: locationSelected ? locationLabel : '',
      },
    }))
  }, [locationLabel, locationName, locationSelected])

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [account, setAccount] = useState(() => {
    const user = getDevAuthUser()
    return user?.devRole === 'customer' ? user : null
  })
  const [accountSessionReady, setAccountSessionReady] = useState(() => (
    Boolean(getDevAuthUser()) || !identityPlatformAuth
  ))
  const customerAuthInFlightRef = useRef(new Map())
  const [theme, setTheme] = useState(getInitialTheme)
  const [palette, setPalette] = useState(() => {
    const savedPalette = localStorage.getItem('vm-palette')
    return paletteOptions.some(([value]) => value === savedPalette) ? savedPalette : 'sage'
  })
  const [paletteOpen, setPaletteOpen] = useState(false)
  const paletteRef = useRef(null)
  const paletteMenuRef = useRef(null)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [authPanelOpen, setAuthPanelOpen] = useState(() => window.location.hash === '#customer-account')
  const [orders, setOrders] = useState([])
  const [familyProfiles, setFamilyProfiles] = useState([])
  const [selectedFamilyProfileId, setSelectedFamilyProfileId] = useState('')
  const [stockRadarMedicine, setStockRadarMedicine] = useState(null)
  const [newFamilyProfileName, setNewFamilyProfileName] = useState('')
  const [newFamilyProfileRelationship, setNewFamilyProfileRelationship] = useState('other')
  const [newFamilyProfileAllergies, setNewFamilyProfileAllergies] = useState('')
  const [mockProfileDataConfirmed, setMockProfileDataConfirmed] = useState(false)
  const [mockPaymentOutcome, setMockPaymentOutcome] = useState('success')
  const [mockPaymentConsent, setMockPaymentConsent] = useState(false)
  const [cart, setCart] = useState({})
  const [cartStore, setCartStore] = useState('')
  const [fulfillmentPreference, setFulfillmentPreference] = useState('home_delivery')
  const [requestedDeliveryWindow, setRequestedDeliveryWindow] = useState(() => getDeliveryWindows()[0] || '')
  const [request90DayPack, setRequest90DayPack] = useState(false)
  const [requestRefillReminder, setRequestRefillReminder] = useState(false)
  const [coldChainHandlingAcknowledged, setColdChainHandlingAcknowledged] = useState(false)
  const [checkoutPreview, setCheckoutPreview] = useState(null)
  const [chatStore, setChatStore] = useState('')
  const [chatMessages, setChatMessages] = useState([])
  const [chatThreadId, setChatThreadId] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
  const [chatPharmacyMenuOpen, setChatPharmacyMenuOpen] = useState(false)
  const chatLauncherRef = useRef(null)
  const chatCloseButtonRef = useRef(null)
  const chatWasOpenRef = useRef(false)
  const chatPharmacyPickerRef = useRef(null)
  const chatPharmacyTriggerRef = useRef(null)
  const [chatDraft, setChatDraft] = useState('')
  const [quickOrderStatus, setQuickOrderStatus] = useState('')
  const [catalogAiAssist, setCatalogAiAssist] = useState(false)
  const catalogAiHelpRef = useRef(null)
  const [aiAssist, setAiAssist] = useState(false)
  const [featureFlags, setFeatureFlags] = useState(null)
  const [featureFlagsError, setFeatureFlagsError] = useState('')
  const [syntheticTestMode, setSyntheticTestMode] = useState(false)

  const completeCustomerSignIn = useCallback(async (user, isActive = () => true, customerProfile = null) => {
    const taskKey = customerProfile ? `${user.uid}:registration` : user.uid
    const existingTask = customerAuthInFlightRef.current.get(taskKey)
    if (existingTask) return existingTask

    const isCurrentSession = () => (
      isActive() && identityPlatformAuth?.currentUser?.uid === user.uid
    )
    const task = (async () => {
      const token = await getIdTokenResult(user, true)
      if (!isCurrentSession()) throw new Error(t('Your sign-in session is no longer active. Sign in again before linking a phone.'))
      if (token.claims.firebase?.sign_in_provider !== 'phone' || !user.phoneNumber) {
        throw new Error(t('Identity Platform did not return a verified phone number. Try signing in again.'))
      }
      if (token.claims.store_role == null) {
        if (!customerProfile) {
          setAccount(null)
          setAuthPanelOpen(true)
          setAccountSessionReady(true)
          return
        }
        await apiRequest('/api/customer/activate', {
          method: 'POST',
          body: {
            first_name: customerProfile.firstName,
            last_name: customerProfile.lastName,
          },
        })
        if (!isCurrentSession()) throw new Error(t('Your sign-in session is no longer active. Sign in again before linking a phone.'))
        await reload(user)
        await user.getIdToken(true)
      }
      const refreshedToken = await getIdTokenResult(user, true)
      if (!isCurrentSession()) throw new Error(t('Your sign-in session is no longer active. Sign in again before linking a phone.'))
      if (refreshedToken.claims.store_role !== 'customer') {
        throw new Error(t('This phone number is assigned to a different account type.'))
      }

      setAccount(user)
      setAccountSessionReady(true)
      setAuthPanelOpen(false)
      setError('')
      if (window.location.hash === '#customer-account') returnToCustomerHome()
      void apiRequest('/api/customer/orders')
        .then((ownOrders) => {
          if (isCurrentSession()) setOrders(ownOrders)
        })
        .catch((cause) => {
          if (isCurrentSession()) {
            setError(cause instanceof Error ? cause.message : 'Customer requests could not be loaded.')
          }
        })
    })()
    customerAuthInFlightRef.current.set(taskKey, task)
    try {
      return await task
    } finally {
      if (customerAuthInFlightRef.current.get(taskKey) === task) {
        customerAuthInFlightRef.current.delete(taskKey)
      }
    }
  }, [t])

  useEffect(() => {
    if (chatOpen) chatCloseButtonRef.current?.focus()
    else if (chatWasOpenRef.current) chatLauncherRef.current?.focus()
    chatWasOpenRef.current = chatOpen
  }, [chatOpen])

  const [reminderConsent, setReminderConsent] = useState(false)
  const [reminderConsentSubject, setReminderConsentSubject] = useState('')
  const [reminderConsentBusy, setReminderConsentBusy] = useState(false)
  const [reminders, setReminders] = useState([])
  const [smartRefills, setSmartRefills] = useState([])
  const [reportConsent, setReportConsent] = useState(false)
  const [reportConsentSubject, setReportConsentSubject] = useState('')
  const [reportConsentBusy, setReportConsentBusy] = useState(false)
  const [whatsappConsent, setWhatsappConsent] = useState(false)
  const [whatsappConsentBusy, setWhatsappConsentBusy] = useState(false)
  const [reportFile, setReportFile] = useState('')
  const [reportFileName, setReportFileName] = useState('')
  const [reportCapture, setReportCapture] = useState(null)
  const [reportBusy, setReportBusy] = useState(false)
  const [medicalReports, setMedicalReports] = useState([])
  const [recordFilter, setRecordFilter] = useState('all')
  const [helpQuery, setHelpQuery] = useState('')
  const [helpAnswer, setHelpAnswer] = useState(null)
  const [helpBusy, setHelpBusy] = useState(false)
  const [helpError, setHelpError] = useState('')
  const [selectedDiagnosticCategory, setSelectedDiagnosticCategory] = useState(() => getStorefrontRouteFromLocation().category)
  const [diagnosticSort, setDiagnosticSort] = useState('sample-order')
  const [diagnosticDemoList, setDiagnosticDemoList] = useState(() => new Set())
  const searchInputRef = useRef(null)
  const imagingCarouselRef = useRef(null)
  useEffect(() => {
    const syncStorefrontPage = () => {
      const route = getStorefrontRouteFromLocation()
      setActiveStorefrontPage(route.page)
      const careTab = getCareHubTabFromUrl()
      setActiveCareHubTab(careTab)
      setSelectedDiagnosticCategory(route.category)
      setPharmacyDetailsId(route.pharmacyId || '')
      setPharmacyMedicineId(route.medicineId || '')
      if (route.page === 'care') {
        window.requestAnimationFrame(() => {
          document.querySelector(`[role="tab"][aria-selected="true"]`)?.scrollIntoView({
            behavior: 'auto',
            block: 'nearest',
            inline: 'nearest',
          })
        })
      }
    }
    window.addEventListener('popstate', syncStorefrontPage)
    return () => window.removeEventListener('popstate', syncStorefrontPage)
  }, [])

  useEffect(() => {
    if (!selectedDiagnosticCategory) return
    document.getElementById('storefront-diagnostic-category-page')?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    })
  }, [selectedDiagnosticCategory])

  useEffect(() => {
    if (!locationDetailsOpen) return undefined

    function closeOnOutsideClick(event) {
      if (!locationControlRef.current?.contains(event.target)) setLocationDetailsOpen(false)
    }

    function closeOnEscape(event) {
      if (event.key !== 'Escape') return
      setLocationDetailsOpen(false)
      locationControlRef.current?.querySelector('button')?.focus()
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [locationDetailsOpen])

  useEffect(() => {
    function closeAiHelpOnOutsideClick(event) {
      const help = catalogAiHelpRef.current
      if (help?.open && !help.contains(event.target)) help.open = false
    }

    function closeAiHelpOnEscape(event) {
      const help = catalogAiHelpRef.current
      if (event.key !== 'Escape' || !help?.open) return
      help.open = false
      help.querySelector('summary')?.focus()
    }

    document.addEventListener('pointerdown', closeAiHelpOnOutsideClick)
    document.addEventListener('keydown', closeAiHelpOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeAiHelpOnOutsideClick)
      document.removeEventListener('keydown', closeAiHelpOnEscape)
    }
  }, [])

  function navigateStorefrontPage(page, { tab = '' } = {}) {
    if (!customerNavigationPageIds.has(page)) return
    setCheckoutPreview(null)
    setActiveStorefrontPage(page)
    if (page === 'care') setActiveCareHubTab(tab ? getCareHubTabFromUrlValue(tab) : 'ai')
    setSelectedDiagnosticCategory(null)
    setPharmacyDetailsId('')
    setPharmacyMedicineId('')
    const url = new URL(window.location.href)
    if (page === 'home' || page === 'cabinet' || page === 'care' || page === 'account' || page === 'requests') {
      url.pathname = page === 'cabinet'
        ? '/cabinet'
        : page === 'care'
          ? '/health-hub'
          : page === 'requests'
            ? '/orders'
            : page === 'account'
              ? '/account'
            : '/shop'
      url.searchParams.delete('page')
    } else {
      url.pathname = '/shop'
      url.searchParams.set('page', page)
    }
    if (page === 'requests') url.searchParams.delete('tab')
    else if (tab) url.searchParams.set('tab', tab)
    else url.searchParams.delete('tab')
    url.searchParams.delete('category')
    url.searchParams.delete('pharmacy')
    url.searchParams.delete('medicine')
    const currentState = window.history.state
    const appState = currentState && typeof currentState === 'object' ? { ...currentState } : {}
    delete appState.appRoot
    window.history.pushState({
      ...appState,
      appView: true,
      tab: page,
      workspace: null,
    }, '', `${url.pathname}${url.search}${url.hash}`)
    window.dispatchEvent(new Event('medvaidya:location-change'))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function selectCareHubTab(tab) {
    if (!careHubTabs.some((item) => item.id === tab)) return
    setActiveCareHubTab(tab)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', tab)
    window.history.pushState({ appView: true, tab, workspace: null }, '', `${url.pathname}${url.search}${url.hash}`)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  function focusGlobalMedicineSearch() {
    navigateStorefrontPage('pharmacies')
    window.setTimeout(() => document.getElementById('storefront-global-medicine-search')?.focus(), 0)
  }

  function prepareCaregiverRefill(member) {
    const medicineName = member.cabinetItems?.[0]?.medicine_name
    if (!medicineName) {
      setCaregiverNotice('No current medicine cabinet items are available to prefill. The patient can review their cabinet and place any request from their own account.')
      return
    }
    setQuery(medicineName)
    clearMedicineResults()
    navigateStorefrontPage('pharmacies')
    setCaregiverNotice('Medicine search prefilled from the consented cabinet. Confirm the exact item and pharmacy; no order or payment was created.')
    window.setTimeout(() => document.getElementById('storefront-global-medicine-search')?.focus(), 0)
  }

  function navigateToPharmacyDetails(pharmacyId) {
    if (!catalog.some((store) => store.id === pharmacyId)) return
    setPopupStoreId(pharmacyId)
  }

  function openMedicineFromPopup(medicineId) {
    if (!popupStoreId) return
    const storeId = popupStoreId
    openPaymentForMedicine(storeId, medicineId)
  }

  function navigateToMedicineDetails(medicineId) {
    if (!pharmacyDetailsId) return
    openPaymentForMedicine(pharmacyDetailsId, medicineId)
  }

  function openPaymentForMedicine(storeId, medicineId) {
    const store = catalog.find((item) => item.id === storeId)
    const medicine = store?.medicines.find((item) => item.id === medicineId)
    if (!store || !medicine) return
    setPopupStoreId('')
    setPharmacyDetailsId('')
    setPharmacyMedicineId('')
    if (!medicine.available) {
      setMessage('This listing is reported unavailable. Confirm current stock directly with the pharmacy.')
      return
    }
    let preview = null
    if (store.name.startsWith('DEMO ONLY -')) {
      const amount = Number(medicine.price)
      if (!Number.isFinite(amount) || amount < 0) {
        setError('This sample listing has no valid price, so its checkout preview is unavailable.')
        return
      }
      preview = {
        storeName: store.name,
        storeId: store.id,
        item: {
          name: medicine.name,
          quantity: 1,
          unit_price: amount,
          amount,
        },
      }
    } else {
      resetCheckoutOptions()
      setCartStore(storeId)
      setCart({ [medicineId]: 1 })
    }
    navigateStorefrontPage('requests')
    setCheckoutPreview(preview)
    window.setTimeout(() => document.getElementById('checkout-payment-title')?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    }), 0)
  }

  function returnToPharmacyDetails() {
    setPharmacyMedicineId('')
    const url = new URL(window.location.href)
    url.searchParams.set('page', 'pharmacies')
    url.searchParams.set('pharmacy', pharmacyDetailsId)
    url.searchParams.delete('medicine')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function goBackFromCurrentPage() {
    if (pharmacyMedicineId) {
      returnToPharmacyDetails()
      return
    }
    if (pharmacyDetailsId) {
      returnToPharmacyDirectory()
      return
    }
    const checkoutStoreId = checkoutPreview?.storeId || (Object.keys(cart).length ? cartStore : '')
    if (activeStorefrontPage === 'requests' && checkoutStoreId) {
      setCheckoutPreview(null)
      setPopupStoreId(checkoutStoreId)
      navigateStorefrontPage('pharmacies')
      return
    }
    goBackInApp({ fallback: '/shop' })
  }

  function returnToPharmacyDirectory() {
    setActiveStorefrontPage('pharmacies')
    setPharmacyDetailsId('')
    setPharmacyMedicineId('')
    const url = new URL(window.location.href)
    url.searchParams.set('page', 'pharmacies')
    url.searchParams.delete('pharmacy')
    url.searchParams.delete('medicine')
    url.searchParams.delete('category')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const [sourcingStore, setSourcingStore] = useState('')
  const [sourcingOpen, setSourcingOpen] = useState(false)
  const [sourcingImage, setSourcingImage] = useState('')
  const [sourcingImageName, setSourcingImageName] = useState('')
  const [capturingScreen, setCapturingScreen] = useState(false)
  const orderRefreshController = useRef(null)
  const orderRefreshLastAt = useRef(0)

  useEffect(() => {
    if (!chatPharmacyMenuOpen) return undefined
    function closeMenuOnOutsidePointer(event) {
      if (!chatPharmacyPickerRef.current?.contains(event.target)) setChatPharmacyMenuOpen(false)
    }
    function closeMenuOnEscape(event) {
      if (event.key === 'Escape') {
        setChatPharmacyMenuOpen(false)
        chatPharmacyTriggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeMenuOnOutsidePointer)
    document.addEventListener('keydown', closeMenuOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeMenuOnOutsidePointer)
      document.removeEventListener('keydown', closeMenuOnEscape)
    }
  }, [chatPharmacyMenuOpen])

  useEffect(() => {
    let active = true
    void loadFeatureSettings()
      .then(({ features, syntheticTestMode: isSyntheticTestMode }) => {
        if (active) {
          setFeatureFlags(features)
          setSyntheticTestMode(isSyntheticTestMode)
          setFeatureFlagsError('')
        }
      })
      .catch((cause) => {
        if (active) setFeatureFlagsError(cause instanceof Error ? cause.message : 'AI settings could not be loaded.')
      })
    return () => { active = false }
  }, [account?.uid])

  useEffect(() => {
    if (!account) return undefined
    let active = true
    void apiRequest('/api/customer/consents')
      .then((records) => {
        if (active) {
          setReminderConsent(records.some((record) => record.purpose === 'medication_reminders' && record.granted))
          setReportConsent(records.some((record) => record.purpose === 'medical_reports' && record.granted))
          setWhatsappConsent(records.some((record) => record.purpose === 'whatsapp_order_updates' && record.granted))
          setReminderConsentSubject(account.uid)
          setReportConsentSubject(account.uid)
        }
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Privacy preferences could not be loaded.')
      })
    return () => { active = false }
  }, [account])

  useEffect(() => {
    if (account) return
    setReminderConsent(false)
    setReminderConsentSubject('')
    setReminders([])
    setSmartRefills([])
    setReportConsent(false)
    setReportConsentSubject('')
    setWhatsappConsent(false)
    setReportCapture(null)
    setMedicalReports([])
    setReportFile('')
    setReportCapture(null)
  }, [account])

  useEffect(() => {
    if (!account || !reminderConsent || reminderConsentSubject !== account.uid || !featureFlags?.medication_reminders) return
    let active = true
    Promise.all([
      apiRequest('/api/customer/reminders'),
      apiRequest('/api/customer/refills'),
    ]).then(([reminderResult, refillResult]) => {
      if (active) {
        setReminders(reminderResult.reminders)
        setSmartRefills(refillResult.refills)
      }
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Dose reminders could not be loaded.')
    })
    return () => { active = false }
  }, [account, reminderConsent, reminderConsentSubject, featureFlags])

  useEffect(() => {
    if (!account || !reportConsent || reportConsentSubject !== account.uid || !featureFlags?.medical_reports) return
    let active = true
    apiRequest('/api/medical-reports')
      .then((reports) => { if (active) setMedicalReports(reports) })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Reports could not be loaded.') })
    return () => { active = false }
  }, [account, reportConsent, reportConsentSubject, featureFlags])

  useEffect(() => {
    if (!offlineDemo || account?.devRole !== 'customer' || !featureFlags?.family_profiles) {
      return undefined
    }
    let active = true
    apiRequest('/api/family-profiles')
      .then((profiles) => {
        if (active) setFamilyProfiles(profiles)
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Synthetic family profiles could not be loaded.')
      })
    return () => { active = false }
  }, [offlineDemo, account?.uid, account?.devRole, featureFlags?.family_profiles])

  async function createMockFamilyProfile() {
    if (!mockProfileDataConfirmed) {
      setError('Confirm that you are using synthetic test data only before adding a mock profile.')
      return
    }
    const name = newFamilyProfileName.trim()
    const allergies = newFamilyProfileAllergies.split(',').map((item) => item.trim()).filter(Boolean)
    if (!name) {
      setError('Enter a synthetic profile name.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const profile = await apiRequest('/api/family-profiles', {
        method: 'POST',
        body: { name, relationship: newFamilyProfileRelationship, allergies },
      })
      setFamilyProfiles((current) => [...current, profile])
      setSelectedFamilyProfileId(String(profile.id))
      setNewFamilyProfileName('')
      setNewFamilyProfileAllergies('')
      setMessage('Synthetic family profile added to this browser only.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Synthetic family profile could not be added.')
    } finally {
      setBusy(false)
    }
  }

  async function refreshCustomerOrders(automatic = false) {
    if (orderRefreshController.current || (automatic && Date.now() - orderRefreshLastAt.current < 10_000)) return
    const controller = new AbortController()
    orderRefreshController.current = controller
    orderRefreshLastAt.current = Date.now()
    try {
      setOrders(await apiRequest('/api/customer/orders', { signal: controller.signal }))
    } catch (cause) {
      if (cause?.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Could not refresh customer order status.')
    } finally {
      if (orderRefreshController.current === controller) orderRefreshController.current = null
    }
  }

  async function reorderCompletedOrder(order) {
    if (!account || order?.status !== 'completed') return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await apiRequest(`/api/customer/orders/${order.id}/reorder-check`, {
        method: 'POST',
        body: {},
      })
      if (!result?.store?.id || !Array.isArray(result.items)) {
        throw new Error('The pharmacy returned an invalid stock recheck response.')
      }

      const recheckedMedicines = result.items
        .filter((item) => Number.isSafeInteger(Number(item.medicine_id)) && item.price !== undefined)
        .map((item) => ({
          id: Number(item.medicine_id),
          name: item.name,
          generic: item.generic || '',
          brand: item.brand || '',
          strength: item.strength || '',
          dosage_form: item.dosage_form || '',
          route: item.route || '',
          storage_type: item.storage_type || null,
          company: item.company || '',
          category: item.category || 'Other',
          price: item.price,
          available: item.available === true,
          prescription_required: item.prescription_required === true,
          image_url: null,
          image_available: false,
          ai_assisted: false,
        }))
      const medicineIds = new Set(recheckedMedicines.map((item) => item.id))
      const existingStore = catalog.find((store) => String(store.id) === String(result.store.id))
      const updatedStore = {
        ...(existingStore || {}),
        ...result.store,
        name: result.store.name || existingStore?.name || order.store_name,
        medicines: [
          ...(existingStore?.medicines || []).filter((item) => !medicineIds.has(Number(item.id))),
          ...recheckedMedicines,
        ],
      }
      setCatalog((current) => [
        ...current.filter((store) => String(store.id) !== String(updatedStore.id)),
        updatedStore,
      ])
      const availableLines = result.items.filter((item) => item.available === true)
      const reorderedCart = Object.fromEntries(
        availableLines.map((item) => [Number(item.medicine_id), Number(item.quantity)]),
      )
      resetCheckoutOptions()
      setCartStore(updatedStore.id)
      setCart(reorderedCart)
      setCheckoutPreview(null)
      setSelectedOrder(null)
      navigateStorefrontPage('requests')

      const unavailableNames = result.items
        .filter((item) => item.available !== true)
        .map((item) => `${item.name}: ${item.reason || 'not currently available'}`)
      setMessage(availableLines.length
        ? `Live stock checked. ${availableLines.length} item(s) are in your request cart for review; no order was placed.${unavailableNames.length ? ` Not added: ${unavailableNames.join('; ')}` : ''} Review the clinical safety shield and submit a new request if you wish.`
        : `Live stock checked. No previous items can be added right now.${unavailableNames.length ? ` ${unavailableNames.join('; ')}` : ''}`)
      window.setTimeout(() => document.getElementById('customer-cart')?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      }), 0)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not recheck stock for this completed request.')
    } finally {
      setBusy(false)
    }
  }

  async function simulateMockOrderPayment(order) {
    if (!offlineDemo || order.mock_only !== true) {
      setError(t('Mock payment is available only for local synthetic orders.'))
      return
    }
    if (!mockPaymentConsent) {
      setError(t('Confirm the mock payment notice before continuing.'))
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiRequest(`/api/customer/orders/${order.id}/mock-payment`, {
        method: 'POST',
        body: { outcome: mockPaymentOutcome },
      })
      try {
        setOrders(await apiRequest('/api/customer/orders'))
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : t('Refresh your requests to see the latest status.')
        setError(`${t('Mock payment was created, but the order status could not be refreshed.') } ${detail}`)
        return
      }
      setMessage(t('Mock payment workflow created for request #{id}. No money was collected.').replace('{id}', String(order.id)))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Mock payment could not be started.'))
    } finally {
      setBusy(false)
    }
  }

  async function updateMockPaymentConsent(granted) {
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'payments', granted, notice_version: 'mock-order-payment-v1' },
      })
      setMockPaymentConsent(granted)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Payment consent could not be updated.'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    return followSystemTheme(setTheme)
  }, [])

  useEffect(() => {
    function syncTheme(event) {
      if (event.detail === 'light' || event.detail === 'dark') setTheme(event.detail)
    }

    window.addEventListener(themeChangeEvent, syncTheme)
    return () => window.removeEventListener(themeChangeEvent, syncTheme)
  }, [])

  useEffect(() => {
    localStorage.setItem('vm-palette', palette)
  }, [palette])

  useEffect(() => {
    if (!paletteOpen) return undefined

    function dismissOutside(event) {
      if (!paletteRef.current?.contains(event.target) && !paletteMenuRef.current?.contains(event.target)) {
        setPaletteOpen(false)
      }
    }

    function dismissOnEscape(event) {
      if (event.key === 'Escape') setPaletteOpen(false)
    }

    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [paletteOpen])

  useEffect(() => {
    let active = true
    const url = new URL(window.location.href)
    const actionCode = url.searchParams.get('oobCode')
    if (identityPlatformAuth && url.searchParams.get('mode') === 'verifyEmail' && actionCode) {
      applyActionCode(identityPlatformAuth, actionCode)
        .then(() => { if (active) setMessage('Email verified. Sign in here to activate your customer account.') })
        .catch(() => { if (active) setError('This verification link is invalid or expired. Request a new one.') })
        .finally(() => {
          url.search = ''
          url.hash = ''
          window.history.replaceState({}, document.title, `${url.pathname}${url.hash}`)
        })
    }
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!account) return undefined
    const refreshOrders = () => {
      if (document.visibilityState === 'visible') void refreshCustomerOrders(true)
    }

    const timer = window.setInterval(() => { void refreshOrders() }, inboxRefreshIntervalMs)
    window.addEventListener('focus', refreshOrders)
    document.addEventListener('visibilitychange', refreshOrders)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshOrders)
      document.removeEventListener('visibilitychange', refreshOrders)
      orderRefreshController.current?.abort()
      orderRefreshController.current = null
    }
  }, [account])

  useEffect(() => {
    const active = { current: true }
    const devUser = getDevAuthUser()
    if (devUser?.devRole === 'customer') {
      setAccountSessionReady(true)
      void apiRequest('/api/customer/orders')
        .then((ownOrders) => { if (active.current) setOrders(ownOrders) })
        .catch((cause) => { if (active.current) setError(cause.message) })
    } else if (devUser?.devRole === 'owner') {
      window.location.replace('/')
      return () => { active.current = false }
    }

    if (!identityPlatformAuth) return () => { active.current = false }
    const unsubscribe = onAuthStateChanged(identityPlatformAuth, async (user) => {
      if (getDevAuthUser()) return
      if (!user) {
        setAccount(null)
        setAccountSessionReady(true)
        return
      }
      try {
        await completeCustomerSignIn(user, () => active.current)
      } catch (cause) {
        if (active.current && identityPlatformAuth.currentUser?.uid === user.uid) {
          setAccount(null)
          setError(cause instanceof Error ? cause.message : 'Could not verify the customer session.')
          if (user.phoneNumber) setAuthPanelOpen(true)
        }
      } finally {
        if (active.current) setAccountSessionReady(true)
      }
    })
    return () => {
      active.current = false
      unsubscribe()
    }
  }, [completeCustomerSignIn])

  useEffect(() => {
    const searchTerm = query.trim()
    if (
      !locationSelected
      || searchTerm.length < 2
      || (nearbyMode && !nearbyLocation)
      || (!nearbyMode && region.trim().length < 2)
    ) return undefined

    const controller = new AbortController()
    const key = medicineSuggestionKey(searchTerm, region, nearbyMode, nearbyLocation)
    const timer = window.setTimeout(() => {
      void loadMedicineSuggestions(
        searchTerm,
        region,
        nearbyMode ? nearbyLocation : null,
        controller.signal,
      ).then((result) => {
        if (controller.signal.aborted) return
        setSuggestionData({ key, ...result })
        setSuggestionFailure(null)
      }).catch((cause) => {
        if (controller.signal.aborted || cause.name === 'AbortError') return
        setSuggestionFailure({
          key,
          message: cause instanceof Error ? cause.message : 'Medicine suggestions could not be loaded.',
        })
      })
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [locationSelected, nearbyLocation, nearbyMode, query, region])

  useEffect(() => {
    if (!chatStore && catalog.length) setChatStore(catalog[0].id)
  }, [catalog, chatStore])

  useEffect(() => {
    if (!account || !chatStore) {
      setChatMessages([])
      setChatThreadId('')
      return
    }
    let active = true
    const refresh = async () => {
      try {
        const result = await apiRequest(`/api/customer/chat?store_id=${encodeURIComponent(chatStore)}`)
        if (active) {
          setChatMessages(result)
          setChatThreadId(result.at(-1)?.thread_id || '')
        }
      } catch (cause) {
        if (active) setError(cause.message)
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [account, chatStore])

  function clearCatalogResults() {
    setCatalog([])
    setCatalogCategories([])
    setCatalogQuery('')
    setCatalogCategory('')
    setCatalogRegion('')
    setCatalogNearby(false)
    setCatalogLocation(null)
    setCart({})
    setCartStore('')
    resetPharmacyDirectoryControls()
    setCatalogSort('nearest')
  }

  function resetPharmacyDirectoryControls() {
    setPharmacyFilter('')
    setCatalogSort('nearest')
    setVisiblePharmacyCount(6)
  }

  function clearMedicineResults() {
    setCatalog((current) => current.map((store) => ({ ...store, medicines: [] })))
    setCatalogQuery('')
    setCatalogCategory('')
    setCart({})
    setCartStore('')
    setError('')
    resetPharmacyDirectoryControls()
  }

  async function loadStoreDirectory(regionName, location = null) {
    const nearby = Boolean(location)
    if (activeStorefrontPage !== 'diagnostic-category' && !pharmacyDetailsId) {
      navigateStorefrontPage(activeStorefrontPage === 'quick-order' ? 'quick-order' : 'pharmacies')
    }
    resetPharmacyDirectoryControls()
    setCatalogCategories([])
    setCatalogCategory('')
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const stores = nearby
        ? await loadNearbyCatalog('', location, false)
        : await loadCatalog('', regionName)
      setCatalog(stores)
      setCatalogQuery('')
      setCatalogRegion(regionName)
      setCatalogNearby(nearby)
      setCatalogLocation(location)
      setCart({})
      setCartStore('')
      try {
        setCatalogCategories(await loadCatalogCategories(regionName, location))
      } catch (cause) {
        setError(cause instanceof Error
          ? `Pharmacy listings loaded, but product categories could not be loaded: ${cause.message}`
          : 'Pharmacy listings loaded, but product categories could not be loaded.')
      }
    } catch (cause) {
      setCatalog([])
      setCatalogCategories([])
      setCatalogQuery('')
      setCatalogCategory('')
      setCatalogRegion(regionName)
      setCatalogNearby(nearby)
      setCatalogLocation(location)
      setError(cause instanceof Error ? cause.message : 'Could not load pharmacies in this location.')
    } finally {
      setBusy(false)
    }
  }

  async function search(event) {
    event.preventDefault()
    if (!locationSelected) {
      setError('Choose your current location, select a map location, or enter a city/locality first.')
      return
    }
    navigateStorefrontPage('pharmacies')
    setCatalogCategory('')
    if (nearbyMode) {
      if (!nearbyLocation) {
        setError('Choose a location on the map or use your current location before searching nearby.')
        return
      }
      await searchNearby(nearbyLocation)
      return
    }
    const regionName = region.trim()
    if (regionName.length < 2) {
      setError('Enter a city or locality to find participating pharmacies.')
      return
    }
    resetPharmacyDirectoryControls()
    setBusy(true)
    setError('')
    try {
      const stores = await loadCatalog(query, regionName, catalogAiAssist && Boolean(account))
      setCatalog(stores)
      if (catalogNearby || regionName.toLocaleLowerCase() !== catalogRegion.toLocaleLowerCase() || query.trim() !== catalogQuery) {
        setCart({})
        setCartStore('')
      }
      setCatalogNearby(false)
      setCatalogLocation(null)
      setCatalogRegion(regionName)
      setCatalogQuery(query.trim())
      if (!stores.length) setMessage(`No participating pharmacies are registered in ${regionName}. Try another nearby area.`)
      else setMessage('')
    } catch (cause) {
      setCatalog((current) => current.map((store) => ({ ...store, medicines: [] })))
      setCatalogQuery(query.trim())
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function searchNearby(location) {
    resetPharmacyDirectoryControls()
    setCatalogCategory('')
    setBusy(true)
    setError('')
    try {
      const stores = await loadNearbyCatalog(query, location, catalogAiAssist && Boolean(account))
      const locationChanged = !catalogLocation
        || Math.abs(catalogLocation.latitude - location.latitude) > 0.0001
        || Math.abs(catalogLocation.longitude - location.longitude) > 0.0001
      if (!catalogNearby || locationChanged || query.trim() !== catalogQuery) {
        setCart({})
        setCartStore('')
      }
      setCatalog(stores)
      setCatalogNearby(true)
      setCatalogLocation(location)
      setCatalogRegion('')
      setCatalogQuery(query.trim())
      if (!stores.length) setMessage('No participating pharmacies with registered coordinates were found within 25 km. Try another location or search by city/locality.')
      else setMessage('Showing pharmacies within 25 km, sorted by distance.')
    } catch (cause) {
      setCatalog((current) => current.map((store) => ({ ...store, medicines: [] })))
      setCatalogQuery(query.trim())
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  function useCurrentLocation() {
    const requestId = ++currentLocationLookupRequestId.current
    setBusy(true)
    setError('')
    void getCurrentPosition({ enableHighAccuracy: false, maximumAge: 60_000, timeout: 10_000 })
      .then(async (position) => {
        const location = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }
        let address = null
        let addressLookupError = ''
        try {
          const { Geocoder } = await loadGoogleMapsLibraries()
          const response = await new Geocoder().geocode({
            location: { lat: location.latitude, lng: location.longitude },
            region: 'IN',
          })
          address = locationAddressFromGeocoder(response.results || [], t('Current location'))
          if (!address || address.label === t('Current location')) {
            throw new Error(t('No address was found for this location.'))
          }
        } catch (cause) {
          addressLookupError = cause instanceof Error
            ? cause.message
            : t('No address could be resolved for the current location.')
        }
        if (requestId !== currentLocationLookupRequestId.current) return

        clearCatalogResults()
        setLocationSelected(true)
        setLocationName(address?.name || t('Current location'))
        setLocationLabel(address?.label || t('Current location'))
        setSelectedMapAddress(address ? {
          name: address.name || t('Current location'),
          label: address.label,
          postalCode: address.postalCode,
        } : null)
        setMapAddressDetailsOpen(false)
        setLocationDetailsOpen(false)
        setNearbyMode(true)
        setNearbyLocation(location)
        setShowMap(true)
        await loadStoreDirectory('', location)
        if (addressLookupError && requestId === currentLocationLookupRequestId.current) {
          setMessage(`${t('Current location selected, but address details could not be resolved.')} ${addressLookupError}`)
        }
      })
      .catch((cause) => {
        if (requestId !== currentLocationLookupRequestId.current) return
        setBusy(false)
        setError(isLocationPermissionDenied(cause)
          ? 'Location permission was denied. Select a map location or search by city/locality instead.'
          : isLocationTimeout(cause)
            ? 'Could not get your location in time. Try again, select a map location, or search by city/locality.'
            : cause instanceof Error && cause.message.includes('not supported')
              ? 'Location access is not supported by this browser. Select a map location or search by city/locality.'
              : 'Could not get your location. Select a map location or search by city/locality.')
      })
  }

  async function chooseArea(event) {
    event.preventDefault()
    const selectedRegion = region.trim()
    if (selectedRegion.length < 2) {
      setError('Enter a city or locality name.')
      return
    }
    currentLocationLookupRequestId.current += 1
    setLocationSelected(true)
    setLocationName(selectedRegion)
    setLocationLabel(selectedRegion)
    setSelectedMapAddress(null)
    setMapAddressDetailsOpen(false)
    setLocationDetailsOpen(false)
    setNearbyMode(false)
    setNearbyLocation(null)
    setShowMap(false)
    clearCatalogResults()
    await loadStoreDirectory(selectedRegion)
  }

  function chooseMapLocation(location) {
    currentLocationLookupRequestId.current += 1
    clearCatalogResults()
    setLocationSelected(true)
    const name = location.name || location.label.split(',')[0] || location.label
    const address = {
      name,
      label: location.label,
      postalCode: location.postalCode || '',
    }
    setLocationName(name)
    setLocationLabel(location.label)
    setSelectedMapAddress(address)
    setMapAddressDetailsOpen(false)
    setLocationDetailsOpen(false)
    setRegion('')
    setNearbyMode(true)
    setNearbyLocation({ latitude: location.latitude, longitude: location.longitude })
    setShowMap(true)
    void loadStoreDirectory('', { latitude: location.latitude, longitude: location.longitude })
  }

  function changeLocation() {
    currentLocationLookupRequestId.current += 1
    setBusy(false)
    clearCatalogResults()
    setLocationSelected(false)
    setActiveStorefrontPage('home')
    setPharmacyDetailsId('')
    setSelectedDiagnosticCategory(null)
    setLocationName('')
    setLocationLabel('')
    setSelectedMapAddress(null)
    setMapAddressDetailsOpen(false)
    setLocationDetailsOpen(false)
    setNearbyMode(false)
    setNearbyLocation(null)
    setShowMap(false)
    setMessage('Choose your current location, select a map location, or search by city/locality.')
    setError('')
    const url = new URL(window.location.href)
    url.searchParams.delete('page')
    url.searchParams.delete('pharmacy')
    url.searchParams.delete('category')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }

  async function captureSearchScreenshot() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Screen capture is not supported by this browser. Upload a saved screenshot instead.')
      return
    }
    setCapturingScreen(true)
    setError('')
    let stream
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
      const video = document.createElement('video')
      video.srcObject = stream
      await new Promise((resolve, reject) => {
        video.addEventListener('loadedmetadata', resolve, { once: true })
        video.addEventListener('error', () => reject(new Error('Could not read the selected screen.')), { once: true })
        video.play().catch(reject)
      })
      if (!video.videoWidth || !video.videoHeight) throw new Error('The selected screen is not ready. Try capturing it again.')
      const scale = Math.min(1, 1600 / video.videoWidth, 1200 / video.videoHeight)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not capture the selected screen. Upload a screenshot instead.')
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      setSourcingImage(canvas.toDataURL('image/jpeg', 0.75))
      setSourcingImageName('Captured web-search screen')
    } catch (cause) {
      setError(cause instanceof Error && cause.name === 'NotAllowedError'
        ? 'Screen sharing was cancelled. You can upload a saved screenshot instead.'
        : cause instanceof Error ? cause.message : 'Could not capture the selected screen.')
    } finally {
      stream?.getTracks().forEach((track) => track.stop())
      setCapturingScreen(false)
    }
  }

  function chooseSourcingScreenshot(event) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2_000_000) {
      setError('Choose a PNG, JPEG, or WebP screenshot smaller than 2 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('Could not read the selected screenshot.')
        return
      }
      setSourcingImage(reader.result)
      setSourcingImageName(file.name)
      setError('')
    }
    reader.onerror = () => setError('Could not read the selected screenshot.')
    reader.readAsDataURL(file)
  }

  async function submitSourcingRequest(event) {
    event.preventDefault()
    if (!account || !sourcingStore || !sourcingImage) {
      setError('Sign in and attach a screenshot before sending the sourcing request.')
      return
    }
    const form = new FormData(event.currentTarget)
    const selectedStore = catalog.find((store) => store.id === sourcingStore)
    if (!selectedStore) {
      setError('Select a pharmacy from the current search results before sending the request.')
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await apiRequest('/api/public/sourcing-requests', {
        method: 'POST',
        body: {
          store_id: sourcingStore,
          region: selectedStore.region,
          customer_name: form.get('sourcing_name'),
          customer_phone: form.get('sourcing_phone'),
          delivery_address: form.get('sourcing_address'),
          medicine_name: form.get('sourcing_medicine'),
          quantity: Number(form.get('sourcing_quantity')),
          screenshot_data: sourcingImage,
          privacy_notice_accepted: form.get('sourcing_privacy_notice') === 'on',
        },
      })
      setSourcingOpen(false)
      setSourcingImage('')
      setSourcingImageName('')
      setOrders(await apiRequest('/api/customer/orders'))
      setMessage(`${result.message} Store email notification: ${result.notification_status}. WhatsApp update: ${result.whatsapp_notification_status}.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sourcing request could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  function resetCheckoutOptions() {
    setFulfillmentPreference('home_delivery')
    setRequestedDeliveryWindow(getDeliveryWindows()[0] || '')
    setRequest90DayPack(false)
    setRequestRefillReminder(false)
    setColdChainHandlingAcknowledged(false)
  }

  function addToCart(storeId, medicineId) {
    if (cartStore && cartStore !== storeId) {
      setError('Select this pharmacy before adding a medicine. Your cart contains items from only one pharmacy at a time.')
      return
    }
    if (!cartStore) setCartStore(storeId)
    resetCheckoutOptions()
    setCheckoutPreview(null)
    setCart((current) => ({ ...current, [medicineId]: (current[medicineId] || 0) + 1 }))
  }

  function chooseStore(storeId) {
    setCheckoutPreview(null)
    if (cartStore && cartStore !== storeId && Object.keys(cart).length) {
      if (!window.confirm('Switch to this pharmacy? Your current cart will be cleared.')) return
      resetCheckoutOptions()
      setCart({})
    }
    setCartStore(storeId)
    setSourcingStore(storeId)
    setMessage('')
  }

  function openSourcingRequest(storeId, medicineName = query.trim()) {
    const switchingStore = cartStore && cartStore !== storeId
    if (switchingStore && Object.keys(cart).length) {
      if (!window.confirm('Switch to this pharmacy? Your current cart will be cleared.')) return
    }
    if (switchingStore) {
      setCart({})
    }
    setCartStore(storeId)
    setSourcingStore(storeId)
    setQuery(medicineName)
    setSourcingOpen(true)
  }

  async function submitOrder(event) {
    event.preventDefault()
    if (!account || !cartStore || !Object.keys(cart).length) return
    const selectedStore = catalog.find((store) => store.id === cartStore)
    if (!selectedStore) {
      setError('Search again and select a pharmacy before submitting your request.')
      return
    }
    if (offlineDemo && account?.devRole === 'customer' && selectedStore.id !== 'demo-pharmacy-1') {
      setError('Local mock requests can only be sent to the sample pharmacy linked to the mock owner workspace.')
      return
    }
    if (fulfillmentPreference === 'home_delivery' && !requestedDeliveryWindow) {
      setError('Choose a preferred 2-hour delivery window before sending the pharmacy request.')
      return
    }
    if (hasColdChainItems && !coldChainHandlingAcknowledged) {
      setError('Acknowledge the cold-chain handling requirement before sending this request.')
      return
    }
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await apiRequest('/api/public/orders', {
        method: 'POST',
        body: {
          store_id: cartStore,
          region: selectedStore.region,
          customer_name: form.get('name'),
          customer_phone: form.get('phone'),
          delivery_address: fulfillmentPreference === 'home_delivery' ? form.get('address') : null,
          fulfillment_preference: fulfillmentPreference,
          requested_fulfillment_window: fulfillmentPreference === 'home_delivery'
            ? requestedDeliveryWindow
            : '15-minute preparation requested',
          cold_chain_handling_acknowledged: coldChainHandlingAcknowledged,
          privacy_notice_accepted: form.get('privacy_notice') === 'on',
          ...(offlineDemo && selectedFamilyProfileId ? { family_profile_id: Number(selectedFamilyProfileId) } : {}),
          items: Object.entries(cart).map(([medicine_id, quantity]) => ({
            medicine_id: Number(medicine_id),
            quantity,
            ...(request90DayPack ? { requested_days_supply: 90 } : {}),
            ...(request90DayPack && requestRefillReminder ? { refill_reminder_days_before: 5 } : {}),
          })),
        },
      })
      setCart({})
      resetCheckoutOptions()
      const ownOrders = await apiRequest('/api/customer/orders')
      setOrders(ownOrders)
      setMessage(offlineDemo && account?.devRole === 'customer'
        ? `${result.message} No real email, WhatsApp, payment, or delivery was triggered.`
        : `${result.message} Store email notification: ${result.notification_status}. WhatsApp update: ${result.whatsapp_notification_status}.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Order request could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  async function sendChat(event) {
    event.preventDefault()
    if (!chatStore || !account || !chatStoreOptions.some((store) => String(store.id) === String(chatStore))) return
    const body = chatDraft.trim()
    if (!body) return
    setBusy(true)
    setError('')
    try {
      const sent = await apiRequest('/api/customer/chat', { method: 'POST', body: { store_id: chatStore, thread_id: chatThreadId || null, body, ai_assist: aiAssist } })
      setChatThreadId(sent.thread_id)
      setChatDraft('')
      setChatMessages((current) => [...current, sent, sent.bot_message])
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  function openChatForOrder(order) {
    if (!order?.store_id) {
      setError(t('The pharmacy for this request is unavailable.'))
      return
    }
    setChatStore(String(order.store_id))
    setSelectedOrder(null)
    setChatOpen(true)
  }

  async function askHelpWithSources(event) {
    event.preventDefault()
    if (!account || !helpQuery.trim() || helpBusy) return
    setHelpBusy(true)
    setHelpError('')
    setHelpAnswer(null)
    try {
      const result = await apiRequest('/api/rag/answers', {
        method: 'POST',
        body: { query: helpQuery.trim() },
      })
      setHelpAnswer(result)
    } catch (cause) {
      setHelpError(cause instanceof Error ? cause.message : 'Help search is unavailable. Contact the selected pharmacy.')
    } finally {
      setHelpBusy(false)
    }
  }

  async function rateHelpAnswer(helpful) {
    if (!helpAnswer?.trace_id) return
    try {
      await apiRequest('/api/rag/feedback', {
        method: 'POST',
        body: { helpful, trace_id: helpAnswer.trace_id },
      })
      setHelpAnswer((current) => current ? { ...current, feedback: helpful } : current)
    } catch {
      setHelpAnswer((current) => current ? { ...current, feedback_error: true } : current)
    }
  }

  async function saveReportConsent(granted) {
    if (!account) {
      setError('Sign in before uploading a medical report.')
      openCustomerAccount()
      return
    }
    setReportConsentBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'medical_reports', granted, notice_version: '2026-12-09-v1' },
      })
      setReportConsent(granted)
      setReportConsentSubject(account.uid)
      if (!granted) {
        setReportFile('')
        setReportFileName('')
        setReportCapture(null)
        setMedicalReports([])
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Report consent could not be updated.')
    } finally {
      setReportConsentBusy(false)
    }
  }

  function chooseReportFile(event) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.type) || file.size > 8_000_000) {
      setError('Choose a PNG, JPEG, WebP, or PDF report smaller than 8 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('Could not read the selected report.')
        return
      }
      setReportFile(reader.result)
      setReportFileName(file.name)
      setReportCapture(null)
      setError('')
    }
    reader.onerror = () => setError('Could not read the selected report.')
    reader.readAsDataURL(file)
  }

  async function captureReport(event) {
    event.preventDefault()
    if (!account || !reportConsentActive || !reportFile) return
    setReportBusy(true)
    setError('')
    try {
      const result = await apiRequest('/api/medical-reports/capture', {
        method: 'POST',
        body: { file_data: reportFile, consent_notice_version: '2026-12-09-v1' },
      })
      if (result.error === 'not_a_medical_report') {
        setReportCapture(null)
        setError('This image was not identified as a medical report. Ask a pharmacist for help.')
        return
      }
      setReportCapture(result)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The report could not be read.')
    } finally {
      setReportBusy(false)
    }
  }

  async function confirmReport(event) {
    event.preventDefault()
    if (!reportCapture || !reportFile) return
    setReportBusy(true)
    setError('')
    const tests = reportCapture.sections.flatMap((section) =>
      section.tests.map((test) => ({
        section_name: section.name,
        name: test.name,
        value: test.value,
        unit: test.unit,
        reference_range: test.reference_range,
        confidence: test.confidence,
      })),
    )
    if (!tests.length) {
      setError('No confirmed test values are available to save.')
      setReportBusy(false)
      return
    }
    try {
      const form = new FormData(event.currentTarget)
      const result = await apiRequest('/api/medical-reports/confirm', {
        method: 'POST',
        body: {
          file_data: reportFile,
          report_date: form.get('report_date') || reportCapture.report_date,
          lab_name: form.get('lab_name') || reportCapture.lab_name,
          report_type: form.get('report_type') || reportCapture.report_type,
          patient_name: form.get('patient_name') || reportCapture.patient_name,
          consent_confirmed: true,
          tests,
        },
      })
      setReportCapture(null)
      setReportFile('')
      setReportFileName('')
      setMedicalReports(await apiRequest('/api/medical-reports'))
      setMessage(`Report #${result.report_id} was saved for organization after your confirmation. No clinical interpretation was performed.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Report could not be saved.')
    } finally {
      setReportBusy(false)
    }
  }

  async function saveReminderConsent(granted) {
    if (!account) {
      setError('Sign in before using dose reminders.')
      openCustomerAccount()
      return
    }
    setReminderConsentBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'medication_reminders', granted, notice_version: '2026-12-08-v1' },
      })
      setReminderConsent(granted)
      setReminderConsentSubject(account.uid)
      if (!granted) {
        setReminders([])
        setSmartRefills([])
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Reminder consent could not be updated.')
    } finally {
      setReminderConsentBusy(false)
    }
  }

  async function saveWhatsappConsent(granted) {
    if (!account || offlineDemo) {
      setError('Sign in with a real customer account to manage WhatsApp order updates.')
      return
    }
    setWhatsappConsentBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'whatsapp_order_updates', granted, notice_version: '2026-12-11-v1' },
      })
      setWhatsappConsent(granted)
      setMessage(granted
        ? 'WhatsApp order updates are enabled for your verified sign-in phone.'
        : 'WhatsApp order updates are turned off.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'WhatsApp notification preference could not be updated.')
    } finally {
      setWhatsappConsentBusy(false)
    }
  }

  async function createReminder(event) {
    event.preventDefault()
    if (!account || !reminderConsentActive || !cartStore) {
      setError('Sign in, give reminder consent, and choose a pharmacy and medicine.')
      return
    }
    const form = new FormData(event.currentTarget)
    const medicineId = Number(form.get('medicine_id'))
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/reminders', {
        method: 'POST',
        body: {
          store_id: cartStore,
          medicine_id: medicineId,
          period: form.get('period'),
          scheduled_time: form.get('scheduled_time'),
          quantity_remaining: Number(form.get('quantity_remaining')),
        },
      })
      const [reminderResult, refillResult] = await Promise.all([
        apiRequest('/api/customer/reminders'),
        apiRequest('/api/customer/refills'),
      ])
      setReminders(reminderResult.reminders)
      setSmartRefills(refillResult.refills)
      setMessage('Reminder saved. This is for tracking only; follow the product label and pharmacist guidance.')
      event.currentTarget.reset()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Reminder could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  async function markTaken(reminderId) {
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/api/customer/reminders/${reminderId}/taken`, {
        method: 'POST',
        body: { taken: true },
      })
      const [reminderResult, refillResult] = await Promise.all([
        apiRequest('/api/customer/reminders'),
        apiRequest('/api/customer/refills'),
      ])
      setReminders(reminderResult.reminders)
      setSmartRefills(refillResult.refills)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Dose could not be marked.')
    } finally {
      setBusy(false)
    }
  }

  function reorderLatestRequest() {
    const latestOrder = orders[0]
    const itemName = latestOrder?.sourcing_medicine_name || latestOrder?.items?.[0]?.name
    if (!itemName) {
      setMessage('There is no previous item to search for yet.')
      return
    }
    setQuery(itemName)
    setMessage('Previous item added to search. Check current availability and choose a pharmacy before requesting it again.')
    focusGlobalMedicineSearch()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function browseCategory(category) {
    navigateStorefrontPage('pharmacies')
    setQuery('')
    setCatalog([])
    setCatalogQuery('')
    setCatalogCategory(category)
    setMessage(`Browsing listed ${category.toLocaleLowerCase()} products in ${locationLabel}. Confirm exact products and prices with the pharmacy.`)
    resetPharmacyDirectoryControls()
    setBusy(true)
    setError('')
    try {
      const categories = catalogCategories.filter((candidate) =>
        getCategoryDisplayName(candidate).toLocaleLowerCase() === getCategoryDisplayName(category).toLocaleLowerCase()
      )
      const categoryResults = await Promise.all(categories.map((selectedCategory) => nearbyMode
        ? loadNearbyCatalog('', nearbyLocation, false, selectedCategory)
        : loadCatalog('', region.trim(), false, selectedCategory)))
      const storeMap = new Map()
      for (const store of categoryResults.flat()) {
        const existing = storeMap.get(store.id)
        if (existing) existing.medicines.push(...(store.medicines || []))
        else storeMap.set(store.id, { ...store, medicines: [...(store.medicines || [])] })
      }
      const filteredStores = [...storeMap.values()].map((store) => ({
        ...store,
        medicines: [...new Map(store.medicines.map((medicine) => [medicine.id, medicine])).values()],
      })).filter((store) => store.medicines.length > 0)
      setCatalog(filteredStores)
      setCatalogNearby(nearbyMode)
      setCatalogQuery('')
      setCatalogCategory(category)
      setCatalogRegion(nearbyMode ? '' : region.trim())
      if (!filteredStores.length) setMessage(`No listed ${category.toLocaleLowerCase()} products were found in ${locationLabel}.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The category could not be loaded.')
    } finally {
      setBusy(false)
    }
    document.getElementById('store-results')?.scrollIntoView({ behavior: 'smooth' })
  }

  function browseAllPharmacies() {
    if (catalogNearby && catalogLocation) {
      void loadStoreDirectory('', catalogLocation)
      return
    }
    void loadStoreDirectory(catalogRegion || region.trim())
  }

  function selectDiagnosticCategory(category) {
    const selectedCategory = diagnosticCategoryById.get(category.id)
    if (!selectedCategory || !isLocalDemoBuild()) return
    setActiveStorefrontPage('diagnostic-category')
    setSelectedDiagnosticCategory(selectedCategory)
    setDiagnosticSort('sample-order')
    const url = new URL(window.location.href)
    url.searchParams.set('page', 'diagnostic-category')
    url.searchParams.set('category', selectedCategory.id)
    window.history.pushState({ appView: true, tab: 'diagnostic-category', workspace: null }, '', `${url.pathname}${url.search}${url.hash}`)
  }

  function toggleDiagnosticDemoItem(itemKey) {
    setDiagnosticDemoList((current) => {
      const next = new Set(current)
      if (next.has(itemKey)) next.delete(itemKey)
      else next.add(itemKey)
      return next
    })
  }

  async function customerSignOut() {
    try {
      if (isDevAuthUser(account)) clearDevAuthSession()
      else if (identityPlatformAuth) await signOut(identityPlatformAuth)
      setAccount(null)
      setOrders([])
      setCatalogAiAssist(false)
      setAiAssist(false)
      setReminderConsent(false)
      setReminderConsentSubject('')
      setReminders([])
      setSmartRefills([])
      setReportConsent(false)
      setReportConsentSubject('')
      setMedicalReports([])
      setError('')
      changeLocation()
      setMessage('You are signed out.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out.')
    }
  }

  function continueAsDevelopmentCustomer() {
    try {
      startDevAuthSession('customer')
      setAccount(getDevAuthUser())
      setAccountSessionReady(true)
      closeCustomerAccount()
      if (window.location.pathname === '/account') returnToCustomerHome()
      setBusy(true)
      setError('')
      setMessage('')
      void apiRequest('/api/customer/orders')
        .then(setOrders)
        .catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load customer requests.'))
        .finally(() => setBusy(false))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : isLocalDemoBuild() ? 'Could not start the mock demo session.' : 'Could not start the local development session.')
    }
  }

  const cartItems = (catalog.find((store) => store.id === cartStore)?.medicines || [])
    .filter((medicine) => cart[medicine.id])
    .map((medicine) => ({
      ...medicine,
      store_id: cartStore,
      name: medicine.name,
      quantity: cart[medicine.id],
      unit_price: Number(medicine.price),
      amount: Number(medicine.price) * cart[medicine.id],
    }))
  const cartTotal = cartItems.reduce((sum, item) => sum + item.amount, 0)
  const hasColdChainItems = cartItems.some((item) => item.storage_type === 'COLD_CHAIN')
  const checkoutOptions = {
    comparisonCatalog: catalog,
    fulfillmentPreference,
    onFulfillmentPreferenceChange: (value) => {
      setFulfillmentPreference(value)
      if (value === 'store_pickup') {
        setRequestedDeliveryWindow('15-minute counter pickup requested')
      } else if (value === 'home_delivery' && requestedDeliveryWindow.includes('pickup')) {
        setRequestedDeliveryWindow(getDeliveryWindows()[0] || '')
      }
    },
    requestedDeliveryWindow,
    onRequestedDeliveryWindowChange: setRequestedDeliveryWindow,
    request90DayPack,
    onRequest90DayPackChange: (value) => {
      setRequest90DayPack(value)
      if (!value) setRequestRefillReminder(false)
    },
    requestRefillReminder,
    onRequestRefillReminderChange: setRequestRefillReminder,
    coldChainHandlingAcknowledged,
    onColdChainHandlingAcknowledgedChange: setColdChainHandlingAcknowledged,
  }
  const hasAvailableMatches = catalog.some((store) => store.medicines.some((medicine) => medicine.available))
  const normalizedPharmacyFilter = pharmacyFilter.trim().toLocaleLowerCase()
  const filteredCatalog = catalog.filter((store) => {
    const searchableDetails = [
      store.name,
      store.region,
      store.address,
      store.postal_code,
      ...store.medicines.flatMap((medicine) => [
        medicine.name,
        medicine.generic,
        medicine.brand,
        medicine.category,
      ]),
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase()
    return !normalizedPharmacyFilter || searchableDetails.includes(normalizedPharmacyFilter)
  })
  const exactCatalogComparisons = groupExactCatalogListings(filteredCatalog)
  const sortedCatalog = [...filteredCatalog]
  const availableAtStore = (store) => store.medicines.some((medicine) => medicine.available)
  const lowestAvailablePrice = (store) => store.medicines.reduce((lowest, medicine) => {
    const price = Number(medicine.price)
    return medicine.available && Number.isFinite(price) ? Math.min(lowest, price) : lowest
  }, Number.POSITIVE_INFINITY)
  if (catalogSort === 'name') {
    sortedCatalog.sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }))
  } else if (catalogSort === 'name-descending') {
    sortedCatalog.sort((left, right) => right.name.localeCompare(left.name, undefined, { sensitivity: 'base' }))
  } else if (catalogSort === 'nearest') {
    sortedCatalog.sort((left, right) =>
      (left.distance_km ?? Number.POSITIVE_INFINITY) - (right.distance_km ?? Number.POSITIVE_INFINITY)
      || left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    )
  } else if (catalogSort === 'farthest') {
    sortedCatalog.sort((left, right) => {
      if (left.distance_km == null) return right.distance_km == null ? 0 : 1
      if (right.distance_km == null) return -1
      return right.distance_km - left.distance_km
        || left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    })
  } else if (catalogSort === 'availability') {
    sortedCatalog.sort((left, right) =>
      Number(availableAtStore(right)) - Number(availableAtStore(left))
      || (catalogNearby
        ? (left.distance_km ?? Number.POSITIVE_INFINITY) - (right.distance_km ?? Number.POSITIVE_INFINITY)
        : 0)
      || left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    )
  } else if (catalogSort === 'price') {
    sortedCatalog.sort((left, right) =>
      lowestAvailablePrice(left) - lowestAvailablePrice(right)
      || left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    )
  }
  const visibleCatalog = sortedCatalog.slice(0, visiblePharmacyCount)
  const uniqueCatalogCategories = [...new Map([...medicineIndustryCategories, ...catalogCategories].map((category) => [
    getCategoryDisplayName(category).toLocaleLowerCase(),
    category,
  ])).values()]
  const categoryProducts = visibleCatalog.flatMap((store) =>
    store.medicines.map((medicine) => ({ store, medicine }))
  )
  const aiCatalogMatches = catalog.flatMap((store) =>
    store.medicines
      .filter((medicine) => medicine.ai_assisted)
      .map((medicine) => ({ store, medicine }))
  )
  const webSearchUrl = query.trim()
    ? `https://www.google.com/search?q=${encodeURIComponent(`${query.trim()} medicine`)}`
    : ''
  const activeSuggestionKey = medicineSuggestionKey(query, region, nearbyMode, nearbyLocation)
  const activeSuggestions = suggestionData?.key === activeSuggestionKey ? suggestionData.suggestions : []
  const activeCorrection = suggestionData?.key === activeSuggestionKey ? suggestionData.correction : null
  const activeSuggestionFailure = suggestionFailure?.key === activeSuggestionKey ? suggestionFailure.message : ''
  const customerName = (
    account?.displayName?.trim()
    || orders.find((order) => order.customer_name?.trim())?.customer_name?.trim()
    || (isDevAuthUser(account) ? 'Venkat' : '')
  ).split(/\s+/)[0] || t('Customer')
  const popupStore = catalog.find((store) => store.id === popupStoreId)
  const reminderConsentActive = Boolean(account && reminderConsent && reminderConsentSubject === account.uid)
  const reminderEnabled = Boolean(featureFlags?.medication_reminders)
  const reportConsentActive = Boolean(account && reportConsent && reportConsentSubject === account.uid)
  const reportEnabled = Boolean(featureFlags?.medical_reports)
  const latestOrder = orders[0]
  const latestOrderItem = latestOrder?.sourcing_medicine_name || latestOrder?.items?.[0]?.name || ''
  const chatStoreOptions = [...new Map([
    ...catalog,
    ...orders.filter((order) => order.store_id != null).map((order) => ({
      id: String(order.store_id),
      name: order.store_name,
      region: order.region,
    })),
  ].map((store) => [String(store.id), store])).values()]
  const selectedChatStore = chatStoreOptions.find((store) => String(store.id) === String(chatStore))
    || chatStoreOptions[0]
  const whatsappChatUrl = offlineDemo ? '' : getWhatsAppSupportUrl(
    selectedChatStore?.phone,
    'Hello, I have a question about your pharmacy.',
  )
  const hasSelectedChatStore = chatStoreOptions.some((store) => String(store.id) === String(chatStore))
  const chatSendUnavailableReason = !chatStoreOptions.length
    ? t('Sending is disabled until a pharmacy request is available.')
    : !hasSelectedChatStore
      ? t('Choose a pharmacy before sending a message.')
      : ''
  useEffect(() => {
    const openSupport = () => {
      if (!account) {
        openCustomerAccount()
        return
      }
      setChatOpen(true)
    }
    window.addEventListener('medvaidya:open-support', openSupport)
    return () => window.removeEventListener('medvaidya:open-support', openSupport)
  }, [account])
  const healthTimeline = [
    ...medicalReports.map((report) => ({
      id: `report-${report.id}`,
      category: 'reports',
      title: report.report_type || 'Medical report',
      detail: `${report.lab_name || 'Lab not identified'} · ${report.report_date || 'Date unclear'}`,
      date: report.created_at || report.report_date || '',
      status: report.status || 'reviewed',
    })),
    ...orders.map((order) => ({
      id: `request-${order.id}`,
      category: 'requests',
      title: order.sourcing_medicine_name || order.items?.[0]?.name || 'Medicine request',
      detail: `${order.store_name} · ${order.region}`,
      date: order.created_at || '',
      status: order.status || 'requested',
    })),
  ].filter((record) => recordFilter === 'all' || record.category === recordFilter)
    .sort((left, right) => {
      const leftTime = Date.parse(left.date)
      const rightTime = Date.parse(right.date)
      if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) return rightTime - leftTime
      return 0
    })
  const storefrontClassName = `storefront-page antialiased palette-${palette} ${theme === 'dark' ? 'storefront-theme-dark' : ''}`
  const healthDemoMode = false
  const activeCareProfile = account ? {
    name: account.displayName || 'MedVaidya customer',
    bloodGroup: 'Not Set',
    allergies: ['None recorded'],
    activeMedicines: [],
    emergencyContact: '',
    abhaAddress: 'Not Linked',
  } : healthDemoMode ? {
    name: 'Synthetic demo profile',
    bloodGroup: 'Not Set',
    allergies: ['Demo only · not real patient data'],
    activeMedicines: [],
    emergencyContact: '',
    abhaAddress: 'Not linked',
  } : null
  const switchTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    saveThemePreference(next)
  }
  const choosePalette = (value) => {
    setPalette(value)
    savePalettePreference(value)
    setPaletteOpen(false)
  }

  function openCustomerAccount() {
    setAuthPanelOpen(true)
    if (window.location.hash !== '#customer-account') {
      window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}#customer-account`)
    }
  }

  function openCustomerRequestCart() {
    if (!account) {
      openCustomerAccount()
      return
    }

    const cartSection = document.getElementById('customer-cart')
    if (cartSection) {
      cartSection.scrollIntoView({ behavior: 'smooth' })
      return
    }

    if (Object.keys(cart).length > 0 && cartStore) {
      navigateStorefrontPage('requests')
      window.setTimeout(() => document.getElementById('customer-cart')?.scrollIntoView({ behavior: 'smooth' }), 0)
      return
    }

    setMessage(t('Your request cart is empty. Search a listed medicine and add it to a request.'))
    document.getElementById('store-results')?.scrollIntoView({ behavior: 'smooth' })
  }

  function closeCustomerAccount() {
    setAuthPanelOpen(false)
    if (window.location.hash === '#customer-account') {
      window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}`)
    }
  }

  function selectMedicineSuggestion(value) {
    setQuery(value)
    setSuggestionsOpen(false)
    setActiveSuggestionIndex(-1)
    setSuggestionFailure(null)
    if (value !== catalogQuery) clearMedicineResults()
  }

  function handleMedicineSearchKeyDown(event) {
    if (event.key === 'Escape') {
      setSuggestionsOpen(false)
      setActiveSuggestionIndex(-1)
      return
    }

    if (event.key === 'ArrowDown' && activeSuggestions.length) {
      event.preventDefault()
      setSuggestionsOpen(true)
      setActiveSuggestionIndex((current) => Math.min(current + 1, activeSuggestions.length - 1))
    } else if (event.key === 'ArrowUp' && activeSuggestions.length) {
      event.preventDefault()
      setActiveSuggestionIndex((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter' && activeSuggestionIndex >= 0) {
      event.preventDefault()
      selectMedicineSuggestion(activeSuggestions[activeSuggestionIndex])
    }
  }

  function updateMedicineQuery(value) {
    const searchValue = value.replace(/\.+$/, '')
    setQuery(searchValue)
    setSuggestionsOpen(searchValue.trim().length >= 2)
    setActiveSuggestionIndex(-1)
    if (searchValue.trim() !== catalogQuery) clearMedicineResults()
  }

  const customerAccountPanel = !account && authPanelOpen && <CustomerAccountPanel
    isIdentityPlatformConfigured={isIdentityPlatformConfigured}
    devAuthEnabled={devAuthEnabled}
    onContinueAsMock={continueAsDevelopmentCustomer}
    onSuccess={completeCustomerSignIn}
    onSignUp={(user, profile) => completeCustomerSignIn(user, () => true, profile)}
    pendingUser={identityPlatformAuth?.currentUser}
    sessionError={error}
    onClose={closeCustomerAccount}
  />

  if (!accountSessionReady && window.location.pathname === '/shop') return <main className={`${storefrontClassName} storefront-customer-marketplace storefront-customer-signin-page`}>
    <p className="storefront-map-status" role="status">{t('Checking your secure session…')}</p>
  </main>

  if (!account && window.location.pathname === '/shop') return <main className={`${storefrontClassName} storefront-customer-marketplace storefront-customer-signin-page`}>
    <section className="storefront-customer-signin-hero" aria-labelledby="storefront-customer-signin-title">
      <div className="storefront-customer-signin-copy">
        <p className="storefront-eyebrow">{t('CUSTOMER ACCOUNT')}</p>
        <h1 id="storefront-customer-signin-title">{t('Find a pharmacy near you.')}</h1>
        <div className="storefront-customer-signin-actions">
          <button type="button" className="storefront-button" onClick={openCustomerAccount}>
            <Phone size={17} aria-hidden="true" />
            {t('Customer sign in')}
          </button>
        </div>
      </div>
      <figure className="storefront-customer-signin-visual">
        <StorefrontWelcomeIllustration />
        <figcaption>{t('Participating pharmacy listings')}</figcaption>
      </figure>
    </section>

    <section className="storefront-customer-public-steps" id="storefront-public-how-it-works" aria-labelledby="storefront-public-steps-title">
      <div className="storefront-customer-public-steps-heading">
        <h2 id="storefront-public-steps-title">{t('How the marketplace works')}</h2>
      </div>
      <div className="storefront-customer-public-steps-grid">
        <article>
          <span className="storefront-customer-public-step-icon"><MapPin size={19} aria-hidden="true" /></span>
          <div>
            <h3>{t('Choose your area')}</h3>
            <p>{t('Search a city or locality, use your current location, or pin a map area.')}</p>
          </div>
        </article>
        <article>
          <span className="storefront-customer-public-step-icon"><Pill size={19} aria-hidden="true" /></span>
          <div>
            <h3>{t('Explore listed products')}</h3>
            <p>{t('Listings, availability, and prices are supplied by participating pharmacies and can change.')}</p>
          </div>
        </article>
        <article>
          <span className="storefront-customer-public-step-icon"><Phone size={19} aria-hidden="true" /></span>
          <div>
            <h3>{t('Contact the pharmacy')}</h3>
            <p>{t('Ask the store to confirm details. This marketplace does not collect online payment.')}</p>
          </div>
        </article>
      </div>
    </section>

    <button type="button" className="storefront-chat-launcher" aria-label={t('WhatsApp support')} aria-haspopup="dialog" onClick={openCustomerAccount}>
      <span className="storefront-whatsapp-mark" aria-hidden="true">
        <img src="/whatsapp.svg" alt="" />
      </span>
    </button>
    {error && <p className="storefront-alert error" role="alert">{error}</p>}
    {message && <p className="storefront-alert" role="status">{message}</p>}
    {customerAccountPanel}
  </main>

  if (!locationSelected && window.location.pathname === '/shop') return <main className={`${storefrontClassName} storefront-customer-marketplace`}>
    {account && <header className="storefront-header storefront-header-location-only">
      {account && activeStorefrontPage === 'home'
        ? <a className="storefront-brand" href="/shop"><MedVBrand /></a>
        : account && <span className="storefront-brand" aria-label="MedVaidya"><MedVBrand /></span>}
      <div className="storefront-header-actions is-signed-out">
        <div className="storefront-header-preferences">
          <CustomerThemeControls
            theme={theme}
            palette={palette}
            paletteOpen={paletteOpen}
            paletteRef={paletteRef}
            paletteMenuRef={paletteMenuRef}
            onToggleTheme={switchTheme}
            onTogglePalette={() => setPaletteOpen((open) => !open)}
            onChoosePalette={choosePalette}
            showTheme
          />
        </div>
        {account && <div className="storefront-header-customer-actions">
          <CustomerRequestCartButton
            count={Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)}
            onClick={openCustomerRequestCart}
          />
          <CustomerSessionActions customerName={customerName} onSignOut={customerSignOut} />
        </div>}
      </div>
    </header>}
    {activeStorefrontPage !== 'home' && <div className="storefront-header-home-row">
      <button type="button" className="storefront-header-back" onClick={goBackFromCurrentPage} aria-label={t('Back')}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6" /></svg>
        <span>{t('Back')}</span>
      </button>
    </div>}
    <section className="storefront-hero storefront-location-landing">
      <div className="storefront-location-intro">
        <p className="storefront-location-welcome">{t('WELCOME TO MEDVAIDYA')}</p>
        <h1>{activeStorefrontPage === 'home' ? t('Good health starts close to home.') : t('Choose your search location')}</h1>
        <p className="storefront-location-description">{activeStorefrontPage === 'home'
          ? t('Find a nearby pharmacy, compare listed medicines, and speak with the store before deciding. Start with the area you know.')
          : t('Search a city or locality, use your current location, or pin a map area.')}</p>
        <div className="storefront-location-welcome-visual" aria-label={t('Nearby pharmacy and family care')}>
          <StorefrontWelcomeIllustration />
          <span className="storefront-location-welcome-note">{t('Illustrated care experience')}</span>
        </div>
      </div>
      <div className="storefront-location-panel">
        <section className="storefront-location-select" aria-label={t('Choose your search location')}>
          <p className="storefront-eyebrow">{t('START WITH YOUR AREA')}</p>
          <div className="storefront-location-actions">
            <button type="button" className="storefront-button storefront-location-action" onClick={useCurrentLocation} disabled={busy}>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-12a7 7 0 0 0-14 0c0 5.9 7 12 7 12Z" /><circle cx="12" cy="9" r="2.4" /></svg>
              <span>{busy ? t('Getting location…') : t('Use my current location')}</span>
            </button>
            <button type="button" className="storefront-button secondary storefront-location-action" onClick={() => { setShowMap(true); setError('') }} disabled={busy}>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z" /><path d="M9 3v15m6-12v15" /></svg>
              <span>{t('Search or pin a map location')}</span>
            </button>
          </div>
          {selectedMapAddress && <div className="storefront-selected-map-address">
            <button
              type="button"
              className="storefront-selected-map-address-trigger"
              aria-expanded={mapAddressDetailsOpen}
              onClick={() => setMapAddressDetailsOpen((open) => !open)}
            >
              <svg className="storefront-selected-map-address-pin" aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 5.2-8 11-8 11S4 15.2 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.6" /></svg>
              <span className="storefront-selected-map-address-copy">
                <span>{t('Search location')}</span>
                <strong>{selectedMapAddress.name}{selectedMapAddress.postalCode ? ` ${selectedMapAddress.postalCode}` : ''}</strong>
              </span>
              <svg className="storefront-selected-map-address-chevron" aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            {mapAddressDetailsOpen && <div className="storefront-selected-map-address-details" id="storefront-selected-map-address-details" role="region" aria-label={t('Selected search location')}>
              <p>{selectedMapAddress.label}</p>
              {!selectedMapAddress.postalCode && <small>{t('Pincode is not available for this map point.')}</small>}
              <button type="button" className="storefront-button secondary" onClick={changeLocation}>{t('Change location')}</button>
            </div>}
          </div>}
          <form className="storefront-area-search" onSubmit={chooseArea}>
            <label htmlFor="storefront-region">{t('Or enter a city or locality')}</label>
            <div className="storefront-area-search-fields">
              <div className="storefront-inline-voice-field"><input id="storefront-region" aria-label={t('City or locality')} value={region} onChange={(event) => setRegion(event.target.value)} placeholder={t('City, town, or locality')} minLength="2" maxLength="120" required /></div>
              <button className="storefront-button secondary storefront-area-submit" disabled={busy}><span>{t('Use this area')}</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></button>
            </div>
          </form>
          {showMap && <GoogleLocationPicker selectedLocation={nearbyMode ? nearbyLocation : null} stores={catalog} onLocationSelect={chooseMapLocation} />}
        </section>
        <div className="storefront-location-care-art" role="img" aria-label={t('Find a pharmacy near you.')}>
          <span>{t('Find a pharmacy near you.')}</span>
          <StorefrontLocationCareIllustration />
        </div>
      </div>
      <div className="storefront-location-benefits" aria-label={t('How the marketplace works')}>
        <article><span>01</span><div><h2>{t('Choose your area')}</h2><p>{t('Search a city or locality, use your current location, or pin a map area.')}</p></div></article>
        <article><span>02</span><div><h2>{t('Explore listed products')}</h2><p>{t('Listings, availability, and prices are supplied by participating pharmacies and can change.')}</p></div></article>
        <article><span>03</span><div><h2>{t('Contact the pharmacy')}</h2><p>{t('Ask the store to confirm details. This marketplace does not collect online payment.')}</p></div></article>
      </div>
      {error && <p className="storefront-alert error" role="alert">{error}</p>}
      {message && <p className="storefront-alert" role="status">{message}</p>}
    </section>
    {customerAccountPanel}
  </main>

  return <main className={`${storefrontClassName} storefront-customer-marketplace`}>
    <header className={`storefront-header ${!account && activeStorefrontPage === 'home' ? 'storefront-header-location-only' : ''}${activeStorefrontPage !== 'home' ? ' storefront-header-has-global-search' : ''}`}>
      {account && activeStorefrontPage === 'home'
        ? <a className="storefront-brand" href="/shop"><MedVBrand /></a>
        : account && <span className="storefront-brand" aria-label="MedVaidya"><MedVBrand /></span>}
      {activeStorefrontPage !== 'home' && <div className="storefront-header-location-wrap" ref={locationControlRef}>
        <button
          type="button"
          className={`storefront-header-location ${locationDetailsOpen ? 'is-open' : ''}`}
          onClick={() => setLocationDetailsOpen((open) => !open)}
          disabled={busy}
          aria-label={t('Change search location, currently {location}').replace('{location}', locationLabel)}
          aria-expanded={locationDetailsOpen}
          aria-controls="storefront-location-details"
          title={locationLabel}
        >
          <span className="storefront-header-location-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 10c0 5.2-8 11-8 11S4 15.2 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.6" /></svg></span>
          <span className="storefront-header-location-copy">
            <strong>{selectedMapAddress ? t('Search location') : locationName || locationLabel || t('Choose your search location')}</strong>
            <span>{selectedMapAddress
              ? `${selectedMapAddress.name}${selectedMapAddress.postalCode ? ` ${selectedMapAddress.postalCode}` : ''}`
              : locationName && locationName !== locationLabel ? locationLabel : nearbyMode ? t('Nearby pharmacy search') : t('Search area')}</span>
          </span>
          <svg className="storefront-header-location-chevron" aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {locationDetailsOpen && <div className="storefront-location-details" id="storefront-location-details" role="region" aria-label={t('Selected pharmacy search location')}>
          <strong>{selectedMapAddress ? t('Search location') : locationName || locationLabel || t('Choose your search location')}</strong>
          <p>{selectedMapAddress
            ? selectedMapAddress.label
            : locationName && locationName !== locationLabel ? locationLabel : nearbyMode ? t('Nearby pharmacy search') : t('Search area')}</p>
          {selectedMapAddress && !selectedMapAddress.postalCode && <p>{t('Pincode is not available for this map point.')}</p>}
          <button type="button" className="storefront-button secondary" onClick={changeLocation}>{t('Change location')}</button>
        </div>}
      </div>}
    {activeStorefrontPage !== 'home' && <form className="storefront-header-search-bar" role="search" onSubmit={search}>
      <div className="storefront-header-search-row">
        <div className="storefront-header-search-input-wrap">
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
          <input
            id="storefront-global-medicine-search"
            aria-label={t('Medicine name or strength')}
            aria-autocomplete="list"
            aria-controls="storefront-global-search-suggestions"
            aria-expanded={suggestionsOpen && activeSuggestions.length > 0}
            aria-activedescendant={activeSuggestionIndex >= 0 ? `storefront-global-medicine-suggestion-${activeSuggestionIndex}` : undefined}
            autoComplete="off"
            placeholder={t('Search medicines, brands, or categories')}
            value={query}
            disabled={busy}
            onFocus={() => setSuggestionsOpen(true)}
            onBlur={() => window.setTimeout(() => setSuggestionsOpen(false), 120)}
            onKeyDown={handleMedicineSearchKeyDown}
            onChange={(event) => updateMedicineQuery(event.target.value)}
            required
          />
          {suggestionsOpen && activeSuggestions.length > 0 && <div className="storefront-search-suggestions storefront-global-search-suggestions" id="storefront-global-search-suggestions" role="listbox" aria-label={t('Matching listed medicines')}>
            {activeSuggestions.map((name, index) => <button
              type="button"
              id={`storefront-global-medicine-suggestion-${index}`}
              role="option"
              aria-selected={activeSuggestionIndex === index}
              key={name}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectMedicineSuggestion(name)}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
              <span>{highlightMedicineSuggestion(name, query)}</span>
            </button>)}
          </div>}
        </div>
        <div className="storefront-header-search-actions">
          <button className="storefront-button storefront-header-search-submit" disabled={busy}>{busy ? t('Searching…') : t('Search')}</button>
          <div className="storefront-ai-search-consent">
            <div className="storefront-ai-search-actions">
              <button
                type="button"
                className="storefront-ai-search-toggle"
                aria-label={t(account ? 'AI-assisted catalog matches' : 'Sign in to use AI-assisted catalog matching')}
                aria-pressed={Boolean(account && catalogAiAssist)}
                aria-describedby="storefront-ai-search-help-copy"
                title={t(account ? 'AI-assisted catalog matches' : 'Sign in to use AI-assisted catalog matching')}
                disabled={busy}
                onClick={() => {
                  if (!account) {
                    openCustomerAccount()
                    return
                  }
                  setCatalogAiAssist((enabled) => !enabled)
                }}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 3 1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></svg>
                <span>AI</span>
                <span className="storefront-ai-search-toggle-track" aria-hidden="true"><span /></span>
              </button>
              <details className="storefront-ai-search-help" ref={catalogAiHelpRef}>
                <summary
                  aria-label={t('Opt-in AI-assisted catalog matching')}
                  aria-controls="storefront-ai-search-help-copy"
                  aria-describedby="storefront-ai-search-help-copy"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></svg>
                </summary>
                <div className="storefront-ai-search-help-popover" id="storefront-ai-search-help-copy" role="tooltip">
                  <strong>{t('Opt-in AI-assisted catalog matching')}</strong>
                  <span>{account
                    ? t('Enable this and search to find possible matches in public pharmacy listings. It does not recommend treatment or substitute medicines.')
                    : t('AI catalog matching requires a customer account. Search uses public pharmacy listings only; it is not medical advice.')}</span>
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>
    </form>}
      <div className={`storefront-header-actions ${account ? 'is-signed-in' : 'is-signed-out is-location-only'}`}>
        <div className="storefront-header-preferences">
          <CustomerThemeControls
            theme={theme}
            palette={palette}
            paletteOpen={paletteOpen}
            paletteRef={paletteRef}
            paletteMenuRef={paletteMenuRef}
            onToggleTheme={switchTheme}
            onTogglePalette={() => setPaletteOpen((open) => !open)}
            onChoosePalette={choosePalette}
            showTheme
          />
        </div>
        {account && <div className="storefront-header-customer-actions">
          <CustomerRequestCartButton
            count={Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)}
            onClick={openCustomerRequestCart}
          />
          <CustomerSessionActions customerName={customerName} onSignOut={customerSignOut} />
        </div>}
      </div>
    </header>
    {activeStorefrontPage !== 'home' && <div className="storefront-header-home-row">
      <button
        type="button"
        className="storefront-header-back"
        onClick={goBackFromCurrentPage}
        aria-label={pharmacyMedicineId
          ? t('Back to pharmacy details')
          : pharmacyDetailsId
            ? t('Back to pharmacy directory')
            : checkoutPreview || (activeStorefrontPage === 'requests' && Object.keys(cart).length && cartStore)
              ? t('Back to pharmacy details')
              : t('Back')}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6" /></svg>
        <span>{t('Back')}</span>
      </button>
    </div>}
    {activeStorefrontPage === 'diagnostic-category' && selectedDiagnosticCategory && <DiagnosticCategoryPage
      key={selectedDiagnosticCategory.id}
      category={selectedDiagnosticCategory}
      diagnosticSort={diagnosticSort}
      diagnosticDemoList={diagnosticDemoList}
      setDiagnosticSort={setDiagnosticSort}
      toggleDiagnosticDemoItem={toggleDiagnosticDemoItem}
      onBack={() => navigateStorefrontPage('care')}
      t={t}
    />}
    {activeStorefrontPage !== 'home' && activeStorefrontPage !== 'diagnostic-category' && !pharmacyDetailsId && <header className={`storefront-page-heading ${activeStorefrontPage === 'care' ? 'storefront-page-heading-care' : ''}`} aria-live="polite">
      <p className="storefront-eyebrow">{t(({ 'quick-order': 'QUICK ORDER PREVIEW', pharmacies: 'YOUR NEIGHBOURHOOD PHARMACY DIRECTORY', account: 'YOUR CUSTOMER ACCOUNT', requests: 'ORDERS, BILLS & PAYMENT STATUS', care: 'YOUR CUSTOMER ACCOUNT' })[activeStorefrontPage] || 'MEDVAIDYA CUSTOMER SERVICES')}</p>
      <h1>{activeStorefrontPage === 'pharmacies' && account ? `${t('Welcome back')}, ${customerName}.` : t(({ home: 'Your Medicine Finder', 'quick-order': 'Quick Order', pharmacies: 'Pharmacies in your area', cabinet: 'Your medicine cabinet & SOS card', requests: 'Orders, bills & payments', account: 'My MedVaidya', care: 'Care and health records' })[activeStorefrontPage])}</h1>
      {activeStorefrontPage !== 'pharmacies' && <p>{t(({ home: 'Find listed medicines and explore product categories from participating pharmacies.', 'quick-order': 'Choose a safe demo route to browse listings or contact a pharmacy. No order, upload, call, or payment is submitted here.', cabinet: 'Review your medicine schedule and emergency information. Follow timing instructions from your pharmacist or product label.', requests: 'Review request status, pharmacy bills, and payment instructions. Online payments and delivery are not connected.', account: 'Review your profile, bills, accessibility preferences, and privacy choices.', care: 'Review caregiver coordination, lab records, insurance pre-checks, and clinic tools.' })[activeStorefrontPage])}</p>}
      {activeStorefrontPage === 'care' && <div className="storefront-care-hero-actions">
        <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('pharmacies')}><StorefrontActionIcon name="pharmacy" />{t('Browse pharmacies')}</button>
        <a className="storefront-button secondary" href="/health-hub?view=dashboard">Open full Health Hub dashboard</a>
      </div>}
    </header>}
    {activeStorefrontPage === 'quick-order' && <section className="storefront-quick-order" aria-labelledby="storefront-quick-order-title">
      <div className="storefront-quick-order-layout">
        <aside className="storefront-quick-order-promo">
          <div className="storefront-quick-order-heading">
            <div>
              <p className="storefront-eyebrow">{t('DEMO ORDER OPTIONS')}</p>
              <h2 id="storefront-quick-order-title">{t('Your health, your way.')}</h2>
              <p>{t('Explore pharmacy listings with clear boundaries. Demo sample items are not orderable, and external contact paths are not configured.')}</p>
            </div>
            <span className="storefront-quick-order-badge">{t('Mock experience only')}</span>
          </div>
          <div className="storefront-quick-order-benefits">
            <div><StorefrontActionIcon name="pharmacy" /><span>{t('Participating pharmacy listings')}</span></div>
            <div><StorefrontActionIcon name="review" /><span>{t('Prescription requests need pharmacist review')}</span></div>
            <div><StorefrontActionIcon name="privacy" /><span>{t('Location is optional')}</span></div>
            <div><StorefrontActionIcon name="payments" /><span>{t('No online payment')}</span></div>
          </div>
        </aside>
        <div className="storefront-quick-order-grid items-stretch">
          <article className="storefront-quick-order-card">
            <QuickOrderVisual visualId="whatsapp" />
            <div><h3>{t('Message a pharmacy')}</h3><p>{t('Browse local listings, choose a pharmacy, and use the in-app chat to ask about availability.')}</p></div>
            <button type="button" className="storefront-button" onClick={() => navigateStorefrontPage('pharmacies')}>{t('Browse pharmacies')}</button>
            <small>{t('Use the WhatsApp support button to contact a selected pharmacy with a public phone number.')}</small>
          </article>
          <article className="storefront-quick-order-card">
            <QuickOrderVisual visualId="prescription" />
            <div><h3>{t('Prescription upload')}</h3><p>{t('Prescription ordering is not available in this demo. A pharmacist must review prescriptions before any request is confirmed.')}</p></div>
            <button type="button" className="storefront-button secondary" onClick={() => setQuickOrderStatus(t('Prescription upload is not available. No file was selected or sent.'))}>{t('Upload not available')}</button>
            <small>{t('Do not upload prescriptions to the demo preview.')}</small>
          </article>
          <article className="storefront-quick-order-card">
            <QuickOrderVisual visualId="call" />
            <div><h3>{t('Call a pharmacy')}</h3><p>{t('Contact details must be confirmed on the selected pharmacy listing; demo call links are not connected.')}</p></div>
            <button type="button" className="storefront-button secondary" onClick={() => setQuickOrderStatus(t('Phone ordering is not configured. No call was placed.'))}>{t('Call option unavailable')}</button>
            <small>{t('No phone call was placed.')}</small>
          </article>
          <article className="storefront-quick-order-card">
            <QuickOrderVisual visualId="search" />
            <div><h3>{t('Search & shop')}</h3><p>{t('Search synthetic demo listings or, when available, participating pharmacy listings in your area.')}</p></div>
            <button type="button" className="storefront-button" onClick={focusGlobalMedicineSearch}>{t('Search medicines')}</button>
            <small>{t('Confirm product, price, and availability with the pharmacy.')}</small>
          </article>
        </div>
      </div>
      {quickOrderStatus && <p className="storefront-quick-order-status" role="status">{quickOrderStatus}</p>}
      <p className="storefront-quick-order-disclaimer" role="note">{t('Demo only. External WhatsApp chat and notifications, prescription upload, phone ordering, checkout, and payment integrations are not connected in this demo.')}</p>
    </section>}
    {activeStorefrontPage === 'home' && <>
    <section className="storefront-hero storefront-home-hero" id="storefront-home">
      <div className="storefront-home-hero-content">
        <div className="storefront-home-hero-copy">
          <p className="storefront-eyebrow">{t('Find care nearby')}</p>
          <h1>{t('What do you need today?')}{account ? ` ${t('Welcome back')}, ${customerName}.` : ''}</h1>
          <p className="storefront-home-hero-description">{t('Search medicines, check nearby pharmacy listings, and confirm availability directly with the store.')}</p>
          <form className="storefront-search" onSubmit={search}>
            <div className="storefront-search-input-wrap">
              <input
                ref={searchInputRef}
                id="medicine-search-input"
                aria-label={t('Medicine name or strength')}
                aria-autocomplete="list"
                aria-controls="medicine-search-suggestions"
                aria-expanded={suggestionsOpen && activeSuggestions.length > 0}
                aria-activedescendant={activeSuggestionIndex >= 0 ? `medicine-suggestion-${activeSuggestionIndex}` : undefined}
                autoComplete="off"
                placeholder={t('Medicine name or strength')}
                value={query}
                disabled={busy}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => window.setTimeout(() => setSuggestionsOpen(false), 120)}
                onKeyDown={handleMedicineSearchKeyDown}
                onChange={(event) => updateMedicineQuery(event.target.value)}
                required
              />
              {suggestionsOpen && activeSuggestions.length > 0 && <div className="storefront-search-suggestions" id="medicine-search-suggestions" role="listbox" aria-label="Matching listed medicines">
                {activeSuggestions.map((name, index) => <button
                  type="button"
                  id={`medicine-suggestion-${index}`}
                  role="option"
                  aria-selected={activeSuggestionIndex === index}
                  key={name}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectMedicineSuggestion(name)}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
                  <span>{highlightMedicineSuggestion(name, query)}</span>
                </button>)}
              </div>}
            </div>
            <VoiceInputButton lang={appLanguage} purpose="medicine name" onTranscript={updateMedicineQuery} />
            <button type="button" className="storefront-search-scan-trigger" onClick={() => document.getElementById('storefront-pill-scanner')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
              <Camera size={18} aria-hidden="true" />
              <span>Scan label</span>
            </button>
            <button className="storefront-button storefront-search-submit" disabled={busy || !locationSelected}>{busy ? t('Searching…') : t('Search medicines')}</button>
          </form>
        </div>
        <StorefrontHeroIllustration />
      </div>
      {activeCorrection && activeCorrection.toLocaleLowerCase() !== query.trim().toLocaleLowerCase() && <p className="storefront-medicine-correction" role="status">{t('Possible spelling correction from local pharmacy listings:')} <button type="button" onClick={() => { setQuery(activeCorrection); setSuggestionFailure(null) }}>{t('Use “{suggestion}”').replace('{suggestion}', activeCorrection)}</button>. {t('Confirm the medicine and strength with the pharmacy.')}</p>}
      {activeSuggestionFailure && <p className="storefront-suggestion-error" role="status">{activeSuggestionFailure}</p>}
    </section>
    <section className="storefront-quick-actions" aria-labelledby="storefront-quick-actions-title">
      <div className="storefront-quick-actions-heading">
        <h2 id="storefront-quick-actions-title">How can we help today?</h2>
      </div>
      <div className="storefront-quick-actions-grid">
        <button type="button" className="storefront-quick-action storefront-quick-action-prescription" onClick={() => document.getElementById('storefront-pill-scanner')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
          <HealthcareIllustration kind="scanner" className="storefront-action-illustration" />
          <Camera size={20} aria-hidden="true" />
          <strong>Order via Prescription</strong>
          <span>Upload Rx photo → AI extracts medicines → Pharmacist verifies</span>
        </button>
        <button type="button" className="storefront-quick-action storefront-quick-action-salt" onClick={() => navigateStorefrontPage('care', { tab: 'generics' })}>
          <HealthcareIllustration kind="generics" className="storefront-action-illustration" />
          <BadgePercent size={20} aria-hidden="true" />
          <strong>Generic Salt Saver</strong>
          <span>Compare exact listed salts and savings where returned by participating pharmacies</span>
        </button>
        <button type="button" className="storefront-quick-action storefront-quick-action-nearby" onClick={() => navigateStorefrontPage('pharmacies')}>
          <HealthcareIllustration kind="pharmacy" className="storefront-action-illustration" />
          <MapPin size={20} aria-hidden="true" />
          <strong>Verified Pharmacies Near Me</strong>
          <span>15-Min pickup or 60-Min delivery request targets · pharmacy confirmation required</span>
        </button>
      </div>
    </section>
    <section className="storefront-condition-browser" aria-labelledby="storefront-condition-title">
      <div className="storefront-condition-heading">
        <p className="storefront-eyebrow">SHOP BY NEED</p>
        <h2 id="storefront-condition-title">Browse by Health Condition</h2>
      </div>
      <div className="storefront-condition-grid" role="list">
        {healthConditionTiles.map(({ label, category, Icon }) => (
          <button type="button" role="listitem" key={label} onClick={() => browseCategory(category)}>
            <span className="storefront-condition-icon"><Icon size={22} aria-hidden="true" /></span>
            <strong>{label}</strong>
          </button>
        ))}
      </div>
    </section>
    {catalog.length > 0 && <section className="storefront-nearby-pharmacies" aria-labelledby="storefront-nearby-pharmacies-title">
      <div className="storefront-nearby-pharmacies-heading">
        <div><p className="storefront-eyebrow">LOCAL PHARMACIES</p><h2 id="storefront-nearby-pharmacies-title">Nearby pharmacy listings</h2></div>
        <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('pharmacies')}>View all</button>
      </div>
      <div className="storefront-nearby-pharmacies-grid">
        {catalog.slice(0, 4).map((store) => {
          const directionsUrl = getDirectionsUrl(store)
          return <article className="storefront-nearby-pharmacy-card" key={store.id}>
            <HealthcareIllustration kind="pharmacy" className="storefront-pharmacy-illustration" />
            <span className="storefront-listing-badge"><MapPin size={16} aria-hidden="true" /> Participating pharmacy</span>
            <h3>{store.name}</h3>
            <p>{store.region || store.address || 'Location details not provided'}</p>
            <p className="storefront-nearby-pharmacy-note">Confirm current availability, licence details, and any prescription requirements with the pharmacy.</p>
            <div>
              <button type="button" className="storefront-button secondary" onClick={() => navigateToPharmacyDetails(store.id)}>View pharmacy</button>
              {directionsUrl && <a className="storefront-directions-link" href={directionsUrl} target="_blank" rel="noopener noreferrer">Directions <ArrowUpRight size={16} aria-hidden="true" /></a>}
            </div>
          </article>
        })}
      </div>
    </section>}
    {catalog.length > 0 && <section className="storefront-category-browser storefront-home-category-browser" aria-labelledby="storefront-category-title">
      <div className="storefront-category-heading">
        <div>
          <p className="storefront-eyebrow">{t('EXPLORE PHARMACY CATEGORIES')}</p>
          <h2 id="storefront-category-title">{t('Explore medicine categories')}</h2>
        </div>
        <p>{t('Find products by category from pharmacies in your selected area.')}</p>
      </div>
      <div className="storefront-category-grid items-stretch">
        {uniqueCatalogCategories.map((category) => <button type="button" key={getCategoryDisplayName(category)} onClick={() => browseCategory(category)}>
          <StorefrontCategoryIcon category={category} />
          <strong>{t(getCategoryDisplayName(category))}</strong>
          <small>{t('Explore products listed in this category')}</small>
        </button>)}
      </div>
    </section>}
    <VisionPillScanner id="storefront-pill-scanner" isAuthenticated={Boolean(account)} offline={offlineDemo} />
    <section className="storefront-home-help" aria-labelledby="storefront-home-help-title">
      <div className="storefront-home-help-copy">
        <p className="storefront-eyebrow">SUPPORT ASSISTANT</p>
        <h2 id="storefront-home-help-title">Get an answer or pharmacist handoff</h2>
        <p>Reviewed app guidance stays on this server. Health questions are not answered here; ask a pharmacy to connect you with a licensed pharmacist.</p>
      </div>
      {featureFlags?.rag_answers && account ? <form className="storefront-rag-help-form" onSubmit={askHelpWithSources}>
        <input aria-label="Ask a question about using the app" maxLength="500" value={helpQuery} onChange={(event) => setHelpQuery(event.target.value)} placeholder="Ask about search, a request, or your account" disabled={helpBusy} />
        <button className="storefront-button" disabled={!helpQuery.trim() || helpBusy}>{helpBusy ? 'Searching…' : 'Get help'}</button>
      </form> : <div className="storefront-home-help-actions">
        <span>{account ? 'For medicine questions, contact a licensed pharmacist.' : 'Sign in to search reviewed app-help answers.'}</span>
        {!account && <button type="button" className="storefront-button" onClick={openCustomerAccount}>Customer sign in</button>}
        <button type="button" className="storefront-button" onClick={() => { setChatStore(catalog[0]?.id || ''); setChatOpen(true) }} disabled={!catalog.length}>Message a pharmacy</button>
        {featureFlagsError && <small role="status">App-help search is unavailable right now. Pharmacy messaging remains available.</small>}
      </div>}
      {helpError && <p className="storefront-alert error" role="alert">{helpError}</p>}
      {helpAnswer && <article className={`storefront-rag-answer ${helpAnswer.handoff ? 'needs-handoff' : ''}`} aria-live="polite">
        <div className="storefront-rag-answer-copy"><strong>{helpAnswer.handoff ? 'Please contact a person' : 'Answer from reviewed help'}</strong><p>{helpAnswer.answer}</p></div>
        {helpAnswer.sources?.length > 0 && <div className="storefront-home-help-sources">{helpAnswer.sources.map((source) => <span key={`${source.source_id}-${source.section}`}>{source.section} · {source.source} v{source.version}</span>)}</div>}
        {helpAnswer.handoff && helpAnswer.handoff_reason !== 'emergency' && <>
          {helpAnswer.handoff_reason === 'clinical_question' && <p className="storefront-chat-widget-note">Ask the pharmacy to connect you with a licensed pharmacist. Response times vary; this chat is not an emergency service.</p>}
          <button type="button" className="storefront-button secondary" onClick={() => { setChatStore(catalog[0]?.id || ''); setChatOpen(true) }} disabled={!catalog.length}>{helpAnswer.handoff_reason === 'clinical_question' ? 'Ask for a pharmacist' : 'Contact a pharmacy'}</button>
        </>}
      </article>}
    </section>
    </>}
    {activeStorefrontPage === 'pharmacies' && <>
    {pharmacyDetailsId
      ? catalog.find((store) => store.id === pharmacyDetailsId)
        ? <PharmacyDetailsPage
          key={pharmacyDetailsId}
          store={catalog.find((store) => store.id === pharmacyDetailsId)}
          comparisonCatalog={catalog}
          checkoutOptions={checkoutOptions}
          account={account}
          cart={cart}
          cartStore={cartStore}
          busy={busy}
        catalogAiAssist={catalogAiAssist}
          syntheticTestMode={syntheticTestMode}
          catalogQuery={catalogQuery}
          error={error}
          webSearchUrl={webSearchUrl}
          onBack={returnToPharmacyDirectory}
          selectedMedicineId={pharmacyMedicineId}
          onSelectMedicine={navigateToMedicineDetails}
          onBackToStore={returnToPharmacyDetails}
          onChooseStore={chooseStore}
          onOpenChat={(storeId) => { setChatStore(storeId); setChatOpen(true) }}
          onSignIn={openCustomerAccount}
          onAddToCart={addToCart}
          onOpenSourcingRequest={openSourcingRequest}
          onOpenStockRadar={setStockRadarMedicine}
          localMockOrderMode={offlineDemo && account?.devRole === 'customer' && catalog.find((store) => store.id === pharmacyDetailsId)?.id === 'demo-pharmacy-1'}
        />
        : <section className="storefront-pharmacy-detail-missing" aria-live="polite">
          <p className="storefront-eyebrow">{t('PHARMACY DIRECTORY')}</p>
          <h1>{busy ? t('Loading pharmacy details') : t('Pharmacy details are unavailable')}</h1>
          <p>{busy ? t('Please wait while this pharmacy loads.') : t('This pharmacy is not available in the selected area. Browse the directory to choose another pharmacy.')}</p>
          {!busy && <button type="button" className="storefront-button secondary" onClick={returnToPharmacyDirectory}>{t('Back to pharmacy directory')}</button>}
        </section>
      : <section className="storefront-catalog" id="store-results">
      {!catalog.length && !catalogQuery && !catalogCategory && !busy && !error && <div className="storefront-empty storefront-search-empty storefront-directory-empty" role="status">
        <p className="storefront-eyebrow">{t('PHARMACY DIRECTORY')}</p>
        <h2>{t('No pharmacies found in {location}.').replace('{location}', catalogNearby ? locationName || locationLabel : catalogRegion || locationLabel)}</h2>
        <button type="button" className="storefront-button secondary" onClick={changeLocation}>{t('Search another location')}</button>
      </div>}
      <CatalogAiRecommendations
        matches={aiCatalogMatches}
        query={catalogQuery}
        enabled={Boolean(account && catalogAiAssist)}
        loading={busy}
        error={error}
        localDemo={isLocalDemoBuild()}
        onViewStore={navigateToPharmacyDetails}
      />
      {catalogQuery && !hasAvailableMatches && <div className="storefront-empty storefront-search-empty">
        <p className="storefront-eyebrow">{t(error ? 'LOCAL SEARCH UNAVAILABLE' : 'NO LOCAL STOCK REPORTED')}</p>
        <h2>{error ? t('We could not check pharmacy listings') : catalog.length ? t('“{medicine}” is not reported available {area}').replace('{medicine}', catalogQuery).replace('{area}', catalogNearby ? t('within 25 km of your location') : t('in {region}').replace('{region}', catalogRegion)) : catalogNearby ? t('No pharmacy with registered coordinates was found within 25 km') : t('No participating pharmacy is registered in {region}').replace('{region}', catalogRegion)}</h2>
        <p>{error ? t('Search the wider web for now. Store messaging will be available again when local pharmacy search is working.') : catalog.length ? t('No pharmacy in this list reports the medicine as available. Would you like to ask one of these pharmacies to source it? The store must confirm availability, price, prescription review, and delivery.') : t('Try a different location to find participating pharmacies.')}</p>
        <div className="storefront-search-empty-actions">
          {!error && catalog.length > 0 && <a className="storefront-button secondary" href={webSearchUrl} target="_blank" rel="noopener noreferrer">{t('Search the web')}</a>}
          {!error && catalog.length > 0 && (account
            ? <button type="button" className="storefront-button" onClick={() => openSourcingRequest(catalog[0].id, query.trim())}>{t('Request from a listed pharmacy')}</button>
            : <button type="button" className="storefront-button" onClick={openCustomerAccount}>{t('Sign in to request from a listed pharmacy')}</button>)}
        </div>
      </div>}
      {!catalogQuery && !catalogCategory && catalog.length > 0 && <div className="storefront-empty storefront-search-empty storefront-directory-summary">
        <p className="storefront-eyebrow">{t('PARTICIPATING PHARMACIES')}</p>
        <h2>{t('{count} {pharmacyWord} {area}').replace('{count}', catalog.length).replace('{pharmacyWord}', t(catalog.length === 1 ? 'pharmacy' : 'pharmacies')).replace('{area}', catalogNearby ? t('within 25 km') : t('in {region}').replace('{region}', catalogRegion))}</h2>
        <p>{t('Search for a medicine above to check reported availability at each pharmacy. Confirm stock and price directly with the pharmacy.')}</p>
      </div>}
      {catalogCategory && catalog.length > 0 && <div className="storefront-empty storefront-search-empty storefront-directory-summary">
        <p className="storefront-eyebrow">{t('LISTED CATEGORY')}</p>
        <h2>{t('{category} listings at {count} {pharmacyWord}').replace('{category}', getCategoryDisplayName(catalogCategory)).replace('{count}', catalog.length).replace('{pharmacyWord}', t(catalog.length === 1 ? 'pharmacy' : 'pharmacies'))}</h2>
        <p>{t('These are public listings from pharmacies in {area}. Confirm the exact product, availability, and price with the pharmacy.').replace('{area}', locationLabel)}</p>
      </div>}
      {catalogCategory && categoryProducts.length > 0 && <section className="storefront-category-products" aria-labelledby="storefront-category-products-title">
        <div className="storefront-category-products-heading">
          <div>
            <p className="storefront-eyebrow">{t('LISTED CATEGORY')}</p>
            <h2 id="storefront-category-products-title">{t(getCategoryDisplayName(catalogCategory))}</h2>
          </div>
          <p>{t('Related listed products from participating pharmacies. Confirm the exact product and current availability with the store.')}</p>
        </div>
        {catalog.some((store) => store.id === 'demo-category-samples') && <p className="storefront-category-products-notice" role="note">{t('DEMO ONLY. Sample names, prices, availability, and packaging illustrations are synthetic, not for sale, and not for medical use.')}</p>}
        <div className="storefront-category-product-grid">
          {categoryProducts.map(({ store, medicine }) => {
            const price = Number(medicine.price)
            const mrp = getStorefrontMedicineMrp(medicine)
            const pack = getStorefrontMedicinePack(medicine)
            const dosageForm = getStorefrontMedicineDosageForm(medicine)
            const packQuantity = Number((pack || '').match(/\d+/)?.[0])
            const perUnit = Number.isFinite(price) && packQuantity > 0 ? price / packQuantity : null
            const discount = mrp && price < mrp ? Math.round((1 - price / mrp) * 100) : null
            const matchingLocalPrices = categoryProducts
              .filter(({ medicine: candidate }) => String(candidate.name).toLocaleLowerCase() === String(medicine.name).toLocaleLowerCase())
              .map(({ medicine: candidate }) => Number(candidate.price))
              .filter((candidatePrice) => Number.isFinite(candidatePrice))
            const isBestLocalPrice = Number.isFinite(price)
              && matchingLocalPrices.length > 0
              && price === Math.min(...matchingLocalPrices)
              && !isDemoStore(store)
            return <article className="storefront-category-product" key={`${store.id}-${medicine.id}`}>
              <div className="storefront-category-product-image">
                <MedicineProductImage
                  medicineId={medicine.id}
                  name={medicine.name}
                  imageUrl={medicine.image_url}
                  imageAvailable={medicine.image_available}
                  category={medicine.category}
                  demoIllustration={isDemoStore(store)}
                  variant="category"
                />
                {discount && <span className="storefront-category-product-off">{discount}% OFF</span>}
                {isBestLocalPrice && <span className="storefront-category-product-best">🏆 Lowest returned local price</span>}
              </div>
              <div className="storefront-category-product-copy">
                <p className="storefront-category-product-store">{store.name} · {store.region}</p>
                <h3>{medicine.name}</h3>
                {medicine.generic && <p className="storefront-category-product-salt">{medicine.generic}</p>}
                <p className="storefront-category-product-pack">{pack || (dosageForm ? `${dosageForm} · Pack details not provided` : 'Pack details not provided')}</p>
                <div className="storefront-category-product-pricing">
                  {mrp ? <del>₹{mrp.toFixed(2)}</del> : <span>MRP not provided</span>}
                  <strong>₹{Number.isFinite(price) ? price.toFixed(2) : '—'}</strong>
                  {perUnit ? <small>₹{perUnit.toFixed(2)} / unit</small> : dosageForm ? <small>{dosageForm}</small> : null}
                </div>
                <span className="storefront-category-product-stock">{isDemoStore(store) ? t('Simulated availability') : t(medicine.available ? 'Availability reported' : 'Currently out of stock')}</span>
                <button
                  type="button"
                  className="storefront-button storefront-category-product-add"
                  disabled={!medicine.available || isDemoStore(store)}
                  onClick={() => account ? addToCart(store.id, medicine.id) : openCustomerAccount()}
                >
                  {t('Add to Cart')}
                </button>
                <button
                  type="button"
                  className="storefront-button secondary storefront-category-product-stock-check"
                  onClick={() => setStockRadarMedicine(medicine)}
                >
                  Check Nearby Store Stock
                </button>
              </div>
            </article>
          })}
        </div>
      </section>}
      {catalogCategory && !catalog.length && !busy && !error && <div className="storefront-empty storefront-search-empty">
        <p className="storefront-eyebrow">{t('NO LISTED PRODUCTS')}</p>
        <h2>{t('No listed {category} products found in {area}').replace('{category}', catalogCategory.toLocaleLowerCase()).replace('{area}', locationLabel)}</h2>
        <p>{t('Try another product category or contact a participating pharmacy to confirm its catalog.')}</p>
      </div>}
      {catalog.length > 0 && <div className="storefront-directory-tools" aria-label={t('Pharmacy results controls')}>
        <label className="storefront-directory-search">
          <span>{t('Find a pharmacy or medicine')}</span>
          <div className="storefront-inline-voice-field">
            <input
              type="search"
              list="pharmacy-filter-suggestions"
              value={pharmacyFilter}
              maxLength={100}
              placeholder={t('Search store, area, or medicine name')}
              onChange={(event) => {
                setPharmacyFilter(event.target.value)
                setVisiblePharmacyCount(6)
              }}
            />
            <datalist id="pharmacy-filter-suggestions">{[...new Set(catalog.flatMap((store) => [store.name, store.region].filter(Boolean)))].map((suggestion) => <option value={suggestion} key={suggestion} />)}</datalist>
          </div>
        </label>
        <label className="storefront-directory-sort">
          <span>{t('Sort by')}</span>
          <select
            value={catalogSort}
            onChange={(event) => {
              setCatalogSort(event.target.value)
              setVisiblePharmacyCount(6)
            }}
          >
            <option value="default">{t('Default order')}</option>
            <option value="nearest">{t('Nearest first')}</option>
            <option value="farthest">{t('Farthest first')}</option>
            <option value="availability">{t('Reported availability')}</option>
            {catalogQuery && <option value="price">{t('Lowest listed price')}</option>}
            <option value="name">{t('Name A–Z')}</option>
            <option value="name-descending">{t('Name Z–A')}</option>
          </select>
        </label>
        <p className="storefront-directory-count" aria-live="polite">
          {t('Showing {shown} of {total} {pharmacyWord}').replace('{shown}', Math.min(visiblePharmacyCount, sortedCatalog.length)).replace('{total}', sortedCatalog.length).replace('{pharmacyWord}', t(sortedCatalog.length === 1 ? 'pharmacy' : 'pharmacies'))}
          {filteredCatalog.length !== catalog.length && ` · ${catalog.length} total`}
        </p>
      </div>}
      {catalog.length > 0 && filteredCatalog.length === 0 && <div className="storefront-empty storefront-search-empty storefront-directory-no-results">
        <h2>{t('No pharmacies match these filters')}</h2>
        <p>{t('Try another store, location, or medicine name.')}</p>
      </div>}
      {catalogQuery && !catalogCategory && catalog.length > 0 && <div className="storefront-catalog-view-switch" role="group" aria-label={t('Medicine results view')}>
        <button
          type="button"
          className={catalogView === 'pharmacies' ? 'is-selected' : ''}
          aria-pressed={catalogView === 'pharmacies'}
          onClick={() => setCatalogView('pharmacies')}
        >{t('Pharmacy results')}</button>
        <button
          type="button"
          className={catalogView === 'comparison' ? 'is-selected' : ''}
          aria-pressed={catalogView === 'comparison'}
          onClick={() => setCatalogView('comparison')}
        >{t('Compare exact listings')} <span>{exactCatalogComparisons.length}</span></button>
      </div>}
      {catalogQuery && !catalogCategory && catalogView === 'comparison' && <section className="storefront-price-comparison" aria-labelledby="storefront-price-comparison-title">
        <div className="storefront-price-comparison-heading">
          <div>
            <p className="storefront-eyebrow">{t('LOCAL PHARMACY COMPARISON')}</p>
            <h2 id="storefront-price-comparison-title">{t('Compare listed prices in {location}').replace('{location}', locationLabel)}</h2>
            <p>{t('Only participating pharmacies in your selected area are included. External pharmacy apps and stores are not connected.')}</p>
          </div>
        </div>
        {exactCatalogComparisons.length ? exactCatalogComparisons.map((comparison, index) => <article className="storefront-price-comparison-card" key={comparison.key} aria-labelledby={`storefront-price-comparison-item-${index}`}>
          <div className="storefront-price-comparison-product">
            <div>
              <span className="storefront-price-comparison-match">{t('Exact listing details match')}</span>
              <h3 id={`storefront-price-comparison-item-${index}`}>{comparison.name}</h3>
              <p>{comparison.strength} · {comparison.dosageForm}</p>
            </div>
            <span>{t('{count} pharmacies').replace('{count}', comparison.listings.length)}</span>
          </div>
          <div className="storefront-price-comparison-table-wrap">
            <table>
              <thead><tr>
                <th scope="col">{t('Pharmacy')}</th>
                <th scope="col">{t('Listed price')}</th>
                <th scope="col">{t('Reported availability')}</th>
                <th scope="col">{t('Distance')}</th>
                <th scope="col"><span className="storefront-visually-hidden">{t('Pharmacy details')}</span></th>
              </tr></thead>
              <tbody>{comparison.listings.map((listing) => <tr key={`${listing.storeId}-${listing.medicineId}`}>
                <td>
                  <strong>{listing.storeName}</strong>
                  {listing.region && <span>{listing.region}</span>}
                  {listing.demoOnly && <small className="storefront-price-comparison-demo">{t('SYNTHETIC DEMO')}</small>}
                </td>
                <td>{listing.price === null ? t('Price not listed') : `₹${listing.price.toFixed(2)}`}</td>
                <td><span className={`storefront-price-comparison-availability ${listing.available ? 'is-available' : ''}`}>{listing.available ? t('Reported available') : t('Not reported available')}</span></td>
                <td>{listing.distanceKm === null ? t('Not provided') : `${listing.distanceKm} ${t('km away')}`}</td>
                <td><button type="button" className="storefront-button secondary" onClick={() => navigateToPharmacyDetails(listing.storeId)}>{t('View pharmacy')}</button></td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="storefront-price-comparison-mobile-list">
            {comparison.listings.map((listing) => <article className="storefront-price-comparison-mobile-card" key={`${listing.storeId}-${listing.medicineId}`}>
              <div className="storefront-price-comparison-mobile-store">
                <h4>{listing.storeName}</h4>
                {listing.region && <span>{listing.region}</span>}
                {listing.demoOnly && <small className="storefront-price-comparison-demo">{t('SYNTHETIC DEMO')}</small>}
              </div>
              <div className="storefront-price-comparison-mobile-facts">
                <div><span>{t('Listed price')}</span><strong>{listing.price === null ? t('Price not listed') : `₹${listing.price.toFixed(2)}`}</strong></div>
                <div><span>{t('Reported availability')}</span><strong className={listing.available ? 'is-available' : ''}>{listing.available ? t('Reported available') : t('Not reported available')}</strong></div>
                <div><span>{t('Distance')}</span><strong>{listing.distanceKm === null ? t('Not provided') : `${listing.distanceKm} ${t('km away')}`}</strong></div>
              </div>
              <button type="button" className="storefront-button secondary" onClick={() => navigateToPharmacyDetails(listing.storeId)}>{t('View pharmacy')}</button>
            </article>)}
          </div>
          <p className="storefront-price-comparison-note">{t('Prices and availability come from each pharmacy listing and may change. Package size may differ. Confirm the exact item, package, stock, and final price with the pharmacy. This is not a medicine substitute recommendation.')}</p>
        </article>) : <div className="storefront-price-comparison-empty" role="status">
          <h3>{t('No exact multi-pharmacy matches found')}</h3>
          <p>{t('This view only groups listings with matching product names, strength, dosage form, and catalog details. Similar names and alternatives are not compared. Review pharmacy results individually and confirm details with the store.')}</p>
        </div>}
      </section>}
      {!catalogCategory && (!catalogQuery || catalogView === 'pharmacies') && visibleCatalog.map((store) => {
        const availableCount = store.medicines.filter((medicine) => medicine.available).length
        const listedPrices = store.medicines.map((medicine) => Number(medicine.price)).filter((price) => Number.isFinite(price) && price >= 0)
        const lowestPrice = listedPrices.length ? Math.min(...listedPrices) : null
        const directionsUrl = getDirectionsUrl(store)
        const fullAddress = [store.address, store.region, store.postal_code].filter(Boolean).join(', ')
        return <article className="storefront-store storefront-store-compact" key={store.id}>
          <div className="storefront-store-card-layout">
            <div className="storefront-store-card-visual">
              <HealthcareIllustration kind="pharmacy" />
              <span>{t('Participating pharmacy')}</span>
            </div>
            <div className="storefront-store-card-copy">
              <p className="storefront-eyebrow">{t('PHARMACY')} · {store.region}{store.distance_km != null && <> · {store.distance_km} {t('km away')}</>}</p>
              <h2>{store.name}</h2>
              <p className="storefront-store-summary">{store.medicines.length} {t(store.medicines.length === 1 ? 'medicine' : 'medicines')} · {availableCount} {t('available')}{lowestPrice !== null && ` · From ₹${lowestPrice.toFixed(2)}`}</p>
              <p className="storefront-store-address"><MapPin size={16} aria-hidden="true" />{fullAddress || t('Full address not provided by pharmacy.')}</p>
              <div className="storefront-store-card-meta">
                <span>{store.distance_km != null ? `${store.distance_km} ${t('km away')}` : t('Location details available')}</span>
                <span>{availableCount} {t('available')}</span>
                <span>{store.medicines.length} {t('listed products')}</span>
              </div>
              <div className="storefront-store-card-links">
                <a href={getPharmacyMapUrl(store)} target="_blank" rel="noopener noreferrer">{t('Open in map')}</a>
                {directionsUrl && <a href={directionsUrl} target="_blank" rel="noopener noreferrer">{t('Directions')} <ArrowUpRight size={14} aria-hidden="true" /></a>}
              </div>
            </div>
            <div className="storefront-store-actions">
              <button type="button" className="storefront-button secondary" onClick={() => navigateToPharmacyDetails(store.id)}>{t('View details')}</button>
              {account && availableCount > 0 && <button type="button" className={`storefront-button ${cartStore === store.id ? '' : 'secondary'}`} onClick={() => chooseStore(store.id)}>{cartStore === store.id ? t('Selected pharmacy') : t('Choose this pharmacy')}</button>}
            </div>
          </div>
        </article>
      })}
      {(!catalogQuery || catalogView === 'pharmacies') && visibleCatalog.length < sortedCatalog.length && <div className="storefront-directory-more">
        <button type="button" className="storefront-button secondary" onClick={() => setVisiblePharmacyCount((count) => count + 6)}>
          Show {Math.min(6, sortedCatalog.length - visibleCatalog.length)} more pharmacies
        </button>
      </div>}
      {catalog.length > 0 && <section className="storefront-category-browser storefront-directory-category-browser" aria-labelledby="storefront-directory-category-title">
        <div className="storefront-category-heading">
          <div>
            <p className="storefront-eyebrow">{t('BROWSE PHARMACY LISTINGS')}</p>
            <h2 id="storefront-directory-category-title">{t('Shop by category')}</h2>
          </div>
          {catalogCategory && <button type="button" className="storefront-button secondary" onClick={browseAllPharmacies}>{t('View all pharmacies')}</button>}
        </div>
        <div className="storefront-category-grid items-stretch">
          {uniqueCatalogCategories.map((category) => <button
            type="button"
            className={`storefront-category-tile ${catalogCategory === category ? 'is-selected' : ''}`}
            aria-pressed={catalogCategory === category}
            key={category}
            onClick={() => void browseCategory(category)}
          >
            <StorefrontCategoryIcon category={category} />
            <strong>{getCategoryDisplayName(category)}</strong>
            <small>{t('View listed items')}</small>
          </button>)}
        </div>
        <p className="storefront-category-note">{t('Listings and availability are provided by participating pharmacies. Confirm the exact item and current details with the store.')}</p>
      </section>}
    </section>}
    </>}
    {activeStorefrontPage === 'cabinet' && <>
      <section className="storefront-cabinet-intro">
        <HealthcareIllustration kind="dose" className="storefront-cabinet-illustration" />
        <p className="storefront-eyebrow">MEDICINE CABINET</p>
        <h2>Medicines and emergency information</h2>
        <p>Keep medicine details and timing instructions from your pharmacist together. This page does not create or change a prescription.</p>
      </section>
      <CaregiverAndSosPanel
        demoMode={healthDemoMode}
        activeProfile={activeCareProfile}
        isAuthenticated={Boolean(account)}
        userId={account?.uid}
        showCareManagement={false}
        showScanner={false}
        showClinicQr={false}
        showPushNotifications={false}
      />
      {account && featureFlags?.medicine_cabinet
        ? <MedicineCabinet />
        : !account && !healthDemoMode
          ? <section className="storefront-account-hub storefront-account-hub-signed-out"><h2>Sign in to view your medicine cabinet</h2><p>Your private cabinet is available after you sign in.</p><button type="button" className="storefront-button" onClick={openCustomerAccount}>Customer sign in</button></section>
          : <p className="storefront-chat-widget-note">Medicine cabinet storage is not enabled for this account.</p>}
      {(account || healthDemoMode) && <DoseTimelineCard
        key={account?.uid ? `dose-${account.uid}` : 'dose-synthetic-demo'}
        isAuthenticated={Boolean(account)}
        demoMode={healthDemoMode}
      />}
    </>}
    {activeStorefrontPage === 'care' && <>
      {caregiverNotice && <p className="storefront-alert" role="status">{caregiverNotice}</p>}
      {(account || healthDemoMode) ? <div className="storefront-care-drawers">
        <CareHubTabNavigation
          tabs={careHubTabs}
          activeTab={activeCareHubTab}
          onSelect={selectCareHubTab}
        />
        <section className="storefront-care-tab-panel" id="care-panel-cabinet" role="tabpanel" aria-labelledby="care-tab-cabinet" hidden={activeCareHubTab !== 'cabinet'}>
          <div className="storefront-care-panel-hero">
            <HealthcareIllustration kind="caregiver" />
            <p>Coordinate family support and pharmacy follow-up. Information here does not replace professional care.</p>
          </div>
          <details className="storefront-care-drawer" open>
            <summary>Caregiver co-management</summary>
            <CaregiverAndSosPanel
              demoMode={healthDemoMode}
              activeProfile={activeCareProfile}
              isAuthenticated={Boolean(account)}
              userId={account?.uid}
              familyProfiles={healthDemoMode ? [
                { id: 'demo-family-1', name: 'Synthetic family member', adherencePct: 82, city: 'Demo location', daysOfStockLeft: 4, nextRefillTotal: '₹0 demo' },
              ] : []}
              onTriggerRefill={prepareCaregiverRefill}
              showSosCard={false}
              showScanner={false}
              showClinicQr={false}
              showPushNotifications={false}
            />
          </details>
        </section>
        <section className="storefront-care-tab-panel" id="care-panel-labs" role="tabpanel" aria-labelledby="care-tab-labs" hidden={activeCareHubTab !== 'labs'}>
          <div className="storefront-care-panel-hero">
            <HealthcareIllustration kind="biomarker" />
            <p>Review recorded lab results and biomarker trends. Values are transcribed, not clinically interpreted.</p>
          </div>
          <details className="storefront-care-drawer" open>
            <summary>Diagnostic labs &amp; biomarker history</summary>
            <LongitudinalHealthCard
              key={account?.uid ? `longitudinal-${account.uid}` : 'longitudinal-synthetic-demo'}
              isAuthenticated={Boolean(account)}
              demoMode={healthDemoMode}
            />
            <HomeVitalsCard
              key={account?.uid ? `vitals-${account.uid}` : 'vitals-synthetic-demo'}
              isAuthenticated={Boolean(account)}
              demoMode={healthDemoMode}
            />
            <CustomerFeatureWorkbench
              isAuthenticated={Boolean(account)}
              demoMode={healthDemoMode}
              tabGroup="labs"
              stores={catalog}
              medicines={catalog.flatMap((store) => store.medicines.map((medicine) => ({
                ...medicine,
                store_name: store.name,
              })))}
            />
          </details>
        </section>
        <section className="storefront-care-tab-panel" id="care-panel-caregiver" role="tabpanel" aria-labelledby="care-tab-caregiver" hidden={activeCareHubTab !== 'caregiver'}>
          <div className="storefront-care-panel-hero">
            <HealthcareIllustration kind="labs" />
            <p>Manage consented health-vault connections and clinic QR workflows. Provider availability may vary.</p>
          </div>
          <details className="storefront-care-drawer" open>
            <summary>ABDM consent and clinic QR</summary>
            <CaregiverAndSosPanel
              demoMode={healthDemoMode}
              activeProfile={null}
              isAuthenticated={Boolean(account)}
              showSosCard={false}
              showCareManagement={false}
              showScanner={false}
              showPushNotifications={false}
            />
            <CustomerFeatureWorkbench
              isAuthenticated={Boolean(account)}
              demoMode={healthDemoMode}
              tabGroup="abdm"
              stores={catalog}
            />
          </details>
        </section>
        <section className="storefront-care-tab-panel" id="care-panel-ai-insurance" role="tabpanel" aria-labelledby="care-tab-ai" hidden={activeCareHubTab !== 'ai'}>
          <div className="storefront-care-panel-hero">
            <HealthcareIllustration kind="generics" />
            <p>Check available claim and consultation workflows; estimates are not approvals or medical advice.</p>
          </div>
          <details className="storefront-care-drawer" open>
            <summary>Insurance claim pre-check</summary>
            <InsurancePrecheckCard isAuthenticated={Boolean(account)} demoMode={healthDemoMode} />
          </details>
          <details className="storefront-care-drawer" open>
            <summary>Teleconsultation &amp; e-prescription status</summary>
            <CustomerFeatureWorkbench
              isAuthenticated={Boolean(account)}
              demoMode={healthDemoMode}
              tabGroup="insurance"
              stores={catalog}
            />
          </details>
        </section>
        <section className="storefront-care-tab-panel" id="care-panel-ai" role="tabpanel" aria-labelledby="care-tab-ai" hidden={activeCareHubTab !== 'ai'}>
          <div className="storefront-care-panel-hero">
            <HealthcareIllustration kind="scanner" />
            <p>Optional tools remain consent-gated and do not diagnose, prescribe, or approve substitutions.</p>
          </div>
          <details className="storefront-care-drawer" open>
            <summary>Medicine scanning and safety tools</summary>
            <VisionPillScanner isAuthenticated={Boolean(account)} offline={!navigator.onLine} />
            <ClinicalCareCards
              key={account?.uid ? `clinical-care-${account.uid}` : 'clinical-care-synthetic-demo'}
              isAuthenticated={Boolean(account)}
              demoMode={healthDemoMode}
            />
            <VoiceAssistantPanel isAuthenticated={Boolean(account)} demoMode={healthDemoMode} />
            <AntiCounterfeitCard isAuthenticated={Boolean(account)} demoMode={healthDemoMode} />
          </details>
          <details className="storefront-care-drawer" open>
            <summary>AI care copilot &amp; connected clinic tools</summary>
            <CustomerFeatureWorkbench
              isAuthenticated={Boolean(account)}
              demoMode={healthDemoMode}
              tabGroup="ai"
              stores={catalog}
              medicines={catalog.flatMap((store) => store.medicines.map((medicine) => ({
                ...medicine,
                store_name: store.name,
              })))}
            />
          </details>
        </section>
      </div> : <section className="storefront-account-hub storefront-account-hub-signed-out">
        <h2>Sign in to access Care &amp; Records</h2>
        <p>Caregiver, lab, insurance, and clinic tools require a signed-in customer account.</p>
        <button type="button" className="storefront-button" onClick={openCustomerAccount}>Customer sign in</button>
      </section>}
    {account && <details className="storefront-care-drawer" hidden={activeCareHubTab !== 'labs'}>
      <summary>Recent orders and health records</summary>
      <section className="storefront-health-timeline" aria-labelledby="storefront-health-timeline-title">
      <div className="storefront-health-timeline-heading">
        <div>
          <p className="storefront-eyebrow">YOUR RECENT ACTIVITY</p>
          <h2 id="storefront-health-timeline-title">Pharmacy requests and saved records</h2>
        </div>
        <div className="storefront-health-timeline-actions">
          <div className="storefront-record-filters" aria-label="Filter recent activity">
            {[['all', 'All'], ['reports', 'Reports'], ['requests', 'Requests']].map(([value, label]) =>
              <button type="button" key={value} className={recordFilter === value ? 'active' : ''} aria-pressed={recordFilter === value} onClick={() => setRecordFilter(value)}>{label}</button>
            )}
          </div>
          <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('requests')}>View all requests</button>
        </div>
      </div>
      {healthTimeline.length > 0 ? <ol className="storefront-health-timeline-list">
        {healthTimeline.slice(0, 5).map((record) => <li key={record.id}>
          <span className={`storefront-timeline-mark mark-${record.category}`} aria-hidden="true" />
          <article>
            <div>
              <strong>{record.title}</strong>
              <span>{record.category === 'reports' ? 'Saved report' : 'Pharmacy request'}</span>
            </div>
            <p>{record.detail}</p>
            <div className="storefront-timeline-meta">
              <time>{record.date ? new Date(record.date).toLocaleString('en-IN') : 'Date not provided'}</time>
              <span className="storefront-feature-status status-in-range">{record.status.replaceAll('_', ' ')}</span>
            </div>
          </article>
        </li>)}
      </ol> : <div className="storefront-health-empty">
        <span className="storefront-health-empty-icon" aria-hidden="true"><StorefrontActionIcon name={recordFilter === 'reports' ? 'review' : 'requests'} /></span>
        <div><strong>{recordFilter === 'reports' ? 'No saved reports yet' : 'No pharmacy activity yet'}</strong>
        <p>Your requests and saved records will appear here when available.</p></div>
        <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('pharmacies')}>Browse pharmacies</button>
      </div>}
      <p className="storefront-health-timeline-note">A pharmacy request is not a confirmed order. Saved records are shown for organization only and are not medical advice.</p>
      </section>
    </details>}
    <details className="storefront-care-drawer" hidden={activeCareHubTab !== 'cabinet'}>
      <summary>Quick care actions</summary>
      <section className="storefront-health-actions" aria-labelledby="storefront-health-actions-title">
      <div className="storefront-health-actions-heading">
        <p className="storefront-eyebrow">QUICK ACTIONS</p>
        <h2 id="storefront-health-actions-title">What would you like to do?</h2>
        <p>Clear next steps for finding a pharmacy, following a request, or getting support.</p>
      </div>
      <div className="storefront-health-actions-grid">
        <article className="storefront-health-action-card">
          <span className="storefront-health-action-icon" aria-hidden="true"><StorefrontActionIcon name="requests" /></span>
          <div><h3>My pharmacy requests</h3><p>Check replies and the latest status from pharmacies.</p></div>
          <button type="button" className="storefront-button" onClick={() => account ? navigateStorefrontPage('requests') : openCustomerAccount()}>{account ? 'View requests' : 'Sign in to view requests'}</button>
        </article>
        <article className="storefront-health-action-card">
          <span className="storefront-health-action-icon" aria-hidden="true"><StorefrontActionIcon name="pharmacy" /></span>
          <div><h3>Find a pharmacy</h3><p>Browse nearby stores and confirm listed availability directly.</p></div>
          <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('pharmacies')}>Browse pharmacies</button>
        </article>
        <article className="storefront-health-action-card">
          <span className="storefront-health-action-icon" aria-hidden="true"><StorefrontActionIcon name="chat" /></span>
          <div><h3>Message a pharmacy</h3><p>Ask about stock or request a pharmacist follow-up. This is not a consultation.</p></div>
          <button type="button" className="storefront-button secondary" onClick={() => {
            if (!catalog.length) {
              navigateStorefrontPage('pharmacies')
              return
            }
            setChatStore(catalog[0].id)
            setChatOpen(true)
          }}>{catalog.length ? 'Open pharmacy chat' : 'Choose a pharmacy first'}</button>
        </article>
        {account && latestOrderItem && <article className="storefront-health-action-card">
          <span className="storefront-health-action-icon" aria-hidden="true">↻</span>
          <div><h3>Find a previous item</h3><p>{latestOrderItem} · check current availability before requesting again.</p></div>
          <button type="button" className="storefront-button secondary" onClick={reorderLatestRequest}>Search this item</button>
        </article>}
      </div>
      </section>
    </details>
    {isLocalDemoBuild() && <details className="storefront-care-drawer" hidden={activeCareHubTab !== 'labs'}>
      <summary>Illustrative diagnostic categories</summary>
      <section className="storefront-health-diagnostics" aria-labelledby="storefront-health-diagnostics-title">
      <div className="storefront-health-diagnostics-heading">
        <div>
          <p className="storefront-eyebrow">{t('DIAGNOSTIC CATEGORY PREVIEW')}</p>
          <h2 id="storefront-health-diagnostics-title">{t('Imaging and diagnostic categories')}</h2>
          <p>{t('Illustrative categories for a future local-provider directory.')}</p>
        </div>
      </div>
      <section className="storefront-diagnostics-group" aria-labelledby="storefront-imaging-title">
        <div className="storefront-diagnostics-group-heading">
          <h3 id="storefront-imaging-title">{t('Radiology & Imaging Services')}</h3>
          <div className="storefront-diagnostics-carousel-actions">
            <button type="button" aria-label={t('Scroll imaging categories left')} onClick={() => imagingCarouselRef.current?.scrollBy({ left: -280, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>‹</button>
            <button type="button" aria-label={t('Scroll imaging categories right')} onClick={() => imagingCarouselRef.current?.scrollBy({ left: 280, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>›</button>
          </div>
        </div>
        <div className="storefront-imaging-carousel" ref={imagingCarouselRef} role="region" aria-label={t('Radiology & Imaging Services')} tabIndex={0}>
          {demoImagingCategories.map((category) => <button
            type="button"
            className="storefront-imaging-card"
            key={category.id}
            onClick={() => selectDiagnosticCategory(category)}
          >
            <DiagnosticServiceArtwork kind={category.illustration} className="storefront-imaging-artwork" />
            <strong>{t(category.name)}</strong>
            <span>{t('Category preview only')}</span>
          </button>)}
        </div>
      </section>
      <section className="storefront-diagnostics-group" aria-labelledby="storefront-condition-tests-title">
        <div className="storefront-diagnostics-group-heading storefront-condition-heading">
          <div>
            <h3 id="storefront-condition-tests-title">{t('Condition-Based Diagnostic Tests')}</h3>
            <p>{t('Category examples only, not screening suggestions.')}</p>
          </div>
        </div>
        <div className="storefront-condition-grid items-stretch">
          {demoConditionCategories.map((category) => <button
            type="button"
            className="storefront-condition-card"
            key={category.id}
            onClick={() => selectDiagnosticCategory(category)}
          >
            <HealthCategoryIllustration kind={category.illustration} className="storefront-condition-artwork" />
            <strong>{t(category.name)}</strong>
          </button>)}
        </div>
      </section>
      <p className="storefront-diagnostics-disclaimer" role="note">{t('DEMO ONLY. These original illustrations are not medical advice or an offer of tests. No providers, booking, prices, or report results are connected. Ask a clinician whether any test is appropriate.')}</p>
      </section>
    </details>}
    {account && featureFlags?.medicine_cabinet && activeCareHubTab === 'cabinet' && <MedicineCabinet />}
    {account && (reminderEnabled || reportEnabled) && <section className="storefront-health-tools" hidden={activeCareHubTab !== 'labs'} aria-labelledby="storefront-health-tools-title">
      <div className="storefront-health-actions-heading">
        <p className="storefront-eyebrow">Personal care</p>
        <h2 id="storefront-health-tools-title">Manage medicines and records</h2>
        <p>Optional tools for keeping your own reminders and confirmed report records organized.</p>
      </div>
      <div className={`storefront-health-tools-grid items-stretch${reminderEnabled && reportEnabled && reminderConsentActive !== reportConsentActive ? ' is-uneven' : ''}`}>
        {reminderEnabled && <section className="storefront-dose-reminders" id="dose-reminders" aria-labelledby="dose-reminders-title">
          <div><p className="storefront-eyebrow">Personal reminders</p><h2 id="dose-reminders-title">Medicine reminders</h2><p>Track only the schedule and instructions provided by your pharmacist or product label. No dosing advice is generated.</p></div>
          <label className="storefront-ai-chat-consent">
            <input type="checkbox" checked={reminderConsentActive} onChange={(event) => void saveReminderConsent(event.target.checked)} disabled={reminderConsentBusy || busy} />
            <span><strong>Optional reminder consent</strong> — save reminder times, listed medicine, quantity you enter, and taken marks in your account. You can revoke consent.</span>
          </label>
          {reminderConsentActive && <>
            <form className="storefront-reminder-form" onSubmit={createReminder}>
              <label>Medicine
                <select name="medicine_id" required disabled={busy}>
                  <option value="">Choose a listed medicine</option>
                  {(catalog.find((store) => store.id === cartStore)?.medicines || catalog[0]?.medicines || []).map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name}</option>)}
                </select>
              </label>
              <label>Period<select name="period" required><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="night">Night</option></select></label>
              <label>Time<input name="scheduled_time" type="time" required /></label>
              <label>Quantity left<input name="quantity_remaining" type="number" min="0" max="100000" defaultValue="0" required /></label>
              <button className="storefront-button" disabled={busy}>{busy ? 'Saving…' : 'Add reminder'}</button>
            </form>
            <div className="storefront-dose-groups">
              {['morning', 'afternoon', 'night'].map((period) => <article key={period}>
                <h3>{period[0].toUpperCase() + period.slice(1)}</h3>
                {reminders.filter((reminder) => reminder.period === period).map((reminder) => <div className="storefront-dose-row" key={reminder.id}>
                  <div><strong>{reminder.medicine_name}</strong><span>{reminder.scheduled_time}</span></div>
                  <span className={`storefront-feature-status ${reminder.status === 'Taken' ? 'status-in-range' : ''}`}>{reminder.status}</span>
                  {reminder.status !== 'Taken' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void markTaken(reminder.id)}>Mark taken</button>}
                </div>)}
                {!reminders.some((reminder) => reminder.period === period) && <p className="storefront-chat-widget-note">No reminders set.</p>}
              </article>)}
            </div>
            {smartRefills.length > 0 && <div className="storefront-refill-list">
              <h3>Refill estimates</h3>
              {smartRefills.map((refill) => <article key={refill.medicine_id}>
                <div><strong>{refill.medicine_name}</strong><span>About {refill.runs_out_in_days} days remaining</span></div>
                <p><strong>Estimate based on:</strong> {refill.why}</p>
                {refill.previous_order_id && <button type="button" className="storefront-button secondary" onClick={() => {
                  setQuery(refill.medicine_name)
                  focusGlobalMedicineSearch()
                }}>Search this medicine</button>}
              </article>)}
            </div>}
          </>}
        </section>}
        {reportEnabled && <section className="storefront-medical-reports" id="medical-reports" aria-labelledby="medical-reports-title">
          <div><p className="storefront-eyebrow">Private health records</p><h2 id="medical-reports-title">Medical reports</h2><p>Review any report text before confirming it. Saved reports are for organization only, not diagnosis.</p></div>
          <label className="storefront-ai-chat-consent">
            <input type="checkbox" checked={reportConsentActive} onChange={(event) => void saveReportConsent(event.target.checked)} disabled={reportConsentBusy || reportBusy} />
            <span><strong>Report storage consent</strong> — {offlineDemo
              ? 'Mock mode returns fixture text only. The selected file is not uploaded or saved.'
              : 'Required to capture and store a report in your account. You can revoke this consent.'}</span>
          </label>
          {reportConsentActive && <>
            <form className="storefront-report-form" onSubmit={captureReport}>
              <label>Report image or PDF<input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={chooseReportFile} disabled={reportBusy} /></label>
              {reportFile && <p>Selected: {reportFileName}</p>}
              <button className="storefront-button" disabled={!reportFile || reportBusy}>{reportBusy ? 'Reading…' : 'Read report'}</button>
            </form>
            {reportCapture && <form className="storefront-report-confirm" onSubmit={confirmReport}>
              <h3>Review before saving</h3>
              <p><strong>Why am I seeing this?</strong> {offlineDemo
                ? 'Fixed synthetic fixture fields for UI testing only. No file was processed, personal details cannot be entered, and values have no clinical meaning.'
                : 'Transcribed text may be inaccurate. Compare each value with the original report before confirming.'}</p>
              <label>Patient name<input name="patient_name" readOnly={offlineDemo} defaultValue={reportCapture.patient_name || ''} /></label>
              <label>Report date<input name="report_date" readOnly={offlineDemo} defaultValue={reportCapture.report_date || ''} /></label>
              <label>Lab name<input name="lab_name" readOnly={offlineDemo} defaultValue={reportCapture.lab_name || ''} /></label>
              <label>Report type<input name="report_type" readOnly={offlineDemo} defaultValue={reportCapture.report_type || ''} /></label>
              {reportCapture.sections.map((section, sectionIndex) => <section key={`${section.name || 'section'}-${sectionIndex}`}>
                <h4>{section.name || 'Report values'}</h4>
                {section.tests.map((test, testIndex) => <div className="storefront-report-test" key={`${test.name || 'test'}-${testIndex}`}>
                  <strong>{test.name || 'Unnamed test'}</strong>
                  <span>{test.value || 'Unclear'} {test.unit || ''}</span>
                  <span>Printed range: {test.reference_range || 'No data found'}</span>
                  <span className={`storefront-feature-status ${test.status === 'in_range' ? 'status-in-range' : ''}`}>{test.status ? test.status.replace('_', ' ') : 'Review'}</span>
                </div>)}
              </section>)}
              <label className="storefront-consent"><input type="checkbox" required /><span>I reviewed the transcription and consent to save this report.</span></label>
              <button className="storefront-button" disabled={reportBusy}>{reportBusy ? 'Saving…' : 'Confirm and save report'}</button>
            </form>}
          </>}
          <div className="storefront-report-list">
            {medicalReports.map((report) => <article key={report.id}>
              <div><strong>{report.report_type || 'Medical report'}</strong><span>{report.lab_name || 'Lab not identified'} · {report.report_date || 'Date unclear'}</span></div>
              <span className="storefront-feature-status">{report.status}</span>
              {report.summary && <p>{report.summary}</p>}
            </article>)}
            {!medicalReports.length && <p className="storefront-chat-widget-note">{reportConsentActive ? 'No saved reports yet.' : 'Grant consent to manage reports here.'}</p>}
          </div>
        </section>}
      </div>
    </section>}
    <section className="storefront-health-safety" aria-labelledby="storefront-health-safety-title">
      <div>
        <p className="storefront-eyebrow">HEALTH & SAFETY</p>
        <h2 id="storefront-health-safety-title">Need medical advice?</h2>
        <p>MedVaidya does not diagnose or recommend treatment. Contact a licensed pharmacist or clinician. For an emergency in India, call 112.</p>
      </div>
      <div className="storefront-health-safety-actions">
        <a className="storefront-button danger" href="tel:112">Call 112</a>
      </div>
    </section>
    {featureFlags?.rag_answers && <section className="storefront-rag-help" aria-labelledby="storefront-rag-help-title">
      <div className="storefront-rag-help-heading">
        <div><p className="storefront-eyebrow">SUPPORT ASSISTANT</p><h2 id="storefront-rag-help-title">Ask MedVaidya support</h2><p>Search reviewed app-help guidance for medicine search, requests, account access, and privacy. Health questions are not answered here and can be handed off to a pharmacy.</p></div>
        <span className="storefront-feature-status status-in-range">Source-backed</span>
      </div>
      {account ? <form className="storefront-rag-help-form" onSubmit={askHelpWithSources}>
        <input aria-label="Search app help" maxLength="500" value={helpQuery} onChange={(event) => setHelpQuery(event.target.value)} placeholder="Example: Is my pharmacy request confirmed?" disabled={helpBusy} />
        <button className="storefront-button" disabled={!helpQuery.trim() || helpBusy}>{helpBusy ? 'Searching…' : 'Find answer'}</button>
      </form> : <p className="storefront-chat-widget-note">Sign in with a verified customer account to search app help.</p>}
      {helpError && <p className="storefront-alert error" role="alert">{helpError}</p>}
      {helpAnswer && <article className={`storefront-rag-answer ${helpAnswer.handoff ? 'needs-handoff' : ''}`} aria-live="polite">
        <div className="storefront-rag-answer-copy"><strong>{helpAnswer.handoff ? 'Needs a person' : 'Answer from app help'}</strong><p>{helpAnswer.answer}</p></div>
        {helpAnswer.sources?.length > 0 && <div className="storefront-rag-sources" aria-label="Answer sources">
          <h3>Sources</h3>
          {helpAnswer.sources.map((source) => <article key={`${source.source_id}-${source.section}`}>
            <div><strong>{source.section}</strong><span>{source.source} · v{source.version} · reviewed {source.date}</span></div>
            <p>{source.text}</p>
          </article>)}
        </div>}
        {helpAnswer.handoff && helpAnswer.handoff_reason !== 'emergency' && <button type="button" className="storefront-button secondary" onClick={() => { setChatStore(catalog[0]?.id || ''); setChatOpen(true) }} disabled={!catalog.length}>{helpAnswer.handoff_reason === 'clinical_question' ? 'Ask for a pharmacist' : 'Contact a pharmacy'}</button>}
        {!helpAnswer.handoff && <div className="storefront-rag-feedback" aria-label="Was this answer helpful?">
          <span>{helpAnswer.feedback === true ? 'Thanks for your feedback.' : helpAnswer.feedback === false ? 'Thanks. We’ll review this answer.' : helpAnswer.feedback_error ? 'Feedback could not be saved.' : 'Was this useful?'}</span>
          {helpAnswer.feedback === undefined && <><button type="button" className="storefront-button secondary" onClick={() => void rateHelpAnswer(true)}>Yes</button><button type="button" className="storefront-button secondary" onClick={() => void rateHelpAnswer(false)}>No</button></>}
        </div>}
        {helpAnswer.trace_id && <small className="storefront-rag-trace">Support reference: {helpAnswer.trace_id}</small>}
      </article>}
      <p className="storefront-chat-widget-note">Your question is matched on this server against reviewed support text. It is not sent to an external AI provider. Clinical questions are handed to a pharmacist or clinician.</p>
    </section>}
    </>}
    {error && <p className="storefront-alert error" role="alert">{error}</p>}
    {message && <p className="storefront-alert" role="status">{message}</p>}
    {!isIdentityPlatformConfigured && !devAuthEnabled && <p className="storefront-alert error">Customer accounts are unavailable until Google Identity Platform is configured.</p>}
    {customerAccountPanel}
    {activeStorefrontPage === 'account' && <>
      {!account
        ? <section className="storefront-account-hub storefront-account-hub-signed-out">
          <div>
            <p className="storefront-eyebrow">{t('YOUR MEDVAIDYA ACCOUNT')}</p>
            <h2>{t('Your pharmacy activity, in one place')}</h2>
            <p>{t('Sign in to view your pharmacy requests, follow store replies, and access your saved Health Hub records.')}</p>
          </div>
          <button type="button" className="storefront-button" onClick={openCustomerAccount}>{t('Customer sign in')}</button>
        </section>
        : <section className="storefront-account-hub" aria-labelledby="storefront-account-title">
          <div className="storefront-account-hub-heading">
            <div>
              <p className="storefront-eyebrow">{isDevAuthUser(account) ? t('LOCAL DEMO ACCOUNT') : t('YOUR MEDVAIDYA ACCOUNT')}</p>
              <h2 id="storefront-account-title">{t('Welcome, {name}').replace('{name}', account.displayName || account.email || t('Customer'))}</h2>
              <p>{t('Your sign-in details and recent pharmacy activity.')}</p>
            </div>
            <div className="storefront-account-hub-actions">
              <button type="button" className="storefront-button" onClick={() => navigateStorefrontPage('requests')}>{t('View all requests')}</button>
              <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('care')}>{t('Open Health Hub')}</button>
            </div>
          </div>
          <dl className="storefront-account-identity">
            {account.displayName && <div><dt>{t('Name')}</dt><dd>{account.displayName}</dd></div>}
            {account.email && <div><dt>{t('Email')}</dt><dd>{account.email}</dd></div>}
            {account.phoneNumber && <div><dt>{t('Phone')}</dt><dd>{account.phoneNumber}</dd></div>}
            {account.devAuth && <div><dt>{t('Account type')}</dt><dd>{t('Synthetic local demo; not a verified customer account')}</dd></div>}
          </dl>
          <label className="storefront-consent storefront-whatsapp-consent">
            <input
              type="checkbox"
              checked={whatsappConsent}
              onChange={(event) => void saveWhatsappConsent(event.target.checked)}
              disabled={whatsappConsentBusy || offlineDemo}
            />
            <span>
              <strong>{t('WhatsApp order updates')}</strong>
              <small>{t('Get generic order status alerts at your verified sign-in phone by WhatsApp. No medicine or prescription details are included. You can turn this off anytime.')}</small>
              {offlineDemo && <small>{t('WhatsApp notifications are unavailable in the local demo.')}</small>}
            </span>
          </label>
          <div className="storefront-account-hub-section-heading">
            <div><p className="storefront-eyebrow">{t('RECENT ACTIVITY')}</p><h2>{t('Pharmacy requests')}</h2></div>
            <button type="button" className="storefront-link" onClick={() => navigateStorefrontPage('requests')}>{t('See all')}</button>
          </div>
          {orders.length > 0
            ? <div className="storefront-account-recent-orders">{orders.slice(0, 3).map((order) => <article className="storefront-account-recent-order" key={order.id}>
              <div>
                <strong>{getOrderItemSummary(order) || t('Item details unavailable')}</strong>
                <span>{order.store_name} · {order.region}</span>
                <small>{t('Request #{id}').replace('{id}', String(order.id))} · {new Date(order.created_at).toLocaleString('en-IN')}</small>
              </div>
              <div className="storefront-account-recent-order-actions">
                <button type="button" className={`storefront-status storefront-status-button status-${order.status}`} onClick={() => setSelectedOrder(order)} aria-haspopup="dialog">{order.status.replaceAll('_', ' ')}</button>
                <button type="button" className="storefront-button secondary" onClick={() => openChatForOrder(order)}>{t('Message pharmacy')}</button>
                {order.bill && <button type="button" className="storefront-button secondary" onClick={() => downloadInvoice(order)}>Download bill</button>}
              </div>
            </article>)}</div>
            : <div className="storefront-account-empty">
              <p>{t('No pharmacy requests yet. Browse local pharmacies to check their listings.')}</p>
              <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('pharmacies')}>{t('Browse pharmacies')}</button>
            </div>}
          <p className="storefront-account-privacy-note">{t('Delivery and contact details are attached to individual requests and are not edited on this page.')}</p>
        </section>}
      <section className="storefront-account-preferences" aria-labelledby="storefront-account-preferences-title">
        <div>
          <p className="storefront-eyebrow">ACCESSIBILITY &amp; PRIVACY</p>
          <h2 id="storefront-account-preferences-title">Your preferences and privacy</h2>
          <p>Accessibility settings are saved on this device. Review your privacy choices before using optional record tools.</p>
        </div>
        <AccessibilityControls />
        <div className="storefront-account-privacy-actions">
          <a className="storefront-button secondary" href="/legal.html#privacy">Privacy information</a>
          <button type="button" className="storefront-button secondary" onClick={() => navigateStorefrontPage('account', { tab: 'erasure' })}>Open account erasure controls</button>
        </div>
      </section>
      {account && <details
        className="storefront-care-drawer"
        open={new URLSearchParams(window.location.search).get('tab') === 'erasure'}
      >
        <summary>Privacy &amp; account erasure</summary>
        <CustomerFeatureWorkbench
          isAuthenticated={Boolean(account)}
          demoMode={healthDemoMode}
          tabGroup="privacy"
        />
      </details>}
      {account && (
        <section className="storefront-account-settings" aria-labelledby="storefront-account-settings-title">
          <h2 id="storefront-account-settings-title">Account &amp; settings</h2>
          {[
            { label: 'My Prescriptions', Icon: FileText, href: '/cabinet' },
            { label: 'Family Profiles', Icon: Users, href: '/health-hub?tab=sos' },
            { label: 'DPDP Data Access Log', Icon: Database, href: '/health-hub?tab=privacy' },
            { label: 'Language & Text Size', Icon: Languages, href: '/account' },
            { label: 'Help & SOS', Icon: CircleHelp, href: '/health-hub?tab=sos' },
          ].map(({ label, Icon, href }) => (
            <a className="storefront-account-settings-row" href={href} key={label}>
              <span className="storefront-account-settings-icon"><Icon size={18} aria-hidden="true" /></span>
              <strong>{label}</strong>
              <ChevronRight size={18} aria-hidden="true" />
            </a>
          ))}
          <button type="button" className="storefront-account-signout" onClick={() => void customerSignOut()}>
            Sign Out
          </button>
        </section>
      )}
    </>}
    {activeStorefrontPage === 'requests' && <>
    {!account && <section className="storefront-empty storefront-request-signin"><h2>{t('Sign in to view your requests')}</h2><p>{t('Your medicine requests and pharmacy replies will appear here.')}</p><button type="button" className="storefront-button" onClick={openCustomerAccount}>{t('Customer sign in')}</button></section>}
    <CheckoutPaymentPanel
      items={checkoutPreview ? [checkoutPreview.item] : cartItems}
      subtotal={checkoutPreview ? checkoutPreview.item.amount : cartTotal}
      order={selectedOrder}
      hasCart={Boolean(!checkoutPreview && account && Object.keys(cart).length)}
      previewStoreName={checkoutPreview?.storeName}
      localMockDelivery={offlineDemo && account?.devRole === 'customer'}
      {...checkoutOptions}
    />
    {!checkoutPreview && sourcingOpen && account && catalog.length > 0 && <section className="storefront-account storefront-sourcing-request">
      <div><p className="storefront-eyebrow">MEDICINE SOURCING REQUEST</p><h2>Ask a pharmacy to source it</h2><p>Attach a web-search screenshot. The pharmacy will check availability, prescription requirements, delivery, and price. This request is not an accepted order.</p></div>
      <form onSubmit={submitSourcingRequest}>
        <label>Selected pharmacy<select name="sourcing_store" value={sourcingStore || catalog[0].id} onChange={(event) => setSourcingStore(event.target.value)}>{catalog.map((store) => <option key={store.id} value={store.id}>{store.name} · {store.region}</option>)}</select></label>
        <label>Medicine name<input name="sourcing_medicine" required maxLength="160" defaultValue={query.trim()} /></label>
        <label>Quantity<input name="sourcing_quantity" type="number" min="1" max="20" defaultValue="1" required /></label>
        <label>Full name<input name="sourcing_name" required maxLength="100" autoComplete="name" /></label>
        <label>Phone<input name="sourcing_phone" type="tel" required minLength="7" maxLength="32" autoComplete="tel" /></label>
        <label>Full delivery address<textarea name="sourcing_address" required minLength="8" maxLength="600" autoComplete="street-address" /></label>
        <div className="storefront-screenshot-tools">
          <button type="button" className="storefront-button secondary" onClick={() => void captureSearchScreenshot()} disabled={capturingScreen}>{capturingScreen ? 'Capturing…' : 'Capture web-search screenshot'}</button>
          <label className="storefront-button secondary">Upload screenshot<input type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseSourcingScreenshot} /></label>
          <small>Select the browser tab/screen showing the web search when the browser asks. You can also upload a screenshot saved on your device. Images are limited to 2 MB.</small>
          {sourcingImage && <div className="storefront-screenshot-preview"><img src={sourcingImage} alt={`Screenshot attached: ${sourcingImageName}`} /><button type="button" className="storefront-link" onClick={() => { setSourcingImage(''); setSourcingImageName('') }}>Remove screenshot</button></div>}
        </div>
        <label className="storefront-consent"><input name="sourcing_privacy_notice" type="checkbox" required /><span>I agree to share my name, contact details, delivery address, requested medicine, and screenshot with the selected pharmacy ({privacyNoticeVersion}).</span></label>
        <button className="storefront-button" disabled={busy || capturingScreen || !sourcingImage}>{busy ? 'Sending…' : 'Send sourcing request'}</button>
        <button type="button" className="storefront-link" onClick={() => setSourcingOpen(false)}>Cancel</button>
      </form>
    </section>}
    {!checkoutPreview && account && Boolean(Object.keys(cart).length) && <section className="storefront-account" id="customer-cart">
      <div>
        <p className="storefront-eyebrow">{offlineDemo && account?.devRole === 'customer' ? 'LOCAL MOCK REQUEST · NO PAYMENT' : 'ORDER REQUEST · NO PAYMENT'}</p>
        <h2>{offlineDemo && account?.devRole === 'customer' ? 'Create a mock request' : 'Send a request to the selected store'}</h2>
        <p>{offlineDemo && account?.devRole === 'customer'
          ? `Sample listing total ₹${cartTotal.toFixed(2)}. This test request is saved only in local demo data; no real store, payment, or courier is contacted.`
          : `Estimated item total ₹${cartTotal.toFixed(2)}. The store must verify stock, price, and any prescription before confirming.`}</p>
      </div>
      <PreCheckoutClinicalShield
        cart={cart}
        catalog={catalog}
        isAuthenticated={Boolean(account)}
        healthFlags={familyProfiles.flatMap((profile) => [
          profile.pregnancy_status,
          profile.breastfeeding_status,
          ...(Array.isArray(profile.health_flags) ? profile.health_flags : []),
        ].filter(Boolean))}
      />
      {offlineDemo && account?.devRole === 'customer' && featureFlags?.family_profiles && <section className="storefront-family-profiles" aria-labelledby="storefront-family-profiles-title">
        <div>
          <p className="storefront-eyebrow">MOCK FAMILY PROFILES</p>
          <h3 id="storefront-family-profiles-title">Test an allergy-aware request</h3>
          <p>These profiles are synthetic and saved only in this browser. The name check can block a matching listed item; it is not a complete allergy or clinical safety assessment.</p>
        </div>
        <label>Profile for this request
          <select value={selectedFamilyProfileId} onChange={(event) => setSelectedFamilyProfileId(event.target.value)}>
            <option value="">No saved profile</option>
            {familyProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </select>
        </label>
        {selectedFamilyProfileId && familyProfiles.find((profile) => String(profile.id) === selectedFamilyProfileId)?.allergies?.length > 0 && <p className="storefront-family-profile-allergies">Synthetic test terms: {familyProfiles.find((profile) => String(profile.id) === selectedFamilyProfileId).allergies.join(', ')}</p>}
        <details>
          <summary>Add a synthetic profile</summary>
          <div className="storefront-family-profile-fields">
            <label>Profile label<input maxLength="100" value={newFamilyProfileName} onChange={(event) => setNewFamilyProfileName(event.target.value)} placeholder="DEMO ONLY - Test profile" /></label>
            <label>Relationship<select value={newFamilyProfileRelationship} onChange={(event) => setNewFamilyProfileRelationship(event.target.value)}>
              <option value="self">Self</option><option value="parent">Parent</option><option value="spouse">Spouse</option><option value="child">Child</option><option value="other">Other</option>
            </select></label>
            <label>Allergy test terms (comma-separated)<input maxLength="500" value={newFamilyProfileAllergies} onChange={(event) => setNewFamilyProfileAllergies(event.target.value)} placeholder="Example: Paracetamol" /></label>
            <label className="storefront-consent"><input type="checkbox" checked={mockProfileDataConfirmed} onChange={(event) => setMockProfileDataConfirmed(event.target.checked)} /><span>I will use synthetic test values only. I will not enter real names or health information.</span></label>
            <button type="button" className="storefront-button secondary" onClick={() => void createMockFamilyProfile()} disabled={busy}>{busy ? 'Adding…' : 'Add mock profile'}</button>
          </div>
        </details>
      </section>}
      <form onSubmit={submitOrder}>
        <label>Full name<input name="name" required maxLength="100" defaultValue={offlineDemo && account?.devRole === 'customer' ? 'Demo Customer' : undefined} autoComplete={offlineDemo ? 'off' : 'name'} /></label>
        <label>Phone<input name="phone" type="tel" required minLength="7" maxLength="32" defaultValue={offlineDemo && account?.devRole === 'customer' ? '5550100100' : undefined} autoComplete={offlineDemo ? 'off' : 'tel'} /></label>
        {fulfillmentPreference === 'home_delivery'
          ? <label>Delivery address<textarea name="address" required minLength="8" maxLength="600" defaultValue={offlineDemo && account?.devRole === 'customer' ? '123 Demo Street, Test City' : undefined} autoComplete={offlineDemo ? 'off' : 'street-address'} /></label>
          : <p className="storefront-pickup-address-note">Counter pickup requested. No delivery address is collected for this request; the pharmacy must confirm pickup timing and any charges.</p>}
        {request90DayPack && <p className="storefront-pack-request-note">90-day supply review requested. The pharmacy must confirm the exact product, quantity, and appropriateness. {requestRefillReminder ? 'A 5-day-before reminder preference is included but will not be scheduled until a refill date is confirmed.' : ''}</p>}
        {hasColdChainItems && <p className="storefront-cold-chain-note" role="status">Cold-chain item(s) require pharmacy confirmation of insulated handling before acceptance.</p>}
        <label className="storefront-consent"><input name="privacy_notice" type="checkbox" required /><span>{offlineDemo && account?.devRole === 'customer'
          ? 'I understand this is synthetic data used only to test the local demo workflow.'
          : fulfillmentPreference === 'home_delivery'
            ? `I agree to share my contact details, delivery address, and requested items with this store so it can respond (${privacyNoticeVersion}).`
            : `I agree to share my contact details and requested items with this store so it can respond (${privacyNoticeVersion}). No delivery address is collected.`}</span></label>
        <button className="storefront-button" disabled={busy || (hasColdChainItems && !coldChainHandlingAcknowledged)}>{busy ? 'Sending…' : offlineDemo && account?.devRole === 'customer' ? 'Create mock request' : 'Submit pharmacy request'}</button>
        <small>{offlineDemo && account?.devRole === 'customer'
          ? 'Mock fulfillment preferences are synthetic. No stock is reserved; no payment, courier, delivery, or pickup is scheduled.'
          : 'Fulfillment timing and fees are pharmacy-confirmed preferences only. No stock is reserved, payment collected, or delivery/pickup scheduled. Prescription-required items still need pharmacist review.'}</small>
      </form>
    </section>}
    {account && <section className="storefront-orders" id="customer-orders"><div className="storefront-store-heading"><div><p className="storefront-eyebrow">YOUR REQUESTS</p><h2>Order status</h2><p className="storefront-refresh-note">Updates every 5 minutes and when you return to this page.</p></div><button type="button" className="storefront-button secondary" onClick={() => void refreshCustomerOrders()}>Refresh</button></div>
      {orders.length > 0
        ? <div className="table-scroll responsive-table-wrap"><table className="data-table responsive-health-table">
          <thead><tr><th>Request</th><th>Store &amp; items</th><th>Request / review status</th><th>Submitted</th><th>Bill / payment</th><th>Actions</th></tr></thead>
          <tbody>{orders.map((order) => {
            const statusLabel = order.status.replaceAll('_', ' ')
            return <tr key={order.id}>
              <td><strong>#{order.id}</strong></td>
              <td><div className="company-cell"><strong>{order.store_name} · {order.region}</strong><span>{getOrderItemSummary(order) || t('Item details unavailable')}</span>{getFulfillmentSummary(order) && <small>{getFulfillmentSummary(order)}</small>}</div></td>
              <td><button type="button" className={`storefront-status storefront-status-button status-${order.status}`} onClick={() => setSelectedOrder(order)} aria-haspopup="dialog" aria-label={`View ${statusLabel} status for request ${order.id}`}>{statusLabel}</button></td>
              <td>{new Date(order.created_at).toLocaleString('en-IN')}</td>
              <td>{order.bill
                ? <div className="storefront-order-payment-summary"><strong>₹{order.bill.total}</strong><small>{t('Payment')}: {String(order.payment_status || 'UNPAID').replaceAll('_', ' ')}</small></div>
                : t('Not issued')}
                {order.mock_delivery?.mock_only === true && <small className="storefront-mock-delivery-status">{t('Mock delivery')}: {order.mock_delivery.status_label}</small>}
              </td>
              <td><div className="responsive-table-actions">
                <button type="button" className="storefront-button secondary" onClick={() => openChatForOrder(order)}>{t('Message pharmacy')}</button>
                {order.status === 'completed' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void reorderCompletedOrder(order)}>{busy ? 'Checking stock…' : 'Reorder items'}</button>}
                {order.bill && <button type="button" className="storefront-button secondary" onClick={() => downloadInvoice(order)}>{t('Download electronic bill')}</button>}
                {offlineDemo && order.mock_only === true && order.status === 'confirmed' && order.bill
                  && !['PENDING_MOCK', 'PAID_MOCK', 'REFUNDED_MOCK'].includes(order.payment_status)
                  && <form className="storefront-mock-payment" onSubmit={(event) => { event.preventDefault(); void simulateMockOrderPayment(order) }}>
                    <label className="storefront-consent"><input type="checkbox" checked={mockPaymentConsent} onChange={(event) => void updateMockPaymentConsent(event.target.checked)} disabled={busy} /><span>{t('I consent to this local payment simulation. No payment details or real money are involved.')}</span></label>
                    <label>{t('Mock outcome')}<select value={mockPaymentOutcome} onChange={(event) => setMockPaymentOutcome(event.target.value)}><option value="success">{t('Simulate success')}</option><option value="failure">{t('Simulate failure')}</option></select></label>
                    <button type="submit" className="storefront-button secondary" disabled={busy || !mockPaymentConsent}>{busy ? t('Starting…') : t('Start mock payment')}</button>
                  </form>}
              </div></td>
            </tr>
          })}</tbody>
        </table></div>
        : <p>No order requests yet.</p>}
    </section>}
    </>}
    {stockRadarMedicine && (
      <SlideOverDrawer
        placement="right"
        open
        onOpenChange={(open) => { if (!open) setStockRadarMedicine(null) }}
        title={`Nearby stock · ${stockRadarMedicine.name}`}
        description="Verified participating pharmacy listings in the selected 25 km area"
        footer={<button type="button" className="storefront-button secondary" onClick={() => setStockRadarMedicine(null)}>Close stock radar</button>}
      >
        <div className="storefront-stock-radar">
          {catalog
            .map((store) => ({
              store,
              medicine: (store.medicines || []).find((medicine) =>
                String(medicine.id) === String(stockRadarMedicine.id)
                || String(medicine.name).toLocaleLowerCase() === String(stockRadarMedicine.name).toLocaleLowerCase()
              ),
            }))
            .filter(({ medicine }) => medicine)
            .filter(({ store }) => store.distance_km == null || Number(store.distance_km) <= 25)
            .sort((left, right) => (left.store.distance_km ?? Number.POSITIVE_INFINITY) - (right.store.distance_km ?? Number.POSITIVE_INFINITY))
            .map(({ store, medicine }) => {
              const rawQuantity = medicine.stock ?? medicine.quantity
              const quantity = rawQuantity == null || rawQuantity === '' ? null : Number(rawQuantity)
              const status = !medicine.available
                ? 'Out of stock'
                : quantity != null && Number.isFinite(quantity) && quantity <= 10
                  ? 'Low stock'
                  : 'In stock'
              return (
                <article key={store.id}>
                  <div>
                    <strong>{store.name}</strong>
                    <span>{store.distance_km == null ? 'Distance not provided' : `${Number(store.distance_km).toFixed(1)} km away`}</span>
                  </div>
                  <span className={`storefront-stock-status is-${status.toLocaleLowerCase().replaceAll(' ', '-')}`}>{status}</span>
                  {medicine.available && (
                    <button type="button" className="storefront-button" onClick={() => {
                      chooseStore(store.id)
                      navigateToPharmacyDetails(store.id)
                      setStockRadarMedicine(null)
                    }}>Pick Up Here (15 Mins · ₹0 Fee)</button>
                  )}
                </article>
              )
            })}
          {!catalog.some((store) => (store.medicines || []).some((medicine) =>
            String(medicine.id) === String(stockRadarMedicine.id)
            || String(medicine.name).toLocaleLowerCase() === String(stockRadarMedicine.name).toLocaleLowerCase()
          )) && <p>No participating pharmacy listing was returned for this medicine.</p>}
        </div>
      </SlideOverDrawer>
    )}
    {popupStore && <SlideOverDrawer
      placement="center"
      open
      onOpenChange={(open) => { if (!open) setPopupStoreId('') }}
      title={popupStore.name}
      description={`${popupStore.region || t('Selected area')} · ${popupStore.medicines.length} ${t('listed products')}`}
      footer={<button type="button" className="storefront-button" onClick={() => setPopupStoreId('')}>{t('Close details')}</button>}
    >
      <PharmacyDetailsPage
        store={popupStore}
        comparisonCatalog={catalog}
        checkoutOptions={checkoutOptions}
        account={account}
        cart={cart}
        cartStore={cartStore}
        busy={busy}
        catalogAiAssist={catalogAiAssist}
        syntheticTestMode={syntheticTestMode}
        catalogQuery={catalogQuery}
        error={error}
        webSearchUrl={webSearchUrl}
        selectedMedicineId=""
        onBack={() => setPopupStoreId('')}
        onBackToStore={() => setPopupStoreId('')}
        onSelectMedicine={openMedicineFromPopup}
        onChooseStore={chooseStore}
        onOpenChat={(storeId) => { setChatStore(storeId); setChatOpen(true) }}
        onSignIn={openCustomerAccount}
        onAddToCart={addToCart}
        onOpenSourcingRequest={openSourcingRequest}
        onOpenStockRadar={setStockRadarMedicine}
        localMockOrderMode={offlineDemo && account?.devRole === 'customer' && popupStore.id === 'demo-pharmacy-1'}
      />
    </SlideOverDrawer>}
    {selectedOrder && <SlideOverDrawer
      open={Boolean(selectedOrder)}
      onOpenChange={(open) => { if (!open) setSelectedOrder(null) }}
      title={`Request status · #${selectedOrder.id}`}
      description={`CUSTOMER REQUEST · #${selectedOrder.id}`}
      footer={<><button type="button" className="storefront-button secondary" onClick={() => openChatForOrder(selectedOrder)}>{t('Message pharmacy')}</button>{selectedOrder.bill && <button type="button" className="storefront-button secondary" onClick={() => downloadInvoice(selectedOrder)}>Download electronic bill</button>}<button type="button" className="storefront-button" onClick={() => setSelectedOrder(null)}>Close details</button></>}
    >
        <div className="storefront-order-status-summary"><span className={`storefront-status status-${selectedOrder.status}`}>{selectedOrder.status.replaceAll('_', ' ')}</span><p>{selectedOrder.status === 'reviewing'
          ? syntheticTestMode ? 'This synthetic request is in a test review state. Any pharmacist-review action is simulated and does not authorize dispensing.' : 'The pharmacy is reviewing your request and checking availability. Prescription-required items need pharmacist review.'
          : selectedOrder.status === 'requested'
            ? 'Your request was sent to the pharmacy. It has not been confirmed yet.'
            : selectedOrder.status === 'confirmed'
              ? 'The pharmacy confirmed the request. Review any bill details and contact the pharmacy directly with questions.'
              : selectedOrder.status === 'completed'
                ? 'The pharmacy marked this request completed. Contact the pharmacy if you need more information.'
                : 'The pharmacy could not fulfil this request. Contact the pharmacy directly if you need clarification.'}</p></div>
        <ol className="storefront-order-timeline" aria-label="Request progress">
          {[['requested', 'Request sent'], ['reviewing', 'Pharmacist review'], ['confirmed', 'Pharmacy confirmed'], ['completed', 'Marked completed']].map(([status, label], index) => {
                const statusIndex = ['requested', 'reviewing', 'confirmed', 'completed'].indexOf(selectedOrder.status)
                const isCurrent = status === selectedOrder.status
                const isComplete = selectedOrder.status !== 'cancelled' && statusIndex >= index
                return <li key={status} className={`${isComplete ? 'is-complete' : ''} ${isCurrent ? 'is-current' : ''}`}>
                  <span aria-hidden="true">{isComplete ? '✓' : index + 1}</span>
                  <strong>{label}</strong>
                </li>
          })}
        </ol>
        {selectedOrder.mock_delivery?.mock_only === true && <section className="storefront-order-delivery" aria-labelledby="customer-mock-delivery-title">
          <div>
            <p className="storefront-eyebrow">{t('SIMULATION ONLY')}</p>
            <h3 id="customer-mock-delivery-title">{t('Mock delivery tracking')}</h3>
            <strong>{selectedOrder.mock_delivery.status_label}</strong>
          </div>
          <ol aria-label={t('Mock delivery progress')}>
            {selectedOrder.mock_delivery.events.map((event, index) => <li key={`${event.status}-${event.created_at}-${index}`}>
              <span aria-hidden="true">✓</span>
              <div><strong>{event.label}</strong><small>{new Date(event.created_at).toLocaleString('en-IN')}</small></div>
            </li>)}
          </ol>
          <p>{t('These are locally simulated status updates only. No courier was booked, no live location was collected, and no payment was processed.')}</p>
        </section>}
        <dl className="storefront-order-details">
          <div><dt>Requested items</dt><dd>{getOrderItemSummary(selectedOrder)}</dd></div>
          <div><dt>Pharmacy</dt><dd>{selectedOrder.store_name} · {selectedOrder.region}</dd></div>
          {getFulfillmentSummary(selectedOrder) && <div><dt>Fulfillment preference</dt><dd>{getFulfillmentSummary(selectedOrder)}</dd></div>}
          {selectedOrder.customer_name && <div><dt>Request contact</dt><dd>{selectedOrder.customer_name}{selectedOrder.customer_phone ? ` · ${selectedOrder.customer_phone}` : ''}</dd></div>}
          {selectedOrder.delivery_address && <div><dt>Delivery address</dt><dd>{selectedOrder.delivery_address}</dd></div>}
          <div><dt>Request number</dt><dd>#{selectedOrder.id}</dd></div>
          <div><dt>Submitted</dt><dd>{new Date(selectedOrder.created_at).toLocaleString('en-IN')}</dd></div>
          {selectedOrder.bill && <div><dt>Final bill total</dt><dd className="tabular-nums">₹{selectedOrder.bill.total}</dd></div>}
        </dl>
        <p className="storefront-order-dialog-note">{selectedOrder.mock_delivery?.mock_only === true
          ? t('This request does not collect payment. The delivery timeline above is synthetic and does not confirm real fulfillment.')
          : t('This request does not collect payment or arrange delivery. Confirm current stock, price, and any prescription requirements with the pharmacy.')}</p>
    </SlideOverDrawer>}
    {!chatOpen && <button ref={chatLauncherRef} className="storefront-chat-launcher" type="button" aria-label={t('WhatsApp support')} aria-haspopup="dialog" onClick={() => {
      if (!hasSelectedChatStore && chatStoreOptions.length) setChatStore(String(chatStoreOptions[0].id))
      setChatOpen(true)
    }}>
      <span className="storefront-whatsapp-mark" aria-hidden="true">
        <img src="/whatsapp.svg" alt="" />
      </span>
    </button>}
    {chatOpen && <section className="storefront-chat-widget" id="storefront-chat-widget" role="dialog" aria-label="Pharmacy chat assistant">
      <div className="storefront-chat-widget-heading"><div><span className="storefront-chat-status-dot" /><div><strong>{t('Pharmacy support')}</strong><small>{t('Choose a store to open its published phone number in WhatsApp, or use in-app chat.')}</small></div></div><button ref={chatCloseButtonRef} type="button" aria-label={t('Close support')} onClick={() => { setChatOpen(false); setChatPharmacyMenuOpen(false) }}>×</button></div>
      {whatsappChatUrl && selectedChatStore
        ? <a className="storefront-whatsapp-external" href={whatsappChatUrl} target="_blank" rel="noopener noreferrer">
          <img src="/whatsapp.svg" alt="" aria-hidden="true" width="22" height="22" />
          {t('Chat with {store} on WhatsApp').replace('{store}', selectedChatStore.name)}
        </a>
        : <p className="storefront-chat-widget-note">{t('This pharmacy has not published a WhatsApp-capable phone number. Use the in-app chat instead.')}</p>}
      <p className="storefront-chat-widget-note">{t('WhatsApp opens outside this app. Review the draft and press send yourself; your order or medicine details are not attached.')}</p>
      {chatStoreOptions.length ? <>
        <div className="storefront-chat-store">
          <span>{t('Choose a pharmacy')}</span>
          <div className="storefront-chat-pharmacy-picker" ref={chatPharmacyPickerRef}>
            <button
              type="button"
              className="storefront-chat-pharmacy-trigger"
              ref={chatPharmacyTriggerRef}
              aria-haspopup="listbox"
              aria-expanded={chatPharmacyMenuOpen}
              aria-controls="storefront-chat-pharmacy-options"
              onClick={() => setChatPharmacyMenuOpen((open) => !open)}
            >
              <span>{chatStoreOptions.find((store) => String(store.id) === String(chatStore))?.name || chatStoreOptions[0].name}</span>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            {chatPharmacyMenuOpen && <div className="storefront-chat-pharmacy-options" id="storefront-chat-pharmacy-options" role="listbox" aria-label={t('Choose a pharmacy')}>
              {chatStoreOptions.map((store) => <button
                type="button"
                role="option"
                aria-selected={String(chatStore || chatStoreOptions[0].id) === String(store.id)}
                className={String(chatStore || chatStoreOptions[0].id) === String(store.id) ? 'is-selected' : ''}
                key={store.id}
                onClick={() => {
                  setChatStore(String(store.id))
                  setChatPharmacyMenuOpen(false)
                }}
              >{store.name}</button>)}
            </div>}
          </div>
        </div>
        <div className="storefront-chat-widget-messages" aria-live="polite">
          {!chatMessages.length && <p className="from-bot"><strong>Store assistant:</strong> Hi! Ask me about listed medicine availability or price. I can’t provide medical advice.</p>}
          {chatMessages.map((item) => <p className={item.sender === 'customer' ? 'from-customer' : item.sender === 'bot' ? 'from-bot' : ''} key={item.id}><strong>{item.sender === 'customer' ? 'You' : item.sender === 'bot' ? 'Store assistant' : 'Store'}:</strong> {item.body}</p>)}
        </div>
      </> : <>
        <div className="storefront-chat-store">
          <span className="storefront-chat-unavailable" role="status">{t('No pharmacy from your requests is available to chat with right now.')}</span>
        </div>
        <div className="storefront-chat-widget-messages" aria-live="polite">
          <p className="from-bot"><strong>Store assistant:</strong> {t('Type or speak a draft below. It will not be sent until a pharmacy is available.')}</p>
        </div>
      </>}
      {account ? <form className="storefront-chat-form" onSubmit={sendChat}>
        <div className="storefront-chat-message-field">
          <input name="message" maxLength="1000" required value={chatDraft} onChange={(event) => setChatDraft(event.target.value)} placeholder="Ask about medicine availability" aria-label="Your message" />
          <VoiceInputButton lang={appLanguage} purpose="pharmacy chat message" onTranscript={setChatDraft} />
        </div>
        <button className="storefront-button" disabled={busy || !hasSelectedChatStore} aria-describedby={chatSendUnavailableReason ? 'storefront-chat-send-reason' : undefined}>{busy ? 'Sending…' : 'Send'}</button>
        {chatSendUnavailableReason && <small className="storefront-chat-send-reason" id="storefront-chat-send-reason">{chatSendUnavailableReason}</small>}
      </form> : <div className="storefront-chat-login"><p>Sign in with a verified customer account to start chatting.</p><button type="button" className="storefront-button" onClick={openCustomerAccount}>Sign in to chat</button></div>}
      <p className="storefront-chat-widget-note">For availability and store information only. When AI assist is enabled, chat text may be processed by Vertex AI to match catalog names or classify store-support questions for fixed replies. For medical advice, contact a pharmacist.</p>
    </section>}
  </main>
}

export function StorefrontProfile() {
  const { t } = useLocalization()
  const offlineDemo = isLocalDemoMode()
  const [settings, setSettings] = useState({
    enabled: false,
    store_name: '',
    store_address: '',
    region: '',
    postal_code: '',
    latitude: null,
    longitude: null,
    contact_phone: '',
    contact_email: '',
    notification_email: '',
  })
  const [busy, setBusy] = useState(false)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const refreshInFlight = useRef(null)
  const active = useRef(false)
  const lastRefreshAt = useRef(0)
  const refreshTimer = useRef(null)

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return refreshInFlight.current
    lastRefreshAt.current = Date.now()
    const request = (async () => {
      try {
        const currentSettings = await apiRequest('/api/storefront/settings')
        if (active.current) {
          setSettings(currentSettings)
          setSettingsLoaded(true)
          setError('')
        }
      } catch (cause) {
        if (active.current) setError(cause.message)
        throw cause
      } finally {
      }
    })()
    refreshInFlight.current = request
    try {
      await request
    } finally {
      if (refreshInFlight.current === request) refreshInFlight.current = null
    }
  }, [])

  useEffect(() => {
    active.current = true
    void refresh().catch((cause) => { if (active.current) setError(cause.message) })

    function scheduleRefresh() {
      refreshTimer.current = window.setTimeout(async () => {
        if (!active.current) return
        if (document.visibilityState === 'visible') {
          try {
            await refresh()
          } catch (cause) {
            if (active.current) setError(cause.message)
          }
        }
        scheduleRefresh()
      }, inboxRefreshIntervalMs)
    }

    function refreshWhenActive() {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefreshAt.current < 10_000) return
      void refresh().catch((cause) => { if (active.current) setError(cause.message) })
    }

    scheduleRefresh()
    window.addEventListener('focus', refreshWhenActive)
    document.addEventListener('visibilitychange', refreshWhenActive)
    return () => {
      active.current = false
      window.clearTimeout(refreshTimer.current)
      window.removeEventListener('focus', refreshWhenActive)
      document.removeEventListener('visibilitychange', refreshWhenActive)
    }
  }, [refresh])

  function captureShopCoordinates() {
    setBusy(true)
    setError('')
    void getCurrentPosition({ enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 })
      .then((position) => {
        setSettings((current) => ({
          ...current,
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
        }))
        setMessage(t('Shop coordinates filled in. Save the profile to publish nearby search.'))
        setBusy(false)
      })
      .catch((cause) => {
        setBusy(false)
        setError(isLocationPermissionDenied(cause)
          ? t('Location permission was denied. Enter the shop coordinates manually.')
          : cause instanceof Error && cause.message.includes('not supported')
            ? t('Location access is not supported by this browser. Enter the coordinates manually.')
            : t('Could not get the shop location. Try again or enter the coordinates manually.'))
      })
  }

  async function saveSettings(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const saved = await apiRequest('/api/storefront/settings', {
        method: 'PUT',
        body: {
          enabled: form.get('enabled') === 'on',
          store_name: form.get('store_name'),
          store_address: form.get('store_address'),
          region: form.get('region'),
          postal_code: form.get('postal_code'),
          latitude: form.get('latitude') ? Number(form.get('latitude')) : null,
          longitude: form.get('longitude') ? Number(form.get('longitude')) : null,
          contact_phone: form.get('contact_phone'),
          contact_email: form.get('contact_email'),
          notification_email: form.get('notification_email') || null,
        },
      })
      setSettings(saved)
      setSettingsLoaded(true)
      setMessage(t('Public storefront settings saved.'))
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="storefront-admin storefront-profile">
    <div className="storefront-admin-heading">
      <div>
        <p className="storefront-eyebrow">{t('STORE PROFILE')}</p>
        <h2>{t('Profile')}</h2>
        <a className="storefront-button secondary" href="/shop" target="_blank" rel="noreferrer">{t('Preview customer store')}</a>
      </div>
    </div>
    {error && <p className="storefront-alert error" role="alert">{error}</p>}
    {message && <p className="storefront-alert" role="status">{message}</p>}
    {settingsLoaded ? <form className="storefront-admin-settings" onSubmit={saveSettings}>
      <label>{t('Shop name')}<input name="store_name" required maxLength="120" defaultValue={settings.store_name} key={`store-name-${settings.store_name}`} /></label>
      <label>{t('Full shop address')}<input name="store_address" required minLength="8" maxLength="600" defaultValue={settings.store_address} key={`store-address-${settings.store_address}`} /></label>
      <label>{t('City or locality')}<input name="region" required minLength="2" maxLength="120" defaultValue={settings.region} key={`region-${settings.region}`} placeholder={t('e.g. Hyderabad')} /></label>
      <label>{t('Shop PIN code')}<input name="postal_code" inputMode="numeric" pattern="[1-9][0-9]{5}" minLength="6" maxLength="6" required defaultValue={settings.postal_code} key={`postal-code-${settings.postal_code}`} /></label>
      <div className="storefront-coordinate-fields">
        <label>{t('Shop latitude')}<input name="latitude" type="number" min="-90" max="90" step="any" defaultValue={settings.latitude ?? ''} key={`latitude-${settings.latitude}`} placeholder={t('e.g. 17.3850')} /></label>
        <label>{t('Shop longitude')}<input name="longitude" type="number" min="-180" max="180" step="any" defaultValue={settings.longitude ?? ''} key={`longitude-${settings.longitude}`} placeholder={t('e.g. 78.4867')} /></label>
        <button type="button" className="storefront-button secondary" onClick={captureShopCoordinates} disabled={busy}>{t('Use this device’s location')}</button>
        <small>{t('Optional but required for map and 25 km discovery. If this storefront is enabled, these exact coordinates appear as a public map pin; use the shop entrance, not a private residence.')}</small>
      </div>
      <label>{t('Customer contact phone')}<input name="contact_phone" type="tel" required minLength="7" maxLength="32" defaultValue={settings.contact_phone} key={`contact-phone-${settings.contact_phone}`} /></label>
      <label>{t('Customer contact email')}<input name="contact_email" type="email" required maxLength="254" defaultValue={settings.contact_email} key={`contact-email-${settings.contact_email}`} /></label>
      <label className="storefront-consent"><input name="enabled" type="checkbox" defaultChecked={settings.enabled} key={`enabled-${settings.enabled}`} /><span>{t('Enable this store in the public customer catalog')}</span></label>
      <label>{t('Order notification email')}<input name="notification_email" type="email" maxLength="254" defaultValue={settings.notification_email || ''} key={`email-${settings.notification_email || ''}`} placeholder="orders@your-store.example" /></label>
      <small>{t('When enabled, customers can see your shop name, address, and contact details. New requests appear in the owner dashboard. Development defaults to local-only delivery; production can send a minimal email alert when SendGrid is configured. SMS and remote push are not configured.')}</small>
      <button className="storefront-button" disabled={busy}>{offlineDemo ? busy ? t('Saving mock profile…') : t('Save mock profile') : busy ? t('Saving…') : t('Save shop profile')}</button>
    </form> : <p className="storefront-profile-loading" role="status">{t('Loading store profile…')}</p>}
    <ClinicVerificationApplication />
  </section>
}

export function StorefrontAdmin() {
  const { t } = useLocalization()
  const offlineDemo = isLocalDemoMode()
  const [syntheticTestMode, setSyntheticTestMode] = useState(false)
  const [orders, setOrders] = useState([])
  const [busy, setBusy] = useState(false)
  const [manualRefreshing, setManualRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [orderScreenshots, setOrderScreenshots] = useState({})
  const [prescriptionPhotos, setPrescriptionPhotos] = useState({})
  const [prescriptionAudits, setPrescriptionAudits] = useState({})
  const [editingPrescriptionOrderId, setEditingPrescriptionOrderId] = useState(null)
  const [prescriptionQueue, setPrescriptionQueue] = useState([])
  const [prescriptionFeatureState, setPrescriptionFeatureState] = useState('checking')
  const [orderFilter, setOrderFilter] = useState('all')
  const [orderSearch, setOrderSearch] = useState('')
  const [orderSort, setOrderSort] = useState('attention')
  const [replyTemplateId, setReplyTemplateId] = useState('received')
  const [orderNow, setOrderNow] = useState(Date.now)
  const knownOrderIds = useRef(null)
  const pollingOrders = useRef(false)
  const orderPollTimer = useRef(null)
  const refreshInFlight = useRef(null)
  const refreshRef = useRef(null)
  const lastRefreshAt = useRef(0)

  const updateOrders = useCallback((currentOrders) => {
    setOrderNow(Date.now())
    const currentIds = new Set(currentOrders.map((order) => order.id))
    if (knownOrderIds.current) {
      const newRequests = currentOrders.filter((order) => !knownOrderIds.current.has(order.id))
      if (newRequests.length) {
        setMessage(`${newRequests.length} new customer order request${newRequests.length === 1 ? '' : 's'} received.`)
      }
    }
    knownOrderIds.current = currentIds
    setOrders(currentOrders)
  }, [])

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return refreshInFlight.current
    lastRefreshAt.current = Date.now()
    const request = (async () => {
      try {
        const currentOrders = await apiRequest('/api/orders')
        updateOrders(currentOrders)
      } catch (cause) {
        setError(cause.message)
        throw cause
      }
    })()
    refreshInFlight.current = request
    try {
      await request
    } finally {
      if (refreshInFlight.current === request) refreshInFlight.current = null
    }
  }, [updateOrders])

  async function refreshInboxManually() {
    setManualRefreshing(true)
    try {
      await refresh()
    } catch (cause) {
      setError(cause.message)
    } finally {
      setManualRefreshing(false)
    }
  }

  async function updateMockDelivery(order, action) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (!offlineDemo || order.mock_only !== true) {
        throw new Error(t('Mock delivery is available only for synthetic local-demo orders.'))
      }
      if (action === 'create') {
        await apiRequest('/api/store/provider-workflows', {
          method: 'POST',
          body: {
            kind: 'delivery_tracking',
            provider: localDemoProviderNames.delivery_tracking,
            payload: { order_id: order.id, fulfillment: 'simulation_only' },
          },
        })
      } else {
        const workflowId = order.mock_delivery?.workflow_id
        const currentIndex = mockDeliveryStatusSequence.indexOf(order.mock_delivery?.status)
        const nextStatus = mockDeliveryStatusSequence[currentIndex + 1]
        if (!workflowId || currentIndex < 0 || !nextStatus) {
          throw new Error(t('This mock delivery cannot be advanced further.'))
        }
        await apiRequest(`/api/store/provider-workflows/${encodeURIComponent(workflowId)}`, {
          method: 'PATCH',
          body: { status: nextStatus },
        })
      }
      await refresh()
      setMessage(action === 'create'
        ? t('Mock delivery started for this order. No courier was contacted.')
        : t('Mock delivery status advanced. No courier was contacted.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Mock delivery could not be updated.'))
    } finally {
      setBusy(false)
    }
  }

  async function updateMockPaymentWorkflow(order, action) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (!offlineDemo || order.mock_only !== true || order.status !== 'confirmed' || !order.bill) {
        throw new Error(t('Mock payment transitions are available only for confirmed local-demo orders.'))
      }
      const workflows = await apiRequest('/api/store/provider-workflows')
      const workflow = workflows.find((item) =>
        item.kind === 'payment_request' && Number(item.payload?.order_id) === Number(order.id))
      if (!workflow) {
        throw new Error(t('The customer has not created a mock payment request for this order yet.'))
      }

      let nextStatus
      if (action === 'advance') {
        if (order.payment_status !== 'PENDING_MOCK' || workflow.status !== 'checkout_created_mock') {
          throw new Error(t('This mock payment is not waiting for a test result.'))
        }
        nextStatus = workflow.payload?.outcome === 'failure' ? 'payment_failed_mock' : 'payment_succeeded_mock'
      } else if (action === 'refund') {
        if (order.payment_status !== 'PAID_MOCK' || workflow.status !== 'payment_succeeded_mock') {
          throw new Error(t('A mock refund can be recorded only after the mock payment succeeds.'))
        }
        nextStatus = 'refund_issued_mock'
      } else {
        throw new Error(t('Choose a supported mock payment action.'))
      }

      await apiRequest(`/api/store/provider-workflows/${encodeURIComponent(workflow.id)}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      })
      await refresh()
      setMessage(action === 'refund'
        ? t('Mock refund recorded. No funds moved.')
        : nextStatus === 'payment_failed_mock'
          ? t('Mock payment failure recorded. No payment was attempted.')
          : t('Mock payment success recorded. No payment was attempted.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Mock payment could not be updated.'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])

  useEffect(() => {
    let active = true
    lastRefreshAt.current = Date.now()
    apiRequest('/api/orders').then((currentOrders) => {
      if (!active) return
      updateOrders(currentOrders)
    }).catch((cause) => { if (active) setError(cause.message) })
    return () => { active = false }
  }, [updateOrders])

  useEffect(() => {
    void loadPrescriptionQueue()
  }, [])

  useEffect(() => {
    pollingOrders.current = true
    async function pollOrders() {
      if (!pollingOrders.current) return
      try {
        if (document.visibilityState === 'visible') await refreshRef.current?.()
      } catch (cause) {
        if (pollingOrders.current) setError(cause.message)
      } finally {
        if (pollingOrders.current) orderPollTimer.current = window.setTimeout(pollOrders, inboxRefreshIntervalMs)
      }
    }
    const refreshWhenActive = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefreshAt.current < 10_000) return
      void refreshRef.current?.().catch((cause) => {
        if (pollingOrders.current) setError(cause.message)
      })
    }
    orderPollTimer.current = window.setTimeout(pollOrders, inboxRefreshIntervalMs)
    window.addEventListener('focus', refreshWhenActive)
    document.addEventListener('visibilitychange', refreshWhenActive)
    return () => {
      pollingOrders.current = false
      window.clearTimeout(orderPollTimer.current)
      window.removeEventListener('focus', refreshWhenActive)
      document.removeEventListener('visibilitychange', refreshWhenActive)
    }
  }, [])

  async function updateOrder(order, status, formData = null) {
    setBusy(true)
    setError('')
    try {
      const body = { status }
      if (status === 'confirmed' && formData) {
        const items = order.sourcing_medicine_name
          ? [{ name: order.sourcing_medicine_name, quantity: order.sourcing_quantity }]
          : order.items.map((item) => ({ name: item.name, quantity: item.quantity }))
        body.bill_lines = items.map((item, index) => ({
          ...item,
          unit_price: formData.get(`unit_price_${index}`),
        }))
        body.delivery_fee = formData.get('delivery_fee')
        body.tax_amount = formData.get('tax_amount')
        body.payment_details = formData.get('payment_details')
        body.pharmacist_review_completed = formData.get('pharmacist_review_completed') === 'on'
      }
      await apiRequest(`/api/orders/${order.id}`, { method: 'PATCH', body })
      await refresh()
      setMessage(`Order #${order.id} updated to ${status}.`)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function toggleOrderScreenshot(order) {
    if (orderScreenshots[order.id]) {
      setOrderScreenshots((current) => {
        const next = { ...current }
        delete next[order.id]
        return next
      })
      return
    }
    setError('')
    try {
      const result = await apiRequest(`/api/orders/${order.id}/screenshot`)
      setOrderScreenshots((current) => ({ ...current, [order.id]: result.screenshot_data }))
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function togglePrescriptionPhoto(order) {
    if (prescriptionPhotos[order.id]) {
      setPrescriptionPhotos((current) => {
        const next = { ...current }
        delete next[order.id]
        return next
      })
      return
    }
    setError('')
    try {
      const result = await apiRequest(`/api/orders/${order.id}/prescription`)
      setPrescriptionPhotos((current) => ({ ...current, [order.id]: result }))
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function togglePrescriptionAudit(order) {
    if (prescriptionAudits[order.id]) {
      setPrescriptionAudits((current) => {
        const next = { ...current }
        delete next[order.id]
        return next
      })
      return
    }
    setError('')
    try {
      const events = await apiRequest(`/api/orders/${order.id}/prescription-audit`)
      setPrescriptionAudits((current) => ({ ...current, [order.id]: events }))
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function loadPrescriptionQueue() {
    setError('')
    setPrescriptionFeatureState('checking')
    try {
      const { features, syntheticTestMode: isSyntheticTestMode } = await loadFeatureSettings()
      setSyntheticTestMode(isSyntheticTestMode)
      if (!features.prescription_scan) {
        setPrescriptionQueue([])
        setPrescriptionFeatureState('disabled')
        return
      }
      setPrescriptionQueue(await apiRequest('/api/prescription-reviews'))
      setPrescriptionFeatureState('enabled')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load prescription review settings.')
      setPrescriptionQueue([])
      setPrescriptionFeatureState('error')
    }
  }

  async function decidePrescriptionReview(scanId, decision) {
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/api/prescription-reviews/${scanId}`, {
        method: 'PATCH',
        body: { decision },
      })
      const simulatedStatus = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'edited'
      setMessage(`Synthetic review simulation saved as ${simulatedStatus}. No pharmacist credential was verified, and this action does not authorize dispensing.`)
      await loadPrescriptionQueue()
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Prescription decision could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  async function savePrescriptionOrderEdit(order, event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const items = order.items.flatMap((item) => {
      const quantity = Number(formData.get(`quantity_${item.medicine_id}`))
      return quantity > 0 ? [{ medicine_id: item.medicine_id, quantity }] : []
    })
    if (!items.length) {
      setError('Keep at least one matched medicine in the pharmacist review.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/api/orders/${order.id}/prescription-items`, {
        method: 'PUT',
        body: { items },
      })
      setEditingPrescriptionOrderId(null)
      await refresh()
      setMessage(`Prescription items for request #${order.id} were updated.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Prescription items could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  const agingThresholdMs = 24 * 60 * 60 * 1000
  const openOrderStatuses = new Set(['requested', 'reviewing'])
  const getOrderTimestamp = (order) => {
    const timestamp = Date.parse(order.created_at || '')
    return Number.isFinite(timestamp) ? timestamp : null
  }
  const needsActionOrders = orders.filter((order) => openOrderStatuses.has(order.status))
  const pharmacistReviewOrders = needsActionOrders.filter((order) => order.requires_pharmacist_review)
  const agingOrders = needsActionOrders.filter((order) => {
    const timestamp = getOrderTimestamp(order)
    return timestamp !== null && orderNow - timestamp >= agingThresholdMs
  })
  const orderFilters = [
    { value: 'all', label: t('All requests') },
    { value: 'open', label: t('Needs action') },
    { value: 'pharmacist', label: t('Pharmacist review') },
    { value: 'aging', label: t('Open 24+ hours') },
    { value: 'requested', label: t('Requested') },
    { value: 'reviewing', label: t('In review') },
    { value: 'confirmed', label: t('Confirmed') },
    { value: 'completed', label: t('Completed') },
    { value: 'declined', label: t('Declined') },
  ]
  const replyTemplates = [
    {
      id: 'received',
      label: t('Request received'),
      text: t('We have received your request. It is not confirmed yet; our pharmacy team will check current availability and the final details, then update you.'),
    },
    {
      id: 'reviewing',
      label: t('Review in progress'),
      text: t('Our pharmacy team is reviewing your request. Availability and final details are not confirmed yet. We will update you when the review is complete.'),
    },
    {
      id: 'pharmacist',
      label: t('Pharmacist review pending'),
      text: t('A responsible pharmacist must review this request before the pharmacy can confirm it. We will share an update after that review.'),
    },
  ]
  const activeReplyTemplate = replyTemplates.find((template) => template.id === replyTemplateId) || replyTemplates[0]
  const normalizedOrderSearch = orderSearch.trim().toLowerCase()
  const matchingOrders = orders.filter((order) => {
    const matchesFilter = orderFilter === 'all'
      || (orderFilter === 'open' && openOrderStatuses.has(order.status))
      || (orderFilter === 'pharmacist' && openOrderStatuses.has(order.status) && order.requires_pharmacist_review)
      || (orderFilter === 'aging' && agingOrders.some((agingOrder) => agingOrder.id === order.id))
      || order.status === orderFilter
    if (!matchesFilter) return false
    if (!normalizedOrderSearch) return true
    const itemNames = [
      order.sourcing_medicine_name,
      ...(Array.isArray(order.items) ? order.items.map((item) => item.name) : []),
    ].filter(Boolean)
    return [`#${order.id}`, String(order.id), ...itemNames].join(' ').toLowerCase().includes(normalizedOrderSearch)
  })
  const sortedOrders = matchingOrders.slice().sort((left, right) => {
    const leftTime = getOrderTimestamp(left)
    const rightTime = getOrderTimestamp(right)
    if (orderSort === 'attention') {
      const actionOrder = Number(!openOrderStatuses.has(left.status)) - Number(!openOrderStatuses.has(right.status))
      if (actionOrder) return actionOrder
      const ageOrder = Number(rightTime !== null && orderNow - rightTime >= agingThresholdMs) - Number(leftTime !== null && orderNow - leftTime >= agingThresholdMs)
      if (ageOrder) return ageOrder
    }
    if (leftTime === null) return rightTime === null ? 0 : 1
    if (rightTime === null) return -1
    return orderSort === 'oldest' || orderSort === 'attention' ? leftTime - rightTime : rightTime - leftTime
  })

  async function copyReplyTemplate() {
    setError('')
    if (!navigator.clipboard?.writeText) {
      setError('Clipboard access is unavailable in this browser. You can select and copy the template text manually.')
      return
    }
    try {
      await navigator.clipboard.writeText(activeReplyTemplate.text)
      setMessage('Template copied. Review it before sharing; no message was sent.')
    } catch (cause) {
      setError(cause instanceof Error ? `Could not copy the template: ${cause.message}` : 'Could not copy the template. Select and copy the text manually.')
    }
  }

  return <section className="storefront-admin">
    <div className="storefront-admin-heading"><div><p className="storefront-eyebrow">{t('OWNER ONLY')}</p><h2>{t('Online order requests')}</h2><p>{t('Catalog visibility is controlled per medicine in Inventory. Online requests never charge a customer or reserve stock. This inbox refreshes every 5 minutes and when you return to this page.')}</p><a className="storefront-button secondary" href="/shop" target="_blank" rel="noreferrer">{t('Preview customer store')}</a></div><button type="button" className="storefront-button secondary storefront-refresh-button" onClick={() => void refreshInboxManually()} disabled={manualRefreshing} aria-busy={manualRefreshing}><svg className={manualRefreshing ? 'storefront-refresh-icon is-spinning' : 'storefront-refresh-icon'} aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.9-3L3 11M3 4v7h7M4 13a8 8 0 0 0 14.9 3L21 13m0 7v-7h-7" /></svg><span>{manualRefreshing ? t('Please wait…') : t('Refresh inbox')}</span></button></div>
    {error && <p className="storefront-alert error" role="alert">{error}</p>}
    {message && <p className="storefront-alert" role="status">{message}</p>}
    <section className="storefront-order-desk" aria-labelledby="storefront-order-desk-title">
      <div className="storefront-order-desk-heading">
        <div><p className="storefront-eyebrow">{t('LOCAL-ONLY ORDER INSIGHTS')}</p><h3 id="storefront-order-desk-title">{t('Smart order desk')}</h3><p>{t('Queue summaries and filters run in this browser using order status and timestamps. No order data is sent to an AI service, and these tools do not make pharmacist or fulfillment decisions.')}</p></div>
        <span className="storefront-local-only-badge">{t('No AI requests')}</span>
      </div>
      <div className="storefront-order-metrics">
        <button type="button" className={`storefront-order-metric ${orderFilter === 'open' ? 'is-active' : ''}`} aria-pressed={orderFilter === 'open'} onClick={() => setOrderFilter(orderFilter === 'open' ? 'all' : 'open')}>
          <span>{t('Needs action')}</span><strong>{needsActionOrders.length}</strong><small>{t('Requested or in review')}</small>
        </button>
        <button type="button" className={`storefront-order-metric ${orderFilter === 'pharmacist' ? 'is-active' : ''}`} aria-pressed={orderFilter === 'pharmacist'} onClick={() => setOrderFilter(orderFilter === 'pharmacist' ? 'all' : 'pharmacist')}>
          <span>{syntheticTestMode ? t('Review simulation') : t('Pharmacist review')}</span><strong>{pharmacistReviewOrders.length}</strong><small>{t('Still awaiting review')}</small>
        </button>
        <button type="button" className={`storefront-order-metric ${orderFilter === 'aging' ? 'is-active' : ''}`} aria-pressed={orderFilter === 'aging'} onClick={() => setOrderFilter(orderFilter === 'aging' ? 'all' : 'aging')}>
          <span>{t('Open 24+ hours')}</span><strong>{agingOrders.length}</strong><small>{t('Based on request time')}</small>
        </button>
      </div>
      <p className="storefront-order-desk-summary">
        {needsActionOrders.length
          ? syntheticTestMode
            ? `${needsActionOrders.length} synthetic request${needsActionOrders.length === 1 ? ' needs' : 's need'} test follow-up. Review and completion actions are simulations only.`
            : `${needsActionOrders.length} request${needsActionOrders.length === 1 ? ' needs' : 's need'} store follow-up. ${pharmacistReviewOrders.length} ${pharmacistReviewOrders.length === 1 ? 'requires' : 'require'} responsible pharmacist review before confirmation.`
          : 'No requests are currently waiting for store action.'}
        {agingOrders.length > 0 && ` ${agingOrders.length} open request${agingOrders.length === 1 ? ' is' : 's are'} more than 24 hours old.`}
      </p>
      <div className="storefront-order-tools">
        <label>{t('Search requests')}
          <div className="storefront-inline-voice-field">
            <input type="search" list="storefront-order-search-suggestions" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} aria-label={t('Search requests by request ID or medicine name')} placeholder={t('Request # or medicine name')} />
            <datalist id="storefront-order-search-suggestions">{[...new Set(orders.flatMap((order) => [order.id, order.sourcing_medicine_name, ...(order.items || []).map((item) => item.name)].filter(Boolean)))].slice(0, 100).map((suggestion) => <option value={suggestion} key={suggestion} />)}</datalist>
          </div>
          <small>{t('Search stays local and checks request IDs and listed medicine names only.')}</small>
        </label>
        <label>{t('Filter by status')}
          <select value={orderFilter} onChange={(event) => setOrderFilter(event.target.value)}>{orderFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}</select>
        </label>
        <label>{t('Sort requests')}
          <select value={orderSort} onChange={(event) => setOrderSort(event.target.value)}>
            <option value="attention">{t('Open and older first')}</option>
            <option value="newest">{t('Newest first')}</option>
            <option value="oldest">{t('Oldest first')}</option>
          </select>
        </label>
      </div>
      <div className="storefront-order-template">
        <div><h4>{t('Response templates')}</h4><p>{t('Static drafts only. They are not AI-generated or sent automatically; review before sharing.')}</p></div>
        <div className="storefront-order-template-controls">
          <select aria-label={t('Choose a response template')} value={replyTemplateId} onChange={(event) => setReplyTemplateId(event.target.value)}>{replyTemplates.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}</select>
          <button type="button" className="storefront-button secondary" onClick={() => void copyReplyTemplate()}>{t('Copy template')}</button>
        </div>
        <p className="storefront-order-template-preview">{activeReplyTemplate.text}</p>
      </div>
    </section>
    <section className="storefront-prescription-queue" aria-labelledby="prescription-queue-title">
      <div className="storefront-admin-heading">
        <div><p className="storefront-eyebrow">SYNTHETIC PRESCRIPTION TEST · NOT CLINICAL REVIEW</p><h3 id="prescription-queue-title">Prescription review simulation</h3><p>{offlineDemo ? 'Synthetic review records only. No prescription image is uploaded, extracted, or clinically reviewed.' : 'Development and allowlisted staging only. Use synthetic records; uploaded test images are not clinically reviewed. Decisions below simulate workflow states and cannot authorize dispensing.'}</p></div>
        <button type="button" className="storefront-button secondary" onClick={() => void loadPrescriptionQueue()} disabled={busy}>Refresh queue</button>
      </div>
      {prescriptionFeatureState === 'checking' && <p role="status">Checking prescription review availability…</p>}
      {prescriptionFeatureState === 'disabled' && <div className="storefront-prescription-feature-status" role="status">
        <strong>Prescription review is turned off for this deployment.</strong>
        <p>This test-only workflow is disabled by default and must remain disabled in production. Enabling it in development or allowlisted synthetic staging does not provide pharmacist verification or authorize dispensing.</p>
      </div>}
      {prescriptionFeatureState === 'enabled' && !prescriptionQueue.length && <p>No prescriptions are waiting for review.</p>}
      {prescriptionQueue.map((item) => <article className="storefront-prescription-review-card" key={item.scan_id}>
        <div className="storefront-prescription-review-grid">
          <div className="storefront-prescription-review-photo">
            <strong>{offlineDemo ? 'Mock prescription record · No photo saved' : `Synthetic test image · Request #${item.order_id}`}</strong>
            {item.order_id && <button type="button" className="storefront-button secondary" onClick={() => void togglePrescriptionPhoto({ id: item.order_id })}>{prescriptionPhotos[item.order_id] ? 'Hide photo' : 'View photo beside extraction'}</button>}
            {item.order_id && prescriptionPhotos[item.order_id] && <img src={prescriptionPhotos[item.order_id].image_data} alt={`Prescription photo for request ${item.order_id}`} />}
          </div>
          <div className="storefront-prescription-extracted">
            <strong>Extracted medicines</strong>
            {item.extracted_medicines.length ? <table><thead><tr><th>Medicine</th><th>Strength</th><th>Qty</th><th>Confidence</th></tr></thead><tbody>{item.extracted_medicines.map((line, index) => <tr key={`${line.medicine || 'unknown'}-${index}`}><td>{line.medicine || 'Unclear'}</td><td>{line.strength || 'Unclear'}</td><td>{line.quantity ?? 'Unclear'}</td><td>{typeof line.confidence === 'number' ? `${Math.round(line.confidence * 100)}%` : 'No data'}</td></tr>)}</tbody></table> : <p>{offlineDemo ? 'No extraction fixture; no prescription image was uploaded or reviewed.' : 'No AI extraction. Review the original photo.'}</p>}
            <div className="storefront-prescription-flags">
              {item.stock_flags.map((flag, index) => <span key={`${flag.medicine}-${index}`} className={`storefront-feature-status ${flag.status === 'In stock' ? 'status-in-range' : ''}`}>{flag.status}: {flag.medicine}</span>)}
              {item.allergy_flags.map((flag, index) => <span key={`${flag.allergy}-${index}`} className="storefront-feature-status">Allergy review: {flag.allergy}</span>)}
              {item.interaction_flags.map((flag, index) => <span key={index} className="storefront-feature-status">Interaction: {flag.status}</span>)}
            </div>
          </div>
        </div>
        <div className="storefront-admin-actions">
          <button type="button" className="storefront-button" disabled={busy} onClick={() => void decidePrescriptionReview(item.scan_id, 'approve')}>Simulate approve</button>
          <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void decidePrescriptionReview(item.scan_id, 'edit')}>Simulate edit</button>
          <button type="button" className="storefront-button danger" disabled={busy} onClick={() => void decidePrescriptionReview(item.scan_id, 'reject')}>Simulate reject</button>
        </div>
      </article>)}
    </section>
    <h3>Order requests</h3>
    {orders.length > 0 && <p className="storefront-order-results">Showing {sortedOrders.length} of {orders.length} requests</p>}
    {!orders.length && <p>No order requests.</p>}
    {!!orders.length && !sortedOrders.length && <div className="storefront-empty storefront-order-empty"><h4>No matching requests</h4><p>Try a different search or reset the queue filters.</p><button type="button" className="storefront-button secondary" onClick={() => { setOrderFilter('all'); setOrderSearch(''); setOrderSort('attention') }}>Reset filters</button></div>}
    {sortedOrders.map((order) => {
      const timestamp = getOrderTimestamp(order)
      const ageMinutes = timestamp === null ? null : Math.max(0, Math.floor((orderNow - timestamp) / 60_000))
      const ageLabel = ageMinutes === null
        ? 'Request time unavailable'
        : ageMinutes < 1
          ? 'Received just now'
          : ageMinutes < 60
            ? `Received ${ageMinutes}m ago`
            : ageMinutes < 1_440
              ? `Received ${Math.floor(ageMinutes / 60)}h ago`
              : `Received ${Math.floor(ageMinutes / 1_440)}d ago`
      return <article className="storefront-admin-order" key={order.id}>
        <div className="storefront-admin-order-heading"><div><strong>Request #{order.id} · {order.customer_name}</strong><span>{order.customer_email} · {order.customer_phone}</span>{order.delivery_address && <span>{order.delivery_address}</span>}{getFulfillmentSummary(order) && <span>{getFulfillmentSummary(order)}</span>}<span>{new Date(order.created_at).toLocaleString('en-IN')} · {ageLabel}</span></div><span className={`storefront-status status-${order.status}`}>{order.status}</span></div>
        {order.sourcing_medicine_name ? <div><strong>Sourcing request: {order.sourcing_quantity} × {order.sourcing_medicine_name}</strong><div className="storefront-admin-screenshot"><button type="button" className="storefront-button secondary" onClick={() => void toggleOrderScreenshot(order)}>{orderScreenshots[order.id] ? 'Hide screenshot' : 'View customer screenshot'}</button>{orderScreenshots[order.id] && <><a href={orderScreenshots[order.id]} download={`sourcing-request-${order.id}-screenshot`}>Download customer screenshot</a><img src={orderScreenshots[order.id]} alt={`Customer web-search screenshot for ${order.sourcing_medicine_name}`} /></>}</div></div> : order.prescription_scan_id ? <div className="storefront-prescription-review">
          <ul>{order.items.map((item) => <li key={item.medicine_id}>{item.quantity} × {item.name} · <span className="tabular-nums">₹{item.unit_price}</span>{item.prescription_required ? ' · PRESCRIPTION REQUIRED' : ''}{item.storage_type === 'COLD_CHAIN' ? ' · INSULATED COLD-CHAIN PACK REQUIRED' : ''}{item.requested_days_supply === 90 ? ' · 90-DAY PACK REVIEW REQUESTED' : ''}{item.refill_reminder_days_before === 5 ? ' · 5-DAY REFILL REMINDER PREFERENCE' : ''}</li>)}</ul>
          <div className="storefront-prescription-owner-photo">
            <strong>Prescription · {order.prescription_review_status?.replaceAll('_', ' ')}</strong>
            {['submitted', 'in_review'].includes(order.prescription_review_status) && <button type="button" className="storefront-button secondary" onClick={() => void togglePrescriptionPhoto(order)}>{prescriptionPhotos[order.id] ? 'Hide prescription photo' : 'View prescription photo'}</button>}
            {prescriptionPhotos[order.id] && <><a href={prescriptionPhotos[order.id].image_data} download={`prescription-${order.id}.${prescriptionPhotos[order.id].media_type.split('/')[1] === 'jpeg' ? 'jpg' : prescriptionPhotos[order.id].media_type.split('/')[1]}`}>Download photo</a><img src={prescriptionPhotos[order.id].image_data} alt={`Customer prescription for order ${order.id}`} /></>}
            {['reviewed', 'rejected', 'expired', 'deleted'].includes(order.prescription_review_status) && <small>The original prescription image is no longer available.</small>}
            <button type="button" className="storefront-button secondary" onClick={() => void togglePrescriptionAudit(order)}>{prescriptionAudits[order.id] ? 'Hide audit log' : 'View audit log'}</button>
            {prescriptionAudits[order.id] && <ol className="storefront-prescription-audit">{prescriptionAudits[order.id].map((event, index) => <li key={`${event.event}-${event.created_at}-${index}`}><strong>{event.event.replaceAll('_', ' ')}</strong><span>{event.actor} · {new Date(event.created_at).toLocaleString('en-IN')}</span></li>)}</ol>}
          </div>
        </div> : <ul>{order.items.map((item) => <li key={item.medicine_id}>{item.quantity} × {item.name} · <span className="tabular-nums">₹{item.unit_price}</span>{item.prescription_required ? ' · PRESCRIPTION REQUIRED' : ''}{item.storage_type === 'COLD_CHAIN' ? ' · INSULATED COLD-CHAIN PACK REQUIRED' : ''}{item.requested_days_supply === 90 ? ' · 90-DAY PACK REVIEW REQUESTED' : ''}{item.refill_reminder_days_before === 5 ? ' · 5-DAY REFILL REMINDER PREFERENCE' : ''}</li>)}</ul>}
        {order.requires_pharmacist_review && <p className="prescription-note">A responsible pharmacist must review prescription requirements and eligibility for sale before confirming this request.</p>}
        {order.prescription_scan_id && order.status === 'reviewing' && ['submitted', 'in_review'].includes(order.prescription_review_status) && <div>
          {editingPrescriptionOrderId === order.id
            ? <form className="storefront-admin-bill-form" onSubmit={(event) => void savePrescriptionOrderEdit(order, event)}>
              <h4>Edit matched medicines and quantities</h4>
              {order.items.map((item) => <label key={item.medicine_id}>{item.name} · requested quantity<input name={`quantity_${item.medicine_id}`} type="number" min="0" max="20" required defaultValue={item.quantity} /></label>)}
              <button className="storefront-button" disabled={busy}>{busy ? 'Saving…' : 'Save prescription edits'}</button>
              <button type="button" className="storefront-button secondary" onClick={() => setEditingPrescriptionOrderId(null)}>Cancel edit</button>
            </form>
            : <button type="button" className="storefront-button secondary" onClick={() => setEditingPrescriptionOrderId(order.id)}>Edit matched items</button>}
        </div>}
        {order.bill && <div className="storefront-admin-bill"><strong>Bill total: ₹{order.bill.total}</strong><span>Payment instructions: {order.bill.payment_details}</span></div>}
        {offlineDemo && order.mock_only === true && order.status === 'confirmed' && order.bill && <section className="storefront-admin-mock-payment" aria-label={t('Order-linked mock payment and refund')}>
          <div>
            <p className="storefront-eyebrow">{t('LOCAL MOCK ONLY')}</p>
            <h4>{t('Payment and refund simulation')}</h4>
            <p>{t('Payment status')}: {String(order.payment_status || 'NOT_STARTED').replaceAll('_', ' ')}</p>
          </div>
          {order.payment_status === 'PENDING_MOCK' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void updateMockPaymentWorkflow(order, 'advance')}>
            {busy ? t('Updating…') : t('Record selected mock payment result')}
          </button>}
          {order.payment_status === 'PAID_MOCK' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void updateMockPaymentWorkflow(order, 'refund')}>
            {busy ? t('Updating…') : `${t('Simulate full refund')} · ₹${order.bill.total}`}
          </button>}
          {order.payment_status === 'FAILED_MOCK' && <span className="storefront-local-only-badge">{t('Mock payment failed; customer may retry')}</span>}
          {order.payment_status === 'REFUNDED_MOCK' && <span className="storefront-local-only-badge">{t('Full mock refund recorded')}</span>}
          {(!order.payment_status || order.payment_status === 'UNPAID') && <p>{t('The customer can start a mock payment from their order after granting payment consent.')}</p>}
          <small>{t('The customer-selected success or failure is recorded locally. No payment provider, credentials, money movement, or settlement is involved.')}</small>
        </section>}
        {offlineDemo && order.mock_only === true && order.status === 'confirmed' && order.bill && <section className="storefront-admin-mock-delivery" aria-label={t('Order-linked mock delivery')}>
          <div>
            <p className="storefront-eyebrow">{t('LOCAL MOCK ONLY')}</p>
            <h4>{t('Order-linked delivery simulation')}</h4>
            <p>{order.mock_delivery
              ? order.mock_delivery.status_label
              : t('Start a synthetic delivery timeline for this confirmed order.')}</p>
          </div>
          {order.mock_delivery?.mock_only === true && <ol>
            {order.mock_delivery.events.map((event, index) => <li key={`${event.status}-${event.created_at}-${index}`}>
              <strong>{event.label}</strong><small>{new Date(event.created_at).toLocaleString('en-IN')}</small>
            </li>)}
          </ol>}
          {order.mock_delivery?.status === 'delivered_mock'
            ? <span className="storefront-local-only-badge">{t('Simulation complete')}</span>
            : <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void updateMockDelivery(order, order.mock_delivery ? 'advance' : 'create')}>
              {busy ? t('Updating…') : order.mock_delivery ? t('Advance mock delivery') : t('Start mock delivery')}
            </button>}
          <small>{t('No courier booking, GPS, money movement, or real fulfillment occurs.')}</small>
        </section>}
        <div className="storefront-admin-actions">
          {order.status === 'requested' && <button className="storefront-button secondary" disabled={busy} onClick={() => void updateOrder(order, 'reviewing')}>Start review</button>}
          {['requested', 'reviewing', 'confirmed'].includes(order.status) && <button className="storefront-button danger" disabled={busy} onClick={() => void updateOrder(order, 'declined')}>Decline</button>}
          {order.status === 'confirmed' && <button className="storefront-button secondary" disabled={busy} onClick={() => void updateOrder(order, 'completed')}>{syntheticTestMode ? 'Simulate completion' : 'Mark completed'}</button>}
        </div>
        {order.status === 'reviewing' && <form className="storefront-admin-bill-form" onSubmit={(event) => { event.preventDefault(); void updateOrder(order, 'confirmed', new FormData(event.currentTarget)) }}>
          <h4>{syntheticTestMode ? 'Simulate request acceptance and test bill' : 'Accept request and issue electronic bill'}</h4>
          {(order.sourcing_medicine_name ? [{ name: order.sourcing_medicine_name, quantity: order.sourcing_quantity }] : order.items).map((item, index) => <label key={`${item.name}-${index}`}>{item.quantity} × {item.name} · final unit price<input name={`unit_price_${index}`} type="number" min="0.01" step="0.01" required defaultValue={order.sourcing_medicine_name ? '' : item.unit_price} /></label>)}
          <label>Delivery fee<input name="delivery_fee" type="number" min="0" step="0.01" defaultValue="0" required /></label>
          <label>Tax amount<input name="tax_amount" type="number" min="0" step="0.01" defaultValue="0" required /></label>
          <label>Payment details/instructions<textarea name="payment_details" required minLength="3" maxLength="1000" placeholder="Payment method and instructions for the customer" /></label>
          {order.requires_pharmacist_review && <label className="storefront-consent"><input name="pharmacist_review_completed" type="checkbox" required /><span>{syntheticTestMode ? 'Simulate pharmacist review for this synthetic test only. This does not verify credentials or authorize dispensing.' : 'I am the responsible pharmacist and have reviewed prescription requirements and eligibility for sale.'}</span></label>}
          <button className="storefront-button" disabled={busy}>{busy ? 'Issuing…' : syntheticTestMode ? 'Simulate acceptance & test bill' : 'Accept request & issue bill'}</button>
        </form>}
      </article>
    })}
  </section>
}

export function StorefrontChatInbox() {
  const { t } = useLocalization()
  const [threads, setThreads] = useState([])
  const [replies, setReplies] = useState({})
  const [selectedThreadId, setSelectedThreadId] = useState('')
  const [incomingAlert, setIncomingAlert] = useState(null)
  const [busy, setBusy] = useState(false)
  const [manualRefreshing, setManualRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [soundEnabled, setSoundEnabled] = useState(false)
  const timer = useRef(null)
  const active = useRef(false)
  const soundEnabledRef = useRef(false)
  const audioContextRef = useRef(null)
  const seenMessageIdsRef = useRef(new Set())
  const initialLoadRef = useRef(false)
  const refreshInFlight = useRef(null)
  const lastRefreshAt = useRef(0)

  function playIncomingMessageTone() {
    const context = audioContextRef.current
    if (!soundEnabledRef.current || !context || context.state !== 'running') return
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const start = context.currentTime
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(880, start)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.3)
  }

  async function enableSoundAlerts() {
    if (!window.AudioContext) {
      setError(t('This browser does not support sound alerts. Visual chat alerts will still appear.'))
      return
    }
    try {
      const context = audioContextRef.current || new window.AudioContext()
      audioContextRef.current = context
      await context.resume()
      if (context.state !== 'running') throw new Error(t('Sound alerts could not be enabled.'))
      soundEnabledRef.current = true
      setSoundEnabled(true)
      setError('')
      setMessage(t('Sound alerts enabled.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not enable sound alerts.'))
    }
  }

  function toggleSoundAlerts() {
    if (soundEnabledRef.current) {
      soundEnabledRef.current = false
      setSoundEnabled(false)
      setMessage(t('Sound alerts disabled.'))
      return
    }
    void enableSoundAlerts()
  }

  async function refresh() {
    if (refreshInFlight.current) return refreshInFlight.current
    lastRefreshAt.current = Date.now()
    const request = (async () => {
      try {
        const currentThreads = await apiRequest('/api/storefront/chat')
        if (active.current) {
          const currentMessageIds = new Set()
          const newCustomerMessages = []
          currentThreads.forEach((thread) => {
            thread.messages.forEach((item) => {
              const messageId = String(item.id)
              currentMessageIds.add(messageId)
              if (initialLoadRef.current && item.sender === 'customer' && !seenMessageIdsRef.current.has(messageId)) {
                newCustomerMessages.push({ threadId: thread.thread_id, messageId })
              }
            })
          })
          seenMessageIdsRef.current = currentMessageIds
          initialLoadRef.current = true
          setThreads(currentThreads)
          setError('')
          if (newCustomerMessages.length) {
            const newestMessage = newCustomerMessages[newCustomerMessages.length - 1]
            setIncomingAlert({ ...newestMessage, count: newCustomerMessages.length })
            playIncomingMessageTone()
          }
        }
        return true
      } catch (cause) {
        if (active.current) setError(cause.message)
        return false
      }
    })()
    refreshInFlight.current = request
    try {
      return await request
    } finally {
      if (refreshInFlight.current === request) refreshInFlight.current = null
    }
  }

  async function refreshInboxManually() {
    setManualRefreshing(true)
    try {
      await refresh()
    } finally {
      setManualRefreshing(false)
    }
  }

  useEffect(() => {
    active.current = true
    async function poll() {
      if (document.visibilityState === 'visible') await refresh()
      if (active.current) {
        timer.current = window.setTimeout(poll, inboxRefreshIntervalMs)
      }
    }
    const refreshWhenActive = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefreshAt.current >= 10_000) void refresh()
    }
    window.addEventListener('focus', refreshWhenActive)
    document.addEventListener('visibilitychange', refreshWhenActive)
    void poll()
    return () => {
      active.current = false
      window.clearTimeout(timer.current)
      window.removeEventListener('focus', refreshWhenActive)
      document.removeEventListener('visibilitychange', refreshWhenActive)
    }
  }, [])

  async function reply(event, thread) {
    event.preventDefault()
    const body = replies[thread.thread_id]?.trim()
    if (!body) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiRequest(`/api/storefront/chat/${encodeURIComponent(thread.thread_id)}`, { method: 'POST', body: { body } })
      setReplies((current) => ({ ...current, [thread.thread_id]: '' }))
      if (await refresh()) setMessage(t('Reply sent.'))
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  const selectedThread = threads.find((thread) => thread.thread_id === selectedThreadId)
  function openThread(threadId) {
    setSelectedThreadId(threadId)
    setIncomingAlert((current) => current?.threadId === threadId ? null : current)
  }
  function closeThread() {
    setSelectedThreadId('')
  }

  return <section className="storefront-admin storefront-chat-inbox">
    <div className="storefront-admin-heading"><div><p className="storefront-eyebrow">{t('CUSTOMER SUPPORT')}</p><h2>{t('Live customer chat')}</h2><p>{t('Automated replies cover public medicine availability and listed prices. Other conversations appear here for your team to answer. Inbox refreshes every 5 minutes and when you return to this page.')}</p></div><div className="storefront-chat-inbox-actions"><button type="button" className="storefront-button secondary" aria-pressed={soundEnabled} onClick={toggleSoundAlerts}>{soundEnabled ? t('Disable sound alerts') : t('Enable sound alerts')}</button><button type="button" className="storefront-button secondary storefront-refresh-button" onClick={() => void refreshInboxManually()} disabled={manualRefreshing} aria-busy={manualRefreshing}><svg className={manualRefreshing ? 'storefront-refresh-icon is-spinning' : 'storefront-refresh-icon'} aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.9-3L3 11M3 4v7h7M4 13a8 8 0 0 0 14.9 3L21 13m0 7v-7h-7" /></svg><span>{manualRefreshing ? t('Please wait…') : t('Refresh inbox')}</span></button></div></div>
    {error && <p className="storefront-alert error" role="alert">{error}</p>}
    {message && <p className="storefront-alert" role="status">{message}</p>}
    {incomingAlert && <div className="storefront-chat-incoming-alert" role="alert"><span>{t('{count} new customer {messageWord} received.').replace('{count}', incomingAlert.count).replace('{messageWord}', t(incomingAlert.count === 1 ? 'message' : 'messages'))}</span><button type="button" className="storefront-link" onClick={() => openThread(incomingAlert.threadId)}>{t('Open chat')}</button><button type="button" className="storefront-chat-alert-dismiss" aria-label={t('Dismiss chat alert')} onClick={() => setIncomingAlert(null)}>×</button></div>}
    {!threads.length && !error && <div className="storefront-empty"><h3>{t('No customer conversations yet')}</h3><p>{t('Customers can start a chat from your public store at')} <a href="/shop" target="_blank" rel="noreferrer">/shop</a>.</p></div>}
    {!!threads.length && <div className="storefront-chat-threads">{threads.map((thread) => {
      const latestMessage = thread.messages[0]
      return <article className="storefront-chat-thread" key={thread.thread_id}>
        <div><strong>{thread.customer_email}</strong><span>{t('Conversation · {count} messages').replace('{count}', thread.messages.length)}</span>{latestMessage && <p>{latestMessage.body}</p>}</div>
        <button type="button" className="storefront-button secondary" onClick={() => openThread(thread.thread_id)}>{t('Open chat')}</button>
      </article>
    })}</div>}
    {selectedThread && <section className="storefront-chat-window" role="dialog" aria-modal="false" aria-labelledby={`customer-chat-title-${selectedThread.thread_id}`}>
      <div className="storefront-chat-window-heading"><div><strong id={`customer-chat-title-${selectedThread.thread_id}`}>{selectedThread.customer_email}</strong><span>{t('Customer conversation')}</span></div><button type="button" aria-label={t('Close customer chat')} onClick={closeThread}>×</button></div>
      <div className="storefront-chat-list">{selectedThread.messages.slice().reverse().map((item) => <p className={item.sender === 'customer' ? 'from-customer' : item.sender === 'bot' ? 'from-bot' : ''} key={item.id}><strong>{t(item.sender === 'customer' ? 'Customer' : item.sender === 'bot' ? 'Store assistant' : 'Store')}:</strong> {item.body}<small>{new Date(item.created_at).toLocaleString('en-IN')}</small></p>)}</div>
      <form className="storefront-chat-form" onSubmit={(event) => void reply(event, selectedThread)}><input maxLength="1000" required value={replies[selectedThread.thread_id] || ''} onChange={(event) => setReplies((current) => ({ ...current, [selectedThread.thread_id]: event.target.value }))} placeholder={t('Reply about availability or store information')} aria-label={t('Reply to {customerEmail}').replace('{customerEmail}', selectedThread.customer_email)} /><button className="storefront-button" disabled={busy}>{busy ? t('Sending…') : t('Reply')}</button><button type="button" className="storefront-button secondary" onClick={closeThread}>{t('Cancel')}</button></form>
      <p className="storefront-chat-window-note">{t('Do not provide diagnosis, treatment, or prescription advice in chat.')}</p>
    </section>}
  </section>
}
