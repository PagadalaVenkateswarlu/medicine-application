import { useState, useEffect } from 'react'
import { pushAppView } from '../utils/platformNavigation'
import { publicApiRequest } from '../lib/api'
import { KpiStatCard, StatusBadge } from '../components/ui/DashboardPrimitives'
import ModernSubTabs from '../components/ui/ModernSubTabs'
import './MedicineAwarenessHub.css'

const zones = [
  { id: 'salt', label: 'Generic salt & strength', explanation: 'The generic salt and strength identify the active ingredient and amount. The exact product name and pack must still be confirmed with the pharmacy.' },
  { id: 'schedule', label: 'Schedule H / H1 / X warnings', explanation: 'Red-line schedules indicate regulatory handling and prescription safeguards. This page does not identify a medicine as suitable or approve dispensing.' },
  { id: 'batch', label: 'Batch No. & expiry', explanation: 'Read batch and expiry fields as MM/YYYY. Confirm recall status and exact packaging with the pharmacy or the official CDSCO notice.' },
  { id: 'storage', label: 'Storage temperature symbols', explanation: 'Storage markings describe the stated pack instructions. Follow the pharmacist and the package label; do not infer a dosing or storage change from this page.' },
]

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

export default function MedicineAwarenessHub() {
  const [activeZone, setActiveZone] = useState('salt')
  const [activeTab, setActiveTab] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('tab')
    return ['decoder', 'parity', 'literacy'].includes(requested) ? requested : 'decoder'
  })
  const [searchQuery, setSearchQuery] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function selectTab(id) {
    setActiveTab(id)
    pushAppView({ tab: id, workspace: 'awareness' })
  }

  // Keep the active tab in sync with the URL when the browser back/forward
  // buttons navigate between app views (same convention as HealthHubDashboard).
  useEffect(() => {
    const sync = () => {
      const requested = new URLSearchParams(window.location.search).get('tab')
      if (['decoder', 'parity', 'literacy'].includes(requested)) setActiveTab(requested)
    }
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  function readZone(zone) {
    if (!('speechSynthesis' in window)) {
      setError('Speech output is unavailable in this browser.')
      return
    }
    setError('')
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(`${zone.label}. ${zone.explanation}`)
    utterance.lang = 'en-IN'
    window.speechSynthesis.speak(utterance)
  }

  async function exploreParity(event) {
    event.preventEventDefault?.()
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
      setError(cause instanceof Error ? cause.message : 'The price parity view is unavailable.')
    } finally {
      setBusy(false)
    }
  }

  const selectedZone = zones.find((zone) => zone.id === activeZone) || zones[0]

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
          { id: 'decoder', label: 'Interactive Strip Decoder' },
          { id: 'parity', label: 'Exact Generic & Price Parity' },
          { id: 'literacy', label: 'Health Literacy & Safe Disposal' },
        ]}
      />

      <div hidden={activeTab !== 'decoder'}>
      <section className="awareness-grid" aria-label="Medicine strip literacy">
        <article className="awareness-strip-panel">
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
            <button type="button" className="secondary-button" onClick={() => readZone(selectedZone)}>
              Read aloud
            </button>
          </div>
        </article>

        <aside className="awareness-kpis" aria-label="Medicine safety KPIs">
          <KpiStatCard label="Recall traceability" value="Batch + expiry" delta="Verify" deltaTone="caution" caption="Confirm the exact printed batch." />
          <KpiStatCard label="Schedule warning" value="H / H1 / X" delta="Pharmacist" deltaTone="caution" caption="Prescription handling may apply." />
        </aside>
      </section>
      </div>

      <div hidden={activeTab !== 'literacy'}>
        <section className="awareness-literacy" aria-labelledby="awareness-literacy-title">
          <div className="awareness-parity-heading">
            <div>
              <span className="awareness-eyebrow">PUBLIC HEALTH LITERACY</span>
              <h2 id="awareness-literacy-title">Bite-sized myth, fact, and safe-disposal guides</h2>
            </div>
          </div>
          <div className="awareness-literacy-grid">
            {literacyCards.map((card) => (
              <article key={card.id}>
                <span>{card.kind}</span>
                <strong>{card.myth}</strong>
                <p>{card.fact}</p>
              </article>
            ))}
          </div>
        </section>
      </div>

      <div hidden={activeTab !== 'parity'}>
      <section className="awareness-parity" aria-labelledby="awareness-parity-title">
        <div className="awareness-parity-heading">
          <div>
            <span className="awareness-eyebrow">EXACT MATCH EXPLORER</span>
            <h2 id="awareness-parity-title">Generic &amp; price parity</h2>
          </div>
          <StatusBadge status="emergency">Not a substitution recommendation</StatusBadge>
        </div>
        <div className="awareness-parity-banner" role="note">
          Listings are informational only. Exact generic, strength, and dosage-form matches do not establish bioequivalence or authorize substitution. Confirm every product and pack with a pharmacist.
        </div>
        <form onSubmit={exploreParity} className="awareness-parity-form">
          <label>
            Medicine name or generic salt
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="e.g. paracetamol"
            />
          </label>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Checking…' : 'Explore exact matches'}</button>
        </form>
        {error && <p className="awareness-error" role="alert">{error}</p>}
        {result && (
          <div className="awareness-results">
            <div className="awareness-source">{result.source || 'Exact public listing search'}</div>
            <div className="awareness-result-grid">
              {[...(result.alternatives || []), ...(result.jan_aushadhi || [])].map((item, index) => (
                <article key={`${item.medicine_id || item.name || 'jan'}-${index}`}>
                  <strong>{item.name || 'Jan Aushadhi reference'}</strong>
                  <span>{item.strength || 'Strength not listed'} · {item.dosage_form || 'Form not listed'}</span>
                  <b className="tabular-clinical">{item.price_inr != null ? `₹${item.price_inr}` : item.price_inr == null ? 'Price not listed' : ''}</b>
                  <small>{item.store_name || item.source || 'Public reference'}</small>
                </article>
              ))}
              {!((result.alternatives || []).length || (result.jan_aushadhi || []).length) && (
                <p role="status">{result.message || 'No exact matches were returned.'}</p>
              )}
            </div>
          </div>
        )}
      </section>
      </div>
    </main>
  )
}
