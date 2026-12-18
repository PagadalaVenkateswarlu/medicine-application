import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'

const interactionNoticeVersion = 'synthetic-interaction-workflow-v1'

export default function InteractionCheckerDemo({ demoMode, isAuthenticated }) {
  const [consentGranted, setConsentGranted] = useState(false)
  const [firstItem, setFirstItem] = useState('DEMO-ITEM-A')
  const [secondItem, setSecondItem] = useState('DEMO-ITEM-B')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!demoMode || !isAuthenticated) return undefined
    const controller = new AbortController()
    apiRequest('/api/customer/consents', { signal: controller.signal })
      .then((records) => {
        setConsentGranted(records.some((record) =>
          record.purpose === 'interaction_checker' && record.granted
        ))
      })
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          setError(cause instanceof Error ? cause.message : 'Interaction-demo consent could not be loaded.')
        }
      })
    return () => controller.abort()
  }, [demoMode, isAuthenticated])

  async function updateConsent(granted) {
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: {
          purpose: 'interaction_checker',
          granted,
          notice_version: interactionNoticeVersion,
        },
      })
      setConsentGranted(granted)
      setResult(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Interaction-demo consent could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  async function runCheck(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setResult(null)
    try {
      setResult(await apiRequest('/api/interaction-check', {
        method: 'POST',
        body: { item_ids: [firstItem, secondItem] },
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Synthetic interaction workflow could not be run.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="advanced-ai-card" id="interaction-checker" aria-labelledby="interaction-checker-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">MEDICINE SAFETY WORKFLOW</span>
          <h2 id="interaction-checker-title">Interaction checker · mock</h2>
        </div>
        <span className="advanced-ai-badge is-synthetic">Synthetic only</span>
      </div>
      <p className="advanced-ai-disclaimer">
        This exercises a test-review state with synthetic item IDs only. It does not check medicines,
        query a licensed database, assess safety, or contact a pharmacist. Do not enter real medication details.
      </p>
      {!demoMode
        ? <p role="status">A licensed interaction database is not configured. No clinical check is available.</p>
        : !isAuthenticated
          ? <p role="status">Sign in to the local demo account to try the synthetic workflow.</p>
          : <>
            <label className="specialized-workbench-consent">
              <input
                type="checkbox"
                checked={consentGranted}
                onChange={(event) => void updateConsent(event.target.checked)}
                disabled={busy}
              />
              <span>I understand this is a local synthetic test, not a medication safety check.</span>
            </label>
            <form className="specialized-feature-form" onSubmit={(event) => void runCheck(event)}>
              <label>Synthetic item one
                <select value={firstItem} onChange={(event) => setFirstItem(event.target.value)} disabled={busy}>
                  <option value="DEMO-ITEM-A">DEMO ONLY · Item A</option>
                  <option value="DEMO-ITEM-B">DEMO ONLY · Item B</option>
                  <option value="DEMO-ITEM-C">DEMO ONLY · Item C</option>
                </select>
              </label>
              <label>Synthetic item two
                <select value={secondItem} onChange={(event) => setSecondItem(event.target.value)} disabled={busy}>
                  <option value="DEMO-ITEM-A">DEMO ONLY · Item A</option>
                  <option value="DEMO-ITEM-B">DEMO ONLY · Item B</option>
                  <option value="DEMO-ITEM-C">DEMO ONLY · Item C</option>
                </select>
              </label>
              <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !consentGranted || firstItem === secondItem}>
                {busy ? 'Running…' : 'Run synthetic workflow'}
              </button>
            </form>
          </>}
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result && <div className="voice-assistant-result" role="status">
        <strong>{result.result_label}</strong>
        <p>{result.message}</p>
        <small>Clinical assessment: not performed · Fixture: {result.dataset_version}</small>
      </div>}
    </section>
  )
}
