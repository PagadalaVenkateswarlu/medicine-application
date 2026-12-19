import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import BiomarkerRangeBars from './BiomarkerRangeBars'
import './AdvancedAiCards.css'

const localDemoDataEnabled = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'

export default function HomeVitalsCard({
  isAuthenticated,
  demoMode: requestedDemoMode = false,
  reportedTests = [],
  reportedTestsLoading = false,
  reportedTestsError = '',
  reportedTestsNote = '',
  userId,
}) {
  const demoMode = localDemoDataEnabled && requestedDemoMode
  const [deviceType, setDeviceType] = useState('glucometer')
  const [values, setValues] = useState({})
  const [history, setHistory] = useState([])
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [healthTrackerConsent, setHealthTrackerConsent] = useState(false)
  const [consentStatus, setConsentStatus] = useState('')
  const [loading, setLoading] = useState(isAuthenticated && !demoMode)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isAuthenticated) return undefined
    const controller = new AbortController()
    if (demoMode) {
      apiRequest('/api/customer/consents', { signal: controller.signal })
        .then(async (consents) => {
          if (controller.signal.aborted) return
          const granted = consents.some((record) => record.purpose === 'health_tracker' && record.granted)
          setHealthTrackerConsent(granted)
          if (!granted) {
            setHistory([])
            return
          }
          const response = await apiRequest('/api/health/vitals-history', { signal: controller.signal })
          if (!controller.signal.aborted) setHistory(Array.isArray(response.items) ? response.items : [])
        })
        .catch((cause) => {
          if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Synthetic health readings could not be loaded.')
        })
        .finally(() => setLoading(false))
      return () => controller.abort()
    }
    apiRequest('/api/health/vitals-history', { signal: controller.signal })
      .then((response) => setHistory(Array.isArray(response.items) ? response.items : []))
      .catch((cause) => {
        if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Vitals history could not be loaded.')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [demoMode, isAuthenticated, userId])

  if (!isAuthenticated && !demoMode) return null

  function setField(key, value) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  async function refreshMockHistory() {
    const response = await apiRequest('/api/health/vitals-history')
    setHistory(Array.isArray(response.items) ? response.items : [])
  }

  async function updateMockConsent(granted) {
    setSaving(true)
    setError('')
    setConsentStatus('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'health_tracker', granted, notice_version: 'health-tracker-demo-v1' },
      })
      setHealthTrackerConsent(granted)
      setHistory(granted ? (await apiRequest('/api/health/vitals-history')).items : [])
      setConsentStatus(granted
        ? 'Synthetic readings can now be saved in this browser. No real health account data is used.'
        : 'Synthetic tracker consent withdrawn; browser-local readings were deleted.')
      setResult(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tracker consent could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  async function saveReading(reading) {
    setSaving(true)
    setError('')
    try {
      const response = await apiRequest('/api/health/log-device-reading', {
        method: 'POST',
        body: reading,
      })
      setResult(response)
      if (demoMode) await refreshMockHistory()
      else setHistory((current) => [{
        id: response.id,
        device_type: response.device_type,
        source: response.source,
        recorded_at: response.recorded_at,
        readings: response.readings,
      }, ...current])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Reading could not be recorded.')
    } finally {
      setSaving(false)
    }
  }

  async function runSyntheticOcrFixture() {
    setError('')
    if (demoMode) {
      await saveReading({ device_type: deviceType, source: 'synthetic_ocr' })
      return
    }

    await saveReading({ device_type: deviceType, source: 'synthetic_ocr' })
  }

  async function submitReading(event) {
    event.preventDefault()
    setError('')
    const reading = {
      device_type: deviceType,
      source: 'manual',
      ...(deviceType === 'glucometer' ? {
        blood_glucose_mg_dl: Number(values.blood_glucose_mg_dl),
        fasting_or_postprandial: values.fasting_or_postprandial || 'fasting',
      } : {}),
      ...(deviceType === 'bp_monitor' ? {
        systolic_mmhg: Number(values.systolic_mmhg),
        diastolic_mmhg: Number(values.diastolic_mmhg),
        pulse_bpm: Number(values.pulse_bpm),
      } : {}),
      ...(deviceType === 'pulse_oximeter' ? { spo2_pct: Number(values.spo2_pct) } : {}),
    }

    await saveReading(reading)
  }

  return (
    <section className="advanced-ai-card home-vitals-card" aria-labelledby="home-vitals-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">HOME DEVICE LOG · NO DIAGNOSIS</span>
          <h2 id="home-vitals-title">Home vitals</h2>
        </div>
        {demoMode && <span className="advanced-ai-badge is-preview">Preview Mode</span>}
      </div>
      <p className="advanced-ai-disclaimer">Enter a value shown by your device. This is not a continuous monitor or medical advice.</p>
      <div className="home-vitals-lab-range">
        <p>Lab-reported glucose is shown separately and is not used to classify home-device readings.</p>
        <BiomarkerRangeBars
          tests={reportedTests}
          targets={['glucose']}
          loading={reportedTestsLoading}
          error={reportedTestsError}
          note={reportedTestsNote}
        />
      </div>
      {demoMode && <label className="home-vitals-consent">
        <input
          type="checkbox"
          checked={healthTrackerConsent}
          disabled={!isAuthenticated || saving}
          onChange={(event) => void updateMockConsent(event.target.checked)}
        />
        I consent to store synthetic tracker readings in this browser. Do not enter real health information.
      </label>}
      {consentStatus && <p role="status">{consentStatus}</p>}
      <form className="home-vitals-form" onSubmit={(event) => void submitReading(event)}>
        <label>
          Device type
          <select value={deviceType} disabled={demoMode && !healthTrackerConsent || saving} onChange={(event) => setDeviceType(event.target.value)}>
            <option value="glucometer">Glucometer</option>
            <option value="bp_monitor">Blood-pressure monitor</option>
            <option value="pulse_oximeter">Pulse oximeter</option>
          </select>
        </label>
        {deviceType === 'glucometer' && <>
          <label>Blood glucose (mg/dL)<input required type="number" min="20" max="1000" step="0.1" value={values.blood_glucose_mg_dl || ''} disabled={demoMode && !healthTrackerConsent || saving} onChange={(event) => setField('blood_glucose_mg_dl', event.target.value)} /></label>
          <label>Reading context<select value={values.fasting_or_postprandial || 'fasting'} disabled={demoMode && !healthTrackerConsent || saving} onChange={(event) => setField('fasting_or_postprandial', event.target.value)}><option value="fasting">Fasting</option><option value="postprandial">Postprandial</option></select></label>
        </>}
        {deviceType === 'bp_monitor' && <>
          <label>Systolic (mmHg)<input required type="number" min="40" max="300" value={values.systolic_mmhg || ''} disabled={demoMode && !healthTrackerConsent || saving} onChange={(event) => setField('systolic_mmhg', event.target.value)} /></label>
          <label>Diastolic (mmHg)<input required type="number" min="20" max="200" value={values.diastolic_mmhg || ''} disabled={demoMode && !healthTrackerConsent || saving} onChange={(event) => setField('diastolic_mmhg', event.target.value)} /></label>
          <label>Pulse (bpm)<input required type="number" min="20" max="250" value={values.pulse_bpm || ''} disabled={demoMode && !healthTrackerConsent || saving} onChange={(event) => setField('pulse_bpm', event.target.value)} /></label>
        </>}
        {deviceType === 'pulse_oximeter' && <label>SpO₂ (%)<input required type="number" min="0" max="100" step="0.1" value={values.spo2_pct || ''} disabled={demoMode && !healthTrackerConsent || saving} onChange={(event) => setField('spo2_pct', event.target.value)} /></label>}
        <button type="submit" className="advanced-ai-secondary-button" disabled={saving || demoMode && !healthTrackerConsent || !isAuthenticated}>{saving ? 'Saving…' : 'Save reading'}</button>
        {demoMode && <button type="button" className="advanced-ai-secondary-button" disabled={saving || !healthTrackerConsent || !isAuthenticated} onClick={() => void runSyntheticOcrFixture()}>Use synthetic device-screen sample</button>}
      </form>
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result?.emergency_warning && (
        <div className="home-vitals-emergency" role="alert">
          <strong>Urgent attention</strong>
          <p>{result.emergency_message}</p>
        </div>
      )}
      {result && <p className="advanced-ai-disclaimer">{result.disclaimer}</p>}
      {loading && <p role="status">Loading encrypted readings…</p>}
      <div className="home-vitals-history">
        <h3>Recent readings</h3>
        {!history.length && !loading && <p>No readings recorded.</p>}
        {history.length > 0 && <div className="table-scroll responsive-table-wrap">
          <table className="data-table responsive-health-table">
            <thead><tr><th>Recorded</th><th>Device</th><th>Reading values · not interpreted</th><th>Source</th></tr></thead>
            <tbody>{history.slice(0, 5).map((item) => (
              <tr key={item.id}>
                <td>{item.recorded_at === 'Synthetic example' || item.recorded_at?.includes('Synthetic') ? item.recorded_at : new Date(item.recorded_at).toLocaleString()}</td>
                <td>{item.device_type.replaceAll('_', ' ')}</td>
                <td>{Object.entries(item.readings || {}).map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`).join(' · ')}</td>
                <td>{item.source === 'synthetic_ocr' || item.source === 'synthetic_fixture' ? 'Synthetic sample' : item.source === 'manual_mock' ? 'Local mock entry' : item.source}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
      </div>
    </section>
  )
}
