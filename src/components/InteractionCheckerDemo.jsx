import { useEffect, useState } from 'react'
import { apiRequest, publicApiRequest } from '../lib/api'

const lifestyleOptions = [
  'Alcohol',
  'Caffeine / dairy',
  'Driving',
  'Pregnancy / breastfeeding',
  'Kidney / eGFR',
]

export default function InteractionCheckerDemo({ isAuthenticated = false }) {
  const [medicineNames, setMedicineNames] = useState([])
  const [draftName, setDraftName] = useState('')
  const [lifestyleFactors, setLifestyleFactors] = useState([])
  const [suggestions, setSuggestions] = useState([])
  const [consentGranted, setConsentGranted] = useState(false)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadSources() {
      try {
        const sources = []
        if (isAuthenticated) {
          const cabinet = await apiRequest('/api/medicine-cabinet')
          if (Array.isArray(cabinet)) {
            sources.push(...cabinet.map((item) => item.medicine_name || item.name).filter(Boolean))
          }
        }
        const catalog = await publicApiRequest('/api/public/catalog', {
          method: 'POST',
          body: { query: '', region: '', ai_assist: false, category: '' },
        })
        if (Array.isArray(catalog)) {
          sources.push(...catalog.flatMap((store) =>
            (store.medicines || []).map((medicine) => medicine.generic || medicine.name).filter(Boolean)
          ))
        }
        if (active) setSuggestions([...new Set(sources)].slice(0, 100))
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Medicine suggestions could not be loaded.')
      }
    }
    void loadSources()
    return () => { active = false }
  }, [isAuthenticated])

  useEffect(() => {
    if (!isAuthenticated) return undefined
    const controller = new AbortController()
    apiRequest('/api/customer/consents', { signal: controller.signal })
      .then((records) => setConsentGranted(records.some((record) =>
        record.purpose === 'interaction_checker' && record.granted
      )))
      .catch((cause) => {
        if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Consent status could not be loaded.')
      })
    return () => controller.abort()
  }, [isAuthenticated])

  function addMedicine(name) {
    const cleaned = name.trim()
    if (!cleaned || medicineNames.length >= 6) return
    if (medicineNames.some((item) => item.toLocaleLowerCase() === cleaned.toLocaleLowerCase())) return
    setMedicineNames((current) => [...current, cleaned])
    setDraftName('')
  }

  async function updateConsent(granted) {
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'interaction_checker', granted, notice_version: 'interaction-check-v1' },
      })
      setConsentGranted(granted)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Consent could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  async function runCheck(event) {
    event.preventDefault()
    if (medicineNames.length < 2 || medicineNames.length > 6) {
      setError('Add between 2 and 6 medicines or salts.')
      return
    }
    setBusy(true)
    setError('')
    setResult(null)
    try {
      setResult(await apiRequest('/api/interaction-check/live', {
        method: 'POST',
        body: { medicine_names: medicineNames, lifestyle_factors: lifestyleFactors },
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The interaction check could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  const severityClass = (severity) => {
    const normalized = String(severity).toUpperCase()
    if (['CONTRAINDICATED', 'MAJOR'].includes(normalized)) return 'is-major'
    if (normalized === 'MODERATE') return 'is-moderate'
    return 'is-none'
  }

  return (
    <section className="advanced-ai-card interaction-checker" id="interaction-checker" aria-labelledby="interaction-checker-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">MEDICINE SAFETY WORKFLOW</span>
          <h2 id="interaction-checker-title">Drug &amp; lifestyle interaction checker</h2>
        </div>
      </div>
      <p className="advanced-ai-disclaimer">
        Screening aid only. It is not a licensed interaction-database clearance or medical advice.
        Confirm exact medicines, strengths, doses, renal function, pregnancy/breastfeeding status,
        and all factors with a pharmacist or doctor.
      </p>

      {!isAuthenticated ? <p role="status">Sign in to load your cabinet and use the checker.</p> : (
        <label className="specialized-workbench-consent">
          <input type="checkbox" checked={consentGranted} onChange={(event) => void updateConsent(event.target.checked)} disabled={busy} />
          <span>I consent to use this interaction screening tool and understand pharmacist/doctor review is required.</span>
        </label>
      )}

      <form className="interaction-checker-form" onSubmit={runCheck}>
        <div className="interaction-checker-input">
          <label htmlFor="interaction-medicine-input">Medicine or salt</label>
          <div>
            <input
              id="interaction-medicine-input"
              value={draftName}
              list="interaction-medicine-suggestions"
              maxLength={160}
              onChange={(event) => setDraftName(event.target.value)}
              placeholder="Add a medicine or exact salt"
            />
            <datalist id="interaction-medicine-suggestions">
              {suggestions.map((name) => <option value={name} key={name} />)}
            </datalist>
            <button type="button" className="secondary-button" onClick={() => addMedicine(draftName)} disabled={medicineNames.length >= 6}>Add</button>
          </div>
        </div>
        <div className="interaction-checker-chips" aria-label="Selected medicines">
          {medicineNames.map((name) => (
            <button type="button" key={name} onClick={() => setMedicineNames((current) => current.filter((item) => item !== name))}>
              {name} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
        <fieldset className="interaction-lifestyle-options">
          <legend>Food &amp; lifestyle factors</legend>
          {lifestyleOptions.map((factor) => (
            <label key={factor}>
              <input
                type="checkbox"
                checked={lifestyleFactors.includes(factor)}
                onChange={(event) => setLifestyleFactors((current) =>
                  event.target.checked ? [...current, factor] : current.filter((item) => item !== factor)
                )}
              />
              {factor}
            </label>
          ))}
        </fieldset>
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !isAuthenticated || !consentGranted || medicineNames.length < 2}>
          {busy ? 'Checking…' : 'Check interactions'}
        </button>
      </form>

      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result && (
        <div className="interaction-checker-results" role="status">
          <h3>Pairwise screening</h3>
          {result.pairs.map((pair) => (
            <article key={`${pair.left}-${pair.right}`} className={severityClass(pair.status)}>
              <div><strong>{pair.left}</strong><span>with</span><strong>{pair.right}</strong></div>
              <b>{pair.status === 'NO_KNOWN_MATCH' ? 'No known configured match' : pair.status}</b>
              <p>{pair.guidance}</p>
              {pair.source && <small>Configured source: {pair.source}</small>}
            </article>
          ))}
          <h3>Food &amp; lifestyle</h3>
          {result.lifestyle.map((item) => (
            <article key={item.factor} className={severityClass(item.severity)}>
              <div><strong>{item.factor}</strong></div>
              <b>{item.severity}</b>
              <p>{item.guidance}</p>
            </article>
          ))}
          <p className="interaction-checker-disclaimer">{result.disclaimer}</p>
        </div>
      )}
    </section>
  )
}
