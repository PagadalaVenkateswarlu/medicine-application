import { useEffect, useState } from 'react'
import { onAuthStateChanged } from '@firebase/auth'
import { Moon, Sun, Sunrise, Sunset } from 'lucide-react'
import { pushAppView } from '../utils/platformNavigation'
import { publicApiRequest } from '../lib/api'
import { devAuthChangeEvent, getDevAuthUser } from '../lib/devAuth'
import { identityPlatformAuth } from '../lib/identityPlatform'
import { isLocalDemoBuild } from '../lib/localDemoMode'
import { KpiStatCard, StatusBadge } from '../components/ui/DashboardPrimitives'
import ModernSubTabs from '../components/ui/ModernSubTabs'
import InteractionCheckerDemo from '../components/InteractionCheckerDemo'
import VisionPillScanner from '../components/VisionPillScanner'
import ReadAloudButton from '../ReadAloudButton'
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

const tabIds = ['search-guide', 'identify-pill-strip', 'interaction-check']
const legacyTabAliases = {
  decoder: 'search-guide',
  parity: 'search-guide',
  literacy: 'search-guide',
}
const noReviewedUseSummary = 'The intended use depends on the exact medicine and is listed in its reviewed label. No reviewed label is selected here, so this guide does not state a treatment or recommend a product.'
const missingLabelSummary = 'No pharmacist-reviewed manufacturer label is available for this listing. Ask a pharmacist to explain its use and confirm the exact product.'

function tabFromUrl() {
  const requested = new URLSearchParams(window.location.search).get('tab')
  if (tabIds.includes(requested)) return requested
  return legacyTabAliases[requested] || 'search-guide'
}

export default function MedicineAwarenessHub() {
  const [activeZone, setActiveZone] = useState('salt')
  const [activeTab, setActiveTab] = useState(tabFromUrl)
  const [searchQuery, setSearchQuery] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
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
      <header className="awareness-heading">
        <div>
          <span className="awareness-eyebrow">PUBLIC MEDICINE LITERACY</span>
          <h1>Understand the medicine pack.</h1>
          <p>Read printed information, confirm exact details, and call a pharmacist before acting.</p>
        </div>
        <div className="awareness-heading-actions">
          <StatusBadge status="review">Informational only</StatusBadge>
        </div>
      </header>

      <ModernSubTabs
        label="Medicine awareness sections"
        value={activeTab}
        onChange={selectTab}
        tabs={[
          { id: tabIds[0], label: 'Search Guide', controls: 'awareness-panel-search-guide' },
          { id: tabIds[1], label: 'Identify Pill/Strip', controls: 'awareness-panel-identify-pill-strip' },
          { id: tabIds[2], label: 'Interaction Check', controls: 'awareness-panel-interaction-check' },
        ]}
      />

      <div
        id="awareness-panel-search-guide"
        role="tabpanel"
        aria-label="Search Guide"
        tabIndex={0}
        hidden={activeTab !== 'search-guide'}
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
        id="awareness-panel-identify-pill-strip"
        role="tabpanel"
        aria-label="Identify Pill/Strip"
        tabIndex={0}
        hidden={activeTab !== 'identify-pill-strip'}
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

      <div
        id="awareness-panel-interaction-check"
        role="tabpanel"
        aria-label="Interaction Check"
        tabIndex={0}
        hidden={activeTab !== 'interaction-check'}
      >
        <InteractionCheckerDemo
          demoMode={isLocalDemoBuild()}
          isAuthenticated={customerAuthenticated && Boolean(getDevAuthUser())}
        />
      </div>
    </main>
  )
}
