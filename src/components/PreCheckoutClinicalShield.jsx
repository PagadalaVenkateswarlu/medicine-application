import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

function SeverityBadge({ tone, children }) {
  return (
    <span className={`clinical-severity-badge clinical-severity-${tone}`}>
      {children}
    </span>
  )
}

export default function PreCheckoutClinicalShield({ cart = {}, catalog = [], isAuthenticated = false }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isAuthenticated || !Object.keys(cart).length) return undefined
    const controller = new AbortController()
    const medicineIds = new Set(Object.keys(cart).map(Number).filter(Number.isSafeInteger))
    const cartMedicines = catalog.flatMap((store) =>
      (store.medicines || [])
        .filter((medicine) => medicineIds.has(Number(medicine.id)))
        .map((medicine) => ({ ...medicine, store_name: store.name })),
    )
    Promise.all([
      apiRequest('/api/safety/polypharmacy-audit', {
        method: 'POST',
        body: {},
        signal: controller.signal,
      }),
      apiRequest('/api/health/longitudinal-summary', { signal: controller.signal }),
    ])
      .then(async ([audit, longitudinal]) => {
        const genericChecks = []
        for (const medicine of cartMedicines.slice(0, 10)) {
          try {
            genericChecks.push(await apiRequest(
              `/api/catalog/generic-alternatives?medicine_id=${encodeURIComponent(medicine.id)}`,
              { signal: controller.signal },
            ))
          } catch {
            genericChecks.push({ exact_matches: [], jan_aushadhi: [] })
          }
        }
        setResult({ audit, longitudinal, genericChecks })
        setError('')
      })
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          setError(cause instanceof Error ? cause.message : 'Clinical safety review could not be loaded.')
        }
      })
    return () => controller.abort()
  }, [cart, catalog, isAuthenticated])

  if (!isAuthenticated) return null

  const audit = result?.audit
  const genericCount = result?.genericChecks?.reduce(
    (sum, check) => sum + (check.exact_matches?.length || 0) + (check.jan_aushadhi?.length || 0),
    0,
  ) || 0
  const duplicateCount = audit?.duplicate_salts?.length || 0
  const activeCount = audit?.active_medicine_count || 0
  const renalPossible = Boolean(
    result?.longitudinal?.timeline?.some((record) =>
      JSON.stringify(record.biomarkers || {}).match(/egfr/i),
    ),
  )

  return (
    <aside className="pre-checkout-clinical-shield" aria-label="Pre-Checkout Clinical Safety Shield">
      <div className="pre-checkout-clinical-heading">
        <div>
          <p className="advanced-ai-eyebrow">Pre-Checkout Clinical Safety Shield</p>
          <h3>Human pharmacist review remains required</h3>
        </div>
        {audit?.polypharmacy_threshold_crossed
          ? <SeverityBadge tone="warning">Pharmacist Review</SeverityBadge>
          : <SeverityBadge tone="verified">Safe / Verified</SeverityBadge>}
      </div>
      {error && <p className="advanced-ai-card-error" role="alert">{error}</p>}
      {!result && !error && <p role="status">Checking duplicate salts, renal markers, and generic alternatives…</p>}
      {result && (
        <ul className="pre-checkout-clinical-list">
          <li>
            <SeverityBadge tone={duplicateCount ? 'warning' : 'verified'}>
              {duplicateCount ? 'Interaction Warning' : 'Duplicate Salt Check'}
            </SeverityBadge>
            {duplicateCount
              ? `${duplicateCount} duplicate active salt group(s) require clinician/pharmacist review.`
              : 'No duplicate active salt was detected by the cabinet audit.'}
          </li>
          <li>
            <SeverityBadge tone={activeCount >= 5 ? 'warning' : 'verified'}>
              Polypharmacy {activeCount >= 5 ? 'Review' : 'Check'}
            </SeverityBadge>
            {activeCount >= 5
              ? `${activeCount} active medicines exceed or meet the review threshold.`
              : `${activeCount} active medicine(s) returned by the audit.`}
          </li>
          {renalPossible && (
            <li>
              <SeverityBadge tone="warning">Pharmacist Review</SeverityBadge>
              A stored renal/eGFR marker was found. Confirm renal dosing with a clinician.
            </li>
          )}
          <li>
            <SeverityBadge tone={genericCount ? 'verified' : 'info'}>
              Jan Aushadhi / Generic
            </SeverityBadge>
            {genericCount
              ? `${genericCount} exact or Jan Aushadhi comparison row(s) are available for review.`
              : 'No exact generic or Jan Aushadhi comparison is available.'}
          </li>
        </ul>
      )}
      <p className="pre-checkout-clinical-disclaimer">
        This shield is a review aid, not dispensing clearance, diagnosis, dose approval,
        or a verified substitute recommendation.
      </p>
      <SeverityBadge tone="emergency">Emergency 112</SeverityBadge>
      <span className="pre-checkout-emergency-copy">Call 112 or 108 for immediate danger; do not wait for this review.</span>
    </aside>
  )
}
