import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { onAuthStateChanged } from '@firebase/auth'
import { Bell, BellOff, Moon, Sun, Sunrise, Sunset, TrendingDown, Sparkles } from 'lucide-react'
import { pushAppView } from '../utils/platformNavigation'
import { publicApiRequest } from '../lib/api'
import { devAuthChangeEvent, getDevAuthUser } from '../lib/devAuth'
import { identityPlatformAuth } from '../lib/identityPlatform'
import { isLocalDemoBuild } from '../lib/localDemoMode'
import { KpiStatCard, StatusBadge } from '../components/ui/DashboardPrimitives'
import ModernSubTabs from '../components/ui/ModernSubTabs'
import VisionPillScanner from '../components/VisionPillScanner'
import InteractionChecker from '../components/InteractionChecker'
import ReadAloudButton from '../ReadAloudButton'
import { summarizePriceRange } from '../lib/catalogPriceComparison'
import './MedicineAwarenessHub.css'

const zones = [
  { id: 'salt', label: 'Generic salt & strength', explanation: 'The generic salt and strength identify the active ingredient and amount. The exact product name and pack must still be confirmed with the pharmacy.' },
  { id: 'schedule', label: 'Schedule H / H1 / X warnings', explanation: 'Red-line schedules indicate regulatory handling and prescription safeguards. This page does not identify a medicine as suitable or approve dispensing.' },
  { id: 'batch', label: 'Batch No. & expiry', explanation: 'Read batch and expiry fields as MM/YYYY. Confirm recall status and exact packaging with the pharmacy or the official CDSCO notice.' },
  { id: 'storage', label: 'Storage temperature symbols', explanation: 'Storage markings describe the stated pack instructions. Follow the pharmacist and the package label; do not infer a dosing or storage change from this page.' },
]

const timingSlots = [
  { label: 'Morning', Icon: Sunrise },
  { label: 'Afternoon', Icon: Sun },
  { label: 'Evening', Icon: Sunset },
  { label: 'Night', Icon: Moon },
]

const safetyCategories = ['Alcohol', 'Driving', 'Pregnancy', 'Kidney / liver']
const literacyCards = [
  {
    id: 'antibiotics',
    kind: 'Myth vs. Fact',
    myth: 'Myth: You should stop antibiotics when you feel better.',
    fact: 'Fact: Follow the pharmacist or prescriber instructions. Do not extend, shorten, or repeat a course without professional guidance.',
  },
  {
    id: 'self-medication',
    kind: 'Myth vs. Fact',
    myth: 'Myth: Leftover medicines are safe to take for a similar symptom.',
    fact: 'Fact: Do not self-medicate or reuse leftover prescription medicine. Confirm the exact product and need with a pharmacist or clinician.',
  },
  {
    id: 'disposal',
    kind: 'Safe Disposal',
    myth: 'Expired or unused medicines should never be flushed or scattered.',
    fact: 'Use a pharmacy take-back or local hazardous-waste service where available. Keep medicines in their original packaging until handover.',
  },
]

const tabIds = ['price-salt-compare', '30-sec-guide', 'pill-identifier']
const legacyTabAliases = {
  decoder: '30-sec-guide',
  parity: 'price-salt-compare',
  literacy: '30-sec-guide',
  'search-guide': '30-sec-guide',
  'identify-pill-strip': 'pill-identifier',
  'interaction-check': 'pill-identifier',
}
const noReviewedUseSummary = 'The intended use depends on the exact medicine and is listed in its reviewed label. No reviewed label is selected here, so this guide does not state a treatment or recommend a product.'
const missingLabelSummary = 'No pharmacist-reviewed manufacturer label is available for this listing. Ask a pharmacist to explain its use and confirm the exact product.'

function tabFromUrl() {
  const requested = new URLSearchParams(window.location.search).get('tab')
  if (tabIds.includes(requested)) return requested
  return legacyTabAliases[requested] || '30-sec-guide'
}

