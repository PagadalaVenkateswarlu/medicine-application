import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import { isLocalDemoMode } from '../lib/localDemoMode'
import './AdvancedAiCards.css'

function SeverityBadge({ tone, children }) {
  return (
    <span className={`clinical-severity-badge clinical-severity-${tone}`}>
      {children}
    </span>
  )
}

export default function PreCheckoutClinicalShield({ cart = {}, catalog = [], isAuthenticated = false, healthFlags = [] }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [resultKey, setResultKey] = useState('')
  const [errorKey, setErrorKey] = useState('')
  const localDemo = isLocalDemoMode()
  const cartMedicineIds = new Set(Object.keys(cart))
  const cartKey = JSON.stringify({
    items: Object.entries(cart).sort(([left], [right]) => left.localeCompare(right)),
    listedItems: catalog.flatMap((store) =>
      (store.medicines || [])
        .filter((medicine) => cartMedicineIds.has(String(medicine.id)))
        .map((medicine) => [store.id, medicine.id]),
    ),
  })

  useEffect(() => {
    if (!isAuthenticated || localDemo || !Object.keys(cart).length) return undefined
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
            genericChecks.push({ exact_matches: [], jan_aushadhi: [], unavailable: true })
          }
        }
        setResult({ audit, longitudinal, genericChecks })
        setResultKey(cartKey)
        setErrorKey('')
        setError('')
      })
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          setErrorKey(cartKey)
          setError(cause instanceof Error ? cause.message : 'Clinical safety review could not be loaded.')
        }
      })
    return () => controller.abort()
  }, [cart, catalog, isAuthenticated, localDemo, cartKey])

  if (!isAuthenticated) return null

  const hasItems = Object.keys(cart).length > 0
  const syntheticPreview = localDemo && isAuthenticated && hasItems
  const activeResult = syntheticPreview
    ? { synthetic: true }
    : hasItems && resultKey === cartKey ? result : null
  const activeError = syntheticPreview ? '' : hasItems && errorKey === cartKey ? error : ''
  const audit = activeResult?.audit
  const genericCount = activeResult?.genericChecks?.reduce(
    (sum, check) => sum + (check.exact_matches?.length || 0) + (check.jan_aushadhi?.length || 0),
    0,
  ) || 0
  const genericCheckUnavailable = Boolean(activeResult?.genericChecks?.some((check) => check.unavailable))
  const duplicateCount = audit?.duplicate_salts?.length || 0
  const activeCount = audit?.active_medicine_count || 0
  const renalPossible = Boolean(
    activeResult?.longitudinal?.timeline?.some((record) =>
      JSON.stringify(record.biomarkers || {}).match(/egfr/i),
    ),
  )
  const reviewRequired = Boolean(
    audit?.polypharmacy_threshold_crossed || duplicateCount || renalPossible || genericCheckUnavailable,
  )
  const cartMedicines = catalog.flatMap((store) =>
    (store.medicines || [])
      .filter((medicine) => cartMedicineIds.has(String(medicine.id)))
      .map((medicine) => medicine),
  )
  const modifiedRelease = cartMedicines.some((medicine) =>
    /\b(?:SR|ER|XR|XL|CR|DR|MR)\b|sustained[\s-]*release|extended[\s-]*release|controlled[\s-]*release|prolonged[\s-]*release|modified[\s-]*release/i.test(`${medicine.name || ''} ${medicine.generic || ''} ${medicine.dosage_form || ''}`)
  )
  const pregnancyFlag = (Array.isArray(healthFlags) ? healthFlags : [])
    .some((flag) => /pregnan|breastfeed/i.test(String(flag)))

  return (
    <aside
      className="pre-checkout-clinical-shield"
      id="pre-checkout-clinical-safety"
      aria-label="Pre-Checkout Clinical Safety Shield"
    >
      <div className="pre-checkout-clinical-heading">
        <div>
          <p className="advanced-ai-eyebrow">Pre-Checkout Clinical Safety Shield</p>
          <h3>Human pharmacist review remains required</h3>
        </div>
        {!activeResult && !activeError
          ? <SeverityBadge tone="info">Checks in progress</SeverityBadge>
          : activeError
            ? <SeverityBadge tone="warning">Review unavailable</SeverityBadge>
            : reviewRequired
              ? <SeverityBadge tone="warning">Pharmacist Review</SeverityBadge>
              : <SeverityBadge tone="info">Review required</SeverityBadge>}
      </div>
      {activeError && <p className="advanced-ai-card-error" role="alert">{activeError}</p>}
      {!activeResult && !activeError && <p role="status">{hasItems ? 'Checking duplicate salts, renal markers, and generic alternatives…' : 'Add a cart item to load safety checks before submitting a request.'}</p>}
      {activeResult?.synthetic && (
        <p className="advanced-ai-card-error" role="note">
          Local demo only. No personal health data, interaction database, or provider was checked.
          This is not a safety clearance; a pharmacist must review the request.
        </p>
      )}
      {activeResult && !activeResult.synthetic && (
        <ul className="pre-checkout-clinical-list">
          {(modifiedRelease || pregnancyFlag) && (
            <li>
              <SeverityBadge tone="warning">
                {modifiedRelease ? 'Modified-Release Alert' : 'Pregnancy / Breastfeeding Alert'}
              </SeverityBadge>
              Modified-Release / Pregnancy Alert: Confirm therapeutic equivalence with your doctor/pharmacist before switching.
            </li>
          )}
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
            <SeverityBadge tone={genericCheckUnavailable ? 'warning' : 'info'}>
              Jan Aushadhi / Generic
            </SeverityBadge>
            {genericCheckUnavailable
              ? 'Some generic comparisons could not be loaded; availability is unknown.'
              : genericCount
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
