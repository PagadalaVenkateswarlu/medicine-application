import { useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const demoResult = {
  precheck_id: 'DEMO-PRECHECK-001',
  mode: 'synthetic_policy',
  synthetic: true,
  packet: {
    packet_type: 'synthetic_claim_precheck',
    policy_provider: 'STAR_HEALTH',
    electronic_prescription_status: 'NOT_GENERATED',
    items: [
      {
        name: 'metformin',
        quantity: 1,
        estimated_amount_inr: '50.00',
        estimated_covered_inr: '35.00',
        payable_under_synthetic_rules: true,
        reason: 'Synthetic OPD formulary match; insurer eligibility is not verified.',
      },
      {
        name: 'syringe',
        item_type: 'consumable',
        quantity: 1,
        estimated_amount_inr: '100.00',
        estimated_covered_inr: '0.00',
        payable_under_synthetic_rules: false,
        reason: 'This item is classified as a non-payable consumable in the synthetic rule set.',
      },
    ],
    estimation_complete: true,
    estimated_total_inr: '150.00',
    covered_amount_inr: '35.00',
    out_of_pocket_inr: '115.00',
    missing_documents: ['Insurer/TPA eligibility response', 'Verified GST invoice'],
    final_approval: 'TPA_OR_INSURER_DECISION_REQUIRED',
  },
  disclaimer: 'Synthetic estimate only. It is not a benefit guarantee or claim submission; final approval rests with the TPA/insurer.',
}

function splitItems(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean)
}

function makeDemoResult(provider) {
  const rate = provider === 'PMJAY' ? 0 : provider === 'STAR_HEALTH' ? 0.7 : 0.8
  const covered = rate === 0 ? 0 : 50 * rate
  const items = demoResult.packet.items.map((item, index) => ({
    ...item,
    payable_under_synthetic_rules: index === 0 && rate > 0,
    estimated_covered_inr: index === 0 ? covered.toFixed(2) : '0.00',
    reason: provider === 'PMJAY'
      ? 'The synthetic PM-JAY OPD rule does not establish outpatient eligibility.'
      : item.reason,
  }))
  return {
    ...demoResult,
    packet: {
      ...demoResult.packet,
      policy_provider: provider,
      items,
      covered_amount_inr: covered.toFixed(2),
      out_of_pocket_inr: (150 - covered).toFixed(2),
    },
  }
}

export default function InsurancePrecheckCard({ isAuthenticated, demoMode = false }) {
  const [provider, setProvider] = useState('STAR_HEALTH')
  const [policyNumber, setPolicyNumber] = useState('')
  const [saltNames, setSaltNames] = useState('metformin')
  const [labTestCodes, setLabTestCodes] = useState('HBA1C')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setResult(null)
    if (!demoMode && !isAuthenticated) {
      setError('Sign in to run a private insurance pre-check.')
      return
    }

    const body = {
      policy_provider: provider,
      ...(splitItems(saltNames).length ? { salt_names: splitItems(saltNames) } : {}),
      ...(splitItems(labTestCodes).length ? { lab_test_codes: splitItems(labTestCodes) } : {}),
    }
    if (!demoMode) body.policy_number = policyNumber.trim()

    setLoading(true)
    try {
      setResult(demoMode
        ? makeDemoResult(provider)
        : await apiRequest('/api/insurance/precheck-claim', { method: 'POST', body }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The insurance pre-check could not be completed.')
    } finally {
      setLoading(false)
    }
  }

  const packet = result?.packet
  return (
    <section className="advanced-ai-card" aria-labelledby="insurance-precheck-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">CLAIM PRE-CHECK · NOT A CLAIM</span>
          <h2 id="insurance-precheck-title">Insurance & PM-JAY estimate</h2>
        </div>
        {demoMode && <span className="advanced-ai-badge is-synthetic">Synthetic demo</span>}
      </div>
      <p className="advanced-ai-disclaimer">Estimates use deterministic sample rules only. No insurer is contacted, no claim is submitted, and this is not a coverage guarantee.</p>
      <form className="specialized-feature-form" onSubmit={(event) => void submit(event)}>
        <label>
          Policy provider
          <select value={provider} onChange={(event) => setProvider(event.target.value)}>
            <option value="PMJAY">PM-JAY</option>
            <option value="STAR_HEALTH">Star Health</option>
            <option value="CORPORATE_OPD">Corporate OPD</option>
          </select>
        </label>
        {!demoMode && <label>
          Policy number
          <input required maxLength={120} value={policyNumber} onChange={(event) => setPolicyNumber(event.target.value)} autoComplete="off" />
        </label>}
        <label>
          Medicine salt names (comma-separated)
          <input value={saltNames} onChange={(event) => setSaltNames(event.target.value)} maxLength={500} />
        </label>
        <label>
          Lab test codes (comma-separated)
          <input value={labTestCodes} onChange={(event) => setLabTestCodes(event.target.value)} maxLength={500} />
        </label>
        <button className="advanced-ai-secondary-button" type="submit" disabled={loading}>
          {loading ? 'Checking…' : 'Preview claim packet'}
        </button>
      </form>
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {packet && <>
        <div className="specialized-feature-summary" role="status">
          <strong>{packet.policy_provider} · {result.mode}</strong>
          <span>Estimated coverage: {packet.covered_amount_inr == null ? 'Unavailable' : `₹${packet.covered_amount_inr}`}</span>
          <span>Estimated out-of-pocket: {packet.out_of_pocket_inr == null ? 'Unavailable' : `₹${packet.out_of_pocket_inr}`}</span>
          <span>e-Prescription: {packet.electronic_prescription_status}</span>
        </div>
        <ul className="specialized-feature-list">
          {packet.items?.map((item, index) => (
            <li key={`${item.name}-${index}`}>
              <strong>{item.name}</strong> · {item.payable_under_synthetic_rules ? 'potentially payable in sample rules' : 'not payable / unknown'}
              <small>{item.reason}</small>
            </li>
          ))}
        </ul>
        {packet.missing_documents?.length > 0 && <p className="advanced-ai-disclaimer">Still needed: {packet.missing_documents.join(', ')}.</p>}
        <p className="advanced-ai-disclaimer">{result.disclaimer}</p>
      </>}
    </section>
  )
}