function renderPriceComparison(result, alertEnabled, setAlertEnabled) {
  if (!result) return null
  const source = result.source_medicine
  const references = [...(result.alternatives || []), ...(result.jan_aushadhi || [])]
  if (!source && !references.length) {
    return <p role="status">{result.message || 'No exact matches were returned.'}</p>
  }
  const prices = [
    Number(source?.price),
    ...references.map((item) => Number(item.price_inr)),
  ].filter((price) => Number.isFinite(price) && price >= 0)
  const mrps = [
    Number(source?.mrp ?? source?.mrp_price),
    ...references.map((item) => Number(item.mrp ?? item.mrp_price)),
  ].filter((price) => Number.isFinite(price) && price >= 0)
  const range = summarizePriceRange(prices, mrps)
  const lowestRatio = range && range.highest > 0 ? (range.lowest / range.highest) * 100 : 0

  return (
    <div className="awareness-price-comparison">
      <div className="awareness-price-range" aria-label="Local medicine price range">
        <div className="awareness-price-range-labels">
          <span>Lowest local price <strong>₹{range ? range.lowest.toFixed(2) : '—'}</strong></span>
          <span>{range?.averageMrp ? 'Average MRP' : 'Average listed price'} <strong>₹{range ? (range.averageMrp ?? (prices.reduce((sum, price) => sum + price, 0) / prices.length)).toFixed(2) : '—'}</strong></span>
        </div>
        <div className="awareness-price-range-track">
          <span className="awareness-price-range-fill" style={{ width: `${Math.max(8, lowestRatio)}%` }} />
          <span className="awareness-price-range-low" style={{ left: `${Math.max(2, lowestRatio)}%` }}>Lowest</span>
        </div>
        {range?.averageMrp && <b className="awareness-savings-badge">Save up to {range.savingsPercent}%</b>}
      </div>

      <button
        type="button"
        className={`awareness-price-alert-toggle ${alertEnabled ? 'is-on' : ''}`}
        aria-pressed={alertEnabled}
        onClick={() => setAlertEnabled((enabled) => !enabled)}
      >
        {alertEnabled ? <Bell aria-hidden="true" size={18} /> : <BellOff aria-hidden="true" size={18} />}
        <span>{alertEnabled ? 'Stock / price alerts on' : 'Notify on Stock / Price Drop'}</span>
      </button>

      <div className="awareness-comparison-cards">
        {source && (
          <article className="awareness-comparison-card is-branded">
            <span>BRANDED REFERENCE</span>
            <h3>{source.name}</h3>
            <p>{source.strength || 'Strength not listed'} · {source.dosage_form || 'Form not listed'}</p>
            <strong>₹{source.price != null ? Number(source.price).toFixed(2) : 'Price not listed'}</strong>
            <small>{source.store_name || 'Public reference'}</small>
          </article>
        )}
        {references.map((item, index) => (
          <article className="awareness-comparison-card" key={`${item.medicine_id || item.name || 'reference'}-${index}`}>
            <span>EXACT-SALT GENERIC REFERENCE</span>
            <h3>{item.name || 'Jan Aushadhi reference'}</h3>
            <p>{item.strength || 'Strength not listed'} · {item.dosage_form || 'Form not listed'}</p>
            <strong>{item.price_inr != null ? `₹${Number(item.price_inr).toFixed(2)}` : 'Price not listed'}</strong>
            <small>{item.store_name || item.source || 'Public reference'}</small>
          </article>
        ))}
      </div>
      <p className="awareness-card-footnote"><TrendingDown aria-hidden="true" size={16} /> Exact matches do not establish bioequivalence or authorize substitution. Confirm every product and pack with a pharmacist.</p>
    </div>
  )
}

