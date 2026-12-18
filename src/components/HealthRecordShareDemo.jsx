import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './HealthRecordShareDemo.css'

const recordOptions = [
  { id: 'synthetic_vitals', label: 'Synthetic vitals fixture' },
  { id: 'synthetic_report', label: 'Synthetic report fixture' },
]

export default function HealthRecordShareDemo({ isAuthenticated, demoMode }) {
  const [consentGranted, setConsentGranted] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)
  const [busyAction, setBusyAction] = useState('')
  const [selectedTypes, setSelectedTypes] = useState(['synthetic_vitals'])
  const [previews, setPreviews] = useState([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!isAuthenticated || !demoMode) return undefined
    let active = true
    apiRequest('/api/customer/consents')
      .then((records) => {
        if (!active) return
        const granted = records.some((record) => record.purpose === 'health_records' && record.granted)
        setConsentGranted(granted)
        if (granted) {
          return apiRequest('/api/customer/health-record-share-previews')
            .then((items) => { if (active) setPreviews(items) })
        }
        return undefined
      })
      .catch((cause) => { if (active) setError(cause.message || 'Could not load local sharing consent.') })
    return () => { active = false }
  }, [demoMode, isAuthenticated])

  async function updateConsent(granted) {
    setConsentBusy(true)
    setError('')
    setMessage('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'health_records', granted, notice_version: 'synthetic-health-record-share-v1' },
      })
      setConsentGranted(granted)
      if (granted) {
        setPreviews(await apiRequest('/api/customer/health-record-share-previews'))
        setMessage('Local mock sharing consent enabled. No external service is connected.')
      } else {
        setPreviews([])
        setSelectedTypes(['synthetic_vitals'])
        setMessage('Consent revoked and local mock packages cleared.')
      }
    } catch (cause) {
      setError(cause.message || 'Could not update local sharing consent.')
    } finally {
      setConsentBusy(false)
    }
  }

  async function createPreview(event) {
    event.preventDefault()
    setBusyAction('create')
    setError('')
    setMessage('')
    try {
      const preview = await apiRequest('/api/customer/health-record-share-previews', {
        method: 'POST',
        body: { record_types: selectedTypes },
      })
      setPreviews((current) => [preview, ...current])
      setMessage('Synthetic package created locally. Nothing was sent.')
    } catch (cause) {
      setError(cause.message || 'Could not create the synthetic record package.')
    } finally {
      setBusyAction('')
    }
  }

  async function simulateHandoff(preview) {
    setBusyAction(preview.id)
    setError('')
    setMessage('')
    try {
      const updated = await apiRequest(`/api/customer/health-record-share-previews/${encodeURIComponent(preview.id)}/handoff`, {
        method: 'POST',
        body: {},
      })
      setPreviews((current) => current.map((item) => item.id === updated.id ? updated : item))
      setMessage('Handoff state simulated locally; no recipient or external service was contacted.')
    } catch (cause) {
      setError(cause.message || 'Could not simulate the local handoff.')
    } finally {
      setBusyAction('')
    }
  }

  async function deletePreview(preview) {
    setBusyAction(preview.id)
    setError('')
    setMessage('')
    try {
      await apiRequest(`/api/customer/health-record-share-previews/${encodeURIComponent(preview.id)}`, { method: 'DELETE' })
      setPreviews((current) => current.filter((item) => item.id !== preview.id))
      setMessage('Synthetic package deleted from local demo storage.')
    } catch (cause) {
      setError(cause.message || 'Could not delete the synthetic package.')
    } finally {
      setBusyAction('')
    }
  }

  function downloadPackage(preview) {
    const blob = new Blob([JSON.stringify(preview.package, null, 2)], { type: 'application/json' })
    const downloadUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = `${preview.id}.json`
    link.click()
    URL.revokeObjectURL(downloadUrl)
  }

  function toggleRecordType(id, checked) {
    setSelectedTypes((current) => checked
      ? [...current, id]
      : current.filter((item) => item !== id))
  }

  return (
    <section className="health-record-share" aria-labelledby="health-record-share-title">
      <header>
        <p className="health-record-share-eyebrow">LOCAL DEMO ONLY</p>
        <h3 id="health-record-share-title">Health-record sharing preview</h3>
        <p>Create, review, export, and revoke a package made only from fixed synthetic fixtures.</p>
      </header>
      {!demoMode && <p className="health-record-share-notice" role="note">This mock workflow is disabled outside offline demo mode.</p>}
      {!isAuthenticated && <p className="health-record-share-notice" role="note">Sign in to test the local consent flow.</p>}
      <label className="health-record-share-consent">
        <input
          type="checkbox"
          checked={consentGranted}
          disabled={!isAuthenticated || !demoMode || consentBusy}
          onChange={(event) => void updateConsent(event.target.checked)}
        />
        <span><strong>Allow local synthetic record sharing</strong><small>Required to create or preview a package. Revoking clears saved demo packages.</small></span>
      </label>
      <form className="health-record-share-form" onSubmit={createPreview}>
        <fieldset disabled={!isAuthenticated || !demoMode || !consentGranted || Boolean(busyAction)}>
          <legend>Include test fixtures</legend>
          {recordOptions.map((option) => (
            <label key={option.id}>
              <input
                type="checkbox"
                checked={selectedTypes.includes(option.id)}
                onChange={(event) => toggleRecordType(option.id, event.target.checked)}
              />
              {option.label}
            </label>
          ))}
          <button type="submit" disabled={!selectedTypes.length || busyAction === 'create'}>
            {busyAction === 'create' ? 'Creating…' : 'Create synthetic package'}
          </button>
        </fieldset>
      </form>
      {error && <p className="health-record-share-error" role="alert">{error}</p>}
      {message && <p className="health-record-share-message" role="status">{message}</p>}
      <div className="health-record-share-list">
        {!previews.length && <p>No local packages created.</p>}
        {previews.map((preview) => (
          <article key={preview.id}>
            <div className="health-record-share-preview-heading">
              <strong>{preview.id}</strong>
              <span>{preview.status === 'simulated_not_sent' ? 'Handoff simulated · not sent' : 'Preview only'}</span>
            </div>
            <details>
              <summary>Review synthetic data package</summary>
              <pre>{JSON.stringify(preview.package, null, 2)}</pre>
            </details>
            <div className="health-record-share-actions">
              <button type="button" onClick={() => downloadPackage(preview)}>Download JSON</button>
              {preview.status === 'preview_created_mock' && (
                <button type="button" disabled={Boolean(busyAction)} onClick={() => void simulateHandoff(preview)}>
                  {busyAction === preview.id ? 'Working…' : 'Simulate handoff'}
                </button>
              )}
              <button type="button" disabled={Boolean(busyAction)} onClick={() => void deletePreview(preview)}>Delete package</button>
            </div>
          </article>
        ))}
      </div>
      <p className="health-record-share-footnote">
        No data leaves this browser. This does not connect to ABHA/ABDM, FHIR endpoints, a caregiver, or a provider, and is not standards validation.
      </p>
    </section>
  )
}
