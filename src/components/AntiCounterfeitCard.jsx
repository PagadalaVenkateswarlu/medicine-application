import { useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const demoResult = {
  authenticity_status: 'UNVERIFIED_MANUAL_CHECK_REQUIRED',
  mode: 'synthetic_vision',
  synthetic: true,
  gs1_format_valid: false,
  recall_match: null,
  tamper_checklist: [
    'Compare the hologram alignment and print quality with an authorized pack reference.',
    'Check foil embossing, seal integrity, and signs of relabeling with a pharmacist.',
  ],
  notice: 'Synthetic preview only; no pack or recall database was checked. Format checks do not prove authenticity.',
}

export default function AntiCounterfeitCard({ isAuthenticated, demoMode = false }) {
  const [metadata, setMetadata] = useState({
    gtin: '',
    batch_number: '',
    expiry_date: '',
    serial_number: '',
    gs1_data_matrix: '',
  })
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  function update(key, value) {
    setMetadata((current) => ({ ...current, [key]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    setResult(null)
    if (!demoMode && !isAuthenticated) {
      setError('Sign in to check medicine-pack metadata.')
      return
    }
    setLoading(true)
    try {
      setResult(demoMode
        ? demoResult
        : await apiRequest('/api/vision/verify-strip-authenticity', { method: 'POST', body: metadata }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pack metadata could not be checked.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="advanced-ai-card" aria-labelledby="anti-counterfeit-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">PACK METADATA · MANUAL REVIEW</span>
          <h2 id="anti-counterfeit-title">Medicine strip verification</h2>
        </div>
        {demoMode && <span className="advanced-ai-badge is-synthetic">Synthetic demo</span>}
      </div>
      <p className="advanced-ai-disclaimer">This form checks GS1 metadata and local recall records only. It does not analyze a photo or establish authenticity; use authorized pharmacy sourcing.</p>
      <form className="specialized-feature-form" onSubmit={(event) => void submit(event)}>
        <label>GTIN-14<input value={metadata.gtin} onChange={(event) => update('gtin', event.target.value)} maxLength={14} inputMode="numeric" /></label>
        <label>Batch number<input value={metadata.batch_number} onChange={(event) => update('batch_number', event.target.value)} maxLength={100} /></label>
        <label>Expiry date<input value={metadata.expiry_date} onChange={(event) => update('expiry_date', event.target.value)} placeholder="YYMMDD or YYYY-MM-DD" maxLength={10} /></label>
        <label>Serial number<input value={metadata.serial_number} onChange={(event) => update('serial_number', event.target.value)} maxLength={80} /></label>
        <label className="specialized-feature-wide">GS1 DataMatrix text<input value={metadata.gs1_data_matrix} onChange={(event) => update('gs1_data_matrix', event.target.value)} maxLength={512} /></label>
        <button className="advanced-ai-secondary-button" type="submit" disabled={loading}>
          {loading ? 'Checking…' : 'Check pack metadata'}
        </button>
      </form>
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result && <div className={`specialized-feature-result ${result.authenticity_status === 'RECALLED_BATCH_ALERT' ? 'is-danger' : ''}`} role={result.authenticity_status === 'RECALLED_BATCH_ALERT' ? 'alert' : 'status'}>
        <strong>{result.authenticity_status.replaceAll('_', ' ')}</strong>
        {result.recall_match && <p>Recall match: {result.recall_match.drug_name} · {result.recall_match.reason}</p>}
        <ul>{result.tamper_checklist?.map((item) => <li key={item}>{item}</li>)}</ul>
        <p>{result.notice}</p>
      </div>}
    </section>
  )
}