const AI_CREATIVE_SVG = (
  <svg className="awareness-ai-creative" viewBox="0 0 900 420" role="img" aria-label="Advanced AI medicine awareness illustration — neural network, capsule, and safety shield in MedVaidya brand teal">
    <defs>
      <linearGradient id="aiHeroGradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#0F766E" />
        <stop offset="50%" stopColor="#10B981" />
        <stop offset="100%" stopColor="#059669" />
      </linearGradient>
      <radialGradient id="aiGlowRadial" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
        <stop offset="100%" stopColor="#0F766E" stopOpacity="0" />
      </radialGradient>
      <filter id="aiNeonGlow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="12" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>
      <pattern id="circuitGrid" x="0" y="0" width="30" height="30" patternUnits="userSpaceOnUse">
        <path d="M30 0 L0 0 0 30" fill="none" stroke="rgba(16, 185, 129, 0.08)" strokeWidth="1" />
      </pattern>
    </defs>

    {/* Background circuit pattern */}
    <rect width="900" height="420" fill="url(#circuitGrid)" />
    <rect width="900" height="420" fill="url(#aiGlowRadial)" />

    {/* Neural network connections */}
    <g className="ai-neural-net" filter="url(#aiNeonGlow)">
      <line x1="60" y1="90" x2="170" y2="130" stroke="#10B981" strokeWidth="2.5" opacity="0.7" />
      <line x1="170" y1="130" x2="280" y2="100" stroke="#10B981" strokeWidth="2.5" opacity="0.7" />
      <line x1="280" y1="100" x2="390" y2="160" stroke="#10B981" strokeWidth="2.5" opacity="0.7" />
      <line x1="390" y1="160" x2="500" y2="130" stroke="#10B981" strokeWidth="2.5" opacity="0.7" />
      <line x1="500" y1="130" x2="610" y2="190" stroke="#10B981" strokeWidth="2.5" opacity="0.7" />
      <line x1="610" y1="190" x2="720" y2="150" stroke="#10B981" strokeWidth="2.5" opacity="0.7" />
      <line x1="720" y1="150" x2="830" y2="210" stroke="#10B981" strokeWidth="2.5" opacity="0.7" />
      <line x1="170" y1="130" x2="200" y2="260" stroke="#10B981" strokeWidth="2" opacity="0.5" />
      <line x1="500" y1="130" x2="530" y2="280" stroke="#10B981" strokeWidth="2" opacity="0.5" />
    </g>

    {/* Neural network nodes */}
    <g className="ai-nodes">
      <circle cx="60" cy="90" r="5" fill="#10B981" />
      <circle cx="170" cy="130" r="5" fill="#10B981" />
      <circle cx="280" cy="100" r="5" fill="#10B981" />
      <circle cx="390" cy="160" r="5" fill="#10B981" />
      <circle cx="500" cy="130" r="5" fill="#10B981" />
      <circle cx="610" cy="190" r="5" fill="#10B981" />
      <circle cx="720" cy="150" r="5" fill="#10B981" />
      <circle cx="830" cy="210" r="5" fill="#10B981" />
      <circle cx="200" cy="260" r="4" fill="#10B981" opacity="0.6" />
      <circle cx="530" cy="280" r="4" fill="#10B981" opacity="0.6" />
    </g>

    {/* Central medicine capsule with AI core */}
    <g transform="translate(450, 230)">
      <ellipse cx="0" cy="0" rx="130" ry="78" fill="none" stroke="url(#aiHeroGradient)" strokeWidth="4" filter="url(#aiNeonGlow)" />
      <ellipse cx="0" cy="0" rx="100" ry="58" fill="none" stroke="rgba(16, 185, 129, 0.35)" strokeWidth="2" />
      <path d="M-100 0 Q0 -45 100 0" fill="none" stroke="#10B981" strokeWidth="2" opacity="0.5" />
      <path d="M-100 0 Q0 45 100 0" fill="none" stroke="#10B981" strokeWidth="2" opacity="0.5" />
      <rect x="-10" y="-32" width="20" height="64" fill="#10B981" filter="url(#aiNeonGlow)" />
      <circle cx="0" cy="0" r="14" fill="#10B981" filter="url(#aiNeonGlow)" />
      <circle cx="0" cy="0" r="6" fill="#FFFFFF" />
      <text x="0" y="40" text-anchor="middle" fill="#0F766E" font-family="var(--font-clinical, system-ui, sans-serif)" font-size="16" font-weight="900" letter-spacing=".06em">MEDVAIDYA</text>
      <text x="0" y="62" text-anchor="middle" fill="#475569" font-family="var(--font-clinical, system-ui, sans-serif)" font-size="12" font-weight="700" letter-spacing=".08em">ADVANCED AI · MEDICINE LITERACY</text>
    </g>

    {/* Floating pill elements */}
    <g className="ai-pills">
      <ellipse cx="120" cy="100" rx="16" ry="9" fill="#F0FDFA" stroke="#10B981" strokeWidth="2" opacity="0.95" />
      <ellipse cx="780" cy="140" rx="16" ry="9" fill="#F0FDFA" stroke="#10B981" strokeWidth="2" opacity="0.95" />
      <ellipse cx="90" cy="300" rx="14" ry="8" fill="#F0FDFA" stroke="#10B981" strokeWidth="2" opacity="0.95" />
      <ellipse cx="810" cy="320" rx="14" ry="8" fill="#F0FDFA" stroke="#10B981" strokeWidth="2" opacity="0.95" />
      <ellipse cx="400" cy="340" rx="12" ry="7" fill="#F0FDFA" stroke="#10B981" strokeWidth="2" opacity="0.95" />
    </g>

    {/* Safety shield badge */}
    <g transform="translate(700, 300)">
      <path d="M0 -20 Q20 -10 0 10 Q-20 -10 0 -20 Z" fill="none" stroke="url(#aiHeroGradient)" strokeWidth="2.5" opacity="0.7" filter="url(#aiNeonGlow)" />
      <path d="M0 -14 L10 0 L0 14 Z" fill="#10B981" filter="url(#aiNeonGlow)" />
      <circle cx="0" cy="0" r="3" fill="#FFFFFF" />
    </g>

    {/* Sparkle accents */}
    <g className="ai-sparkles">
      <path d="M200 180 L205 185 L210 180 L205 175 Z" fill="#10B981" opacity="0.8" />
      <path d="M650 240 L655 245 L660 240 L655 235 Z" fill="#10B981" opacity="0.8" />
      <path d="M300 340 L305 345 L310 340 L305 335 Z" fill="#10B981" opacity="0.8" />
    </g>
  </svg>
)

export default function MedicineAwarenessHub() {
  const [activeZone, setActiveZone] = useState('salt')
  const [activeTab, setActiveTab] = useState(tabFromUrl)
  const [searchQuery, setSearchQuery] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [stockPriceAlert, setStockPriceAlert] = useState(false)
  const [customerAuthenticated, setCustomerAuthenticated] = useState(() => {
    const user = getDevAuthUser() || identityPlatformAuth?.currentUser
    return Boolean(user?.devRole === 'customer' || user?.emailVerified || user?.phoneNumber)
  })

  function selectTab(id) {
    setActiveTab(id)
    pushAppView({ tab: id, workspace: 'awareness' })
  }

  useEffect(() => {
    const sync = () => setActiveTab(tabFromUrl())
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  useEffect(() => {
    const syncDevUser = () => {
      const user = getDevAuthUser()
      setCustomerAuthenticated(Boolean(user?.devRole === 'customer' || identityPlatformAuth?.currentUser?.emailVerified || identityPlatformAuth?.currentUser?.phoneNumber))
    }
    window.addEventListener(devAuthChangeEvent, syncDevUser)
    const unsubscribe = identityPlatformAuth
      ? onAuthStateChanged(identityPlatformAuth, (user) => {
        setCustomerAuthenticated(Boolean(
          getDevAuthUser()?.devRole === 'customer'
          || user?.emailVerified
          || user?.phoneNumber
        ))
      })
      : undefined
    return () => {
      window.removeEventListener(devAuthChangeEvent, syncDevUser)
      unsubscribe?.()
    }
  }, [])

  async function exploreParity(event) {
    event.preventDefault()
    setError('')
    setResult(null)
    if (searchQuery.trim().length < 2) {
      setError('Enter at least 2 characters for a medicine name or generic salt.')
      return
    }
    setBusy(true)
    try {
      setResult(await publicApiRequest(`/api/catalog/generic-alternatives?q=${encodeURIComponent(searchQuery.trim())}`))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The public medicine guide is unavailable.')
    } finally {
      setBusy(false)
    }
  }

  const selectedZone = zones.find((zone) => zone.id === activeZone) || zones[0]
  const sourceMedicine = result?.source_medicine
  const labelInformation = sourceMedicine?.label_information
  const useSummary = labelInformation?.uses
    ? `${sourceMedicine.name}. Uses stated in the pharmacist-reviewed label: ${labelInformation.uses}. Confirm the exact product and strength with a pharmacist.`
    : sourceMedicine ? missingLabelSummary : noReviewedUseSummary
  const sideEffects = labelInformation?.side_effects

  return (
    <main className="awareness-hub">
      {/* Hero section with Advanced AI creative image */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="awareness-hero"
      >
        <div className="awareness-hero-inner">
          <div className="awareness-hero-text">
            <div className="awareness-hero-badge">
              <Sparkles size={14} aria-hidden="true" />
              <span>Advanced AI · Creative Medicine Intelligence</span>
            </div>
            <h1>Understand the medicine pack.</h1>
            <p className="awareness-hero-lead">Read printed information, compare exact salts and prices, and confirm every detail with a pharmacist before acting.</p>
            <div className="awareness-hero-meta">
              <span className="awareness-hero-chip">Informational only</span>
              <span className="awareness-hero-chip">DEMO ONLY — mock data</span>
            </div>
          </div>
          <div className="awareness-hero-visual">
            {AI_CREATIVE_SVG}
          </div>
        </div>
      </motion.section>

      <ModernSubTabs
        label="Medicine awareness sections"
        value={activeTab}
        onChange={selectTab}
        tabs={[
          { id: tabIds[0], label: 'Price & Salt Compare', controls: 'awareness-panel-price-salt-compare' },
          { id: tabIds[1], label: '30-Sec Medicine Guide', controls: 'awareness-panel-30-sec-guide' },
          { id: tabIds[2], label: 'Pill Identifier', controls: 'awareness-panel-pill-identifier' },
        ]}
      />

      <div
        id="awareness-panel-price-salt-compare"
        role="tabpanel"
        aria-label="Price & Salt Compare"
        tabIndex={0}
        hidden={activeTab !== 'price-salt-compare'}
      >
        <section className="awareness-price-compare" aria-labelledby="awareness-price-compare-title">
          <div className="awareness-price-compare-heading">
            <div>
              <span className="awareness-eyebrow">LOCAL EXACT-SALT EXPLORER</span>
              <h2 id="awareness-price-compare-title">Medicine price &amp; salt comparison</h2>
            </div>
            <StatusBadge status="emergency">Not a substitution recommendation</StatusBadge>
          </div>
          <form onSubmit={exploreParity} className="awareness-search-form awareness-price-search">
            <label>
              Branded medicine or generic salt
              <input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Enter medicine name or exact salt" />
            </label>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Comparing…' : 'Compare prices'}</button>
          </form>
          {error && <p className="awareness-error" role="alert">{error}</p>}
          {renderPriceComparison(result, stockPriceAlert, setStockPriceAlert)}
          {!result && !busy && <p className="awareness-card-footnote">Search a public listing to compare exact generic, strength, and dosage-form references. Product and pack details must be confirmed with a pharmacist.</p>}
        </section>
      </div>

      <div
        id="awareness-panel-30-sec-guide"
        role="tabpanel"
        aria-label="30-Sec Medicine Guide"
        tabIndex={0}
        hidden={activeTab !== '30-sec-guide'}
      >
        <section className="awareness-bento-grid" aria-label="30-second medicine literacy guide">
          <article className="awareness-bento-card">
            <span className="awareness-eyebrow">PHARMACIST-REVIEWED LABEL</span>
            <h2>What it treats</h2>
            <p className="awareness-card-intro">Search a public listing to read its reviewed label summary. The information is product-specific, not a recommendation for your symptoms.</p>
            <form onSubmit={exploreParity} className="awareness-search-form">
              <label>
                Medicine name or generic salt
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Enter at least 2 characters"
                />
              </label>
              <button type="submit" className="primary-button" disabled={busy}>
                {busy ? 'Searching…' : 'Search label'}
              </button>
            </form>
            {error && <p className="awareness-error" role="alert">{error}</p>}
            {sourceMedicine && (
              <div className="awareness-label-summary" aria-live="polite">
                <strong>{sourceMedicine.name}</strong>
                <span>{sourceMedicine.strength || 'Strength not listed'} · {sourceMedicine.dosage_form || 'Form not listed'}</span>
                {labelInformation
                  ? <>
                    <p>{labelInformation.uses}</p>
                    <small>Pharmacist-reviewed {labelInformation.reviewed_at.slice(0, 10)}. The app does not independently verify reviewer credentials or manufacturer authenticity.</small>
                    <a href={labelInformation.source_url} target="_blank" rel="noopener noreferrer">
                      Manufacturer insert: {labelInformation.source_title}
                    </a>
                  </>
                  : <p>{missingLabelSummary}</p>}
              </div>
            )}
            <ReadAloudButton text={useSummary} />
            <p className="awareness-card-footnote">
              {labelInformation
                ? 'This is label information, not personal medical advice. Confirm the exact product and strength with a pharmacist.'
                : sourceMedicine
                  ? 'This public listing has no pharmacist-reviewed label information yet.'
                  : 'Search a public listing to see whether pharmacist-reviewed label information is available.'}
            </p>
          </article>

          <article className="awareness-bento-card">
            <span className="awareness-eyebrow">FOLLOW THE EXACT PACK</span>
            <h2>Daily timing visual strip</h2>
            <div className="awareness-time-strip">
              {timingSlots.map(({ label, Icon }) => (
                <div className="awareness-time-slot" key={label}>
                  <Icon aria-hidden="true" size={22} strokeWidth={1.8} />
                  <strong>{label}</strong>
                  <span>Only if your label says so</span>
                </div>
              ))}
            </div>
            <div className="awareness-food-note">
              <strong>Before / after food</strong>
              <span>Check the exact pack or ask a pharmacist; this guide does not set timing.</span>
            </div>
          </article>

          <article className="awareness-bento-card">
            <span className="awareness-eyebrow">NOT A PERSONAL SAFETY CHECK</span>
            <h2>Quick safety badges</h2>
            <p className="awareness-card-intro">These items are not assessed unless the exact reviewed label provides the information.</p>
            <div className="awareness-safety-list">
              {safetyCategories.map((category) => (
                <div className="awareness-safety-row" key={category}>
                  <strong>{category}</strong>
                  <span className="awareness-safety-pill is-caution">Check label</span>
                </div>
              ))}
            </div>
            <div className="awareness-safety-legend" aria-label="Status color legend">
              <span className="is-safe">Safe as stated</span>
              <span className="is-caution">Caution</span>
              <span className="is-avoid">Avoid as stated</span>
            </div>
            {labelInformation?.precautions
              ? <p className="awareness-label-precautions"><strong>Precautions on the reviewed label:</strong> {labelInformation.precautions}</p>
              : <p className="awareness-card-footnote">No product-specific precaution text is available for this listing.</p>}
            <p className="awareness-card-footnote">Color meanings must come from the verified medicine label and a pharmacist, not from pill appearance or this guide.</p>
          </article>

          <article className="awareness-bento-card awareness-red-flag-card">
            <span className="awareness-eyebrow">GET URGENT HELP</span>
            <h2>Side effects &amp; red flags</h2>
            {sideEffects
              ? <p className="awareness-label-side-effects"><strong>Possible effects on the reviewed label:</strong> {sideEffects}</p>
              : <p className="awareness-card-intro">No product-specific side-effect list is available here. Check the manufacturer leaflet and ask a pharmacist.</p>}
            <p>For a severe reaction, difficulty breathing, collapse, or loss of consciousness, contact emergency services now.</p>
            <div className="awareness-sos-actions">
              <a href="tel:112" className="awareness-sos-link">Call 112</a>
              <a href="tel:108" className="awareness-sos-link">Call 108</a>
            </div>
          </article>
        </section>

        {result && (
          <section className="awareness-parity" aria-labelledby="awareness-parity-title">
            <div className="awareness-parity-heading">
              <div>
                <span className="awareness-eyebrow">EXACT MATCH EXPLORER</span>
                <h2 id="awareness-parity-title">Generic &amp; price references</h2>
              </div>
              <StatusBadge status="emergency">Not a substitution recommendation</StatusBadge>
            </div>
            <div className="awareness-parity-banner" role="note">
              Exact generic, strength, and dosage-form matches do not establish bioequivalence or authorize substitution. Confirm every product and pack with a pharmacist.
            </div>
            <div className="awareness-result-grid">
              {[...(result.alternatives || []), ...(result.jan_aushadhi || [])].map((item, index) => (
                <article key={`${item.medicine_id || item.name || 'jan'}-${index}`}>
                  <strong>{item.name || 'Jan Aushadhi reference'}</strong>
                  <span>{item.strength || 'Strength not listed'} · {item.dosage_form || 'Form not listed'}</span>
                  <b className="tabular-clinical">{item.price_inr != null ? `₹${item.price_inr}` : 'Price not listed'}</b>
                  <small>{item.store_name || item.source || 'Public reference'}</small>
                </article>
              ))}
              {!((result.alternatives || []).length || (result.jan_aushadhi || []).length) && (
                <p role="status">{result.message || 'No exact matches were returned.'}</p>
              )}
            </div>
            <p className="awareness-source">{result.source || 'Exact public listing search'}</p>
          </section>
        )}

        <section className="awareness-strip-panel" aria-label="Read a medicine pack">
          <div className="awareness-strip" aria-label="Interactive medicine strip zones">
            {zones.map((zone, index) => (
              <button
                key={zone.id}
                type="button"
                className={activeZone === zone.id ? 'is-active' : ''}
                aria-pressed={activeZone === zone.id}
                onClick={() => setActiveZone(zone.id)}
              >
                <span>{index + 1}</span>
                <strong>{zone.label}</strong>
              </button>
            ))}
          </div>
          <div className="awareness-zone-detail" role="status">
            <span>ZONE {String(zones.findIndex((zone) => zone.id === activeZone) + 1).padStart(2, '0')}</span>
            <h2>{selectedZone.label}</h2>
            <p>{selectedZone.explanation}</p>
            <ReadAloudButton text={`${selectedZone.label}. ${selectedZone.explanation}`} />
          </div>
        </section>

        <aside className="awareness-kpis" aria-label="Medicine safety reminders">
          <KpiStatCard label="Recall traceability" value="Batch + expiry" delta="Verify" deltaTone="caution" caption="Confirm the exact printed batch with an authoritative source." />
          <KpiStatCard label="Schedule warning" value="H / H1 / X" delta="Pharmacist" deltaTone="caution" caption="Prescription handling may apply." />
        </aside>

        <InteractionChecker isAuthenticated={customerAuthenticated} />

        <details className="awareness-literacy">
          <summary>Myth, fact, and safe-disposal guides</summary>
          <div className="awareness-literacy-grid">
            {literacyCards.map((card) => (
              <article key={card.id}>
                <span>{card.kind}</span>
                <strong>{card.myth}</strong>
                <p>{card.fact}</p>
              </article>
            ))}
          </div>
        </details>
      </div>

      <div
        id="awareness-panel-pill-identifier"
        role="tabpanel"
        aria-label="Pill Identifier"
        tabIndex={0}
        hidden={activeTab !== 'pill-identifier'}
      >
        <p className="awareness-scan-warning">
          Shape, color, imprint, and OCR cannot confirm a medicine. Any scan output is unverified; match the exact packaging with a pharmacist before taking or dispensing anything.
        </p>
        <VisionPillScanner
          id="awareness-pill-strip-scanner"
          heading="Pill & strip visual check"
          isAuthenticated={customerAuthenticated}
          offline={isLocalDemoBuild()}
          showPrescriptionOption={false}
        />
      </div>
    </main>
  )
}
