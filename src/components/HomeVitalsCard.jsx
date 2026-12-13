import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const demoHistory = [{
  id: 'synthetic-vital-sample',
  device_type: 'bp_monitor',
  source: 'synthetic_ocr',
  recorded_at: 'Synthetic example',
  readings: { systolic_mmhg: 118, diastolic_mmhg: 76, pulse_bpm: 72 },
}]

export default function HomeVitalsCard({ isAuthenticated, demoMode = false }) {
  const [deviceType, setDeviceType] = useState('glucometer')
  const [values, setValues] = useState({})
  const [history, setHistory] = useState(demoMode ? demoHistory : [])
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(isAuthenticated && !demoMode)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isAuthenticated || demoMode) return undefined
    const controller = new AbortController()
    apiRequest('/api/health/vitals-history', { signal: controller.signal })
      .then((response) => setHistory(Array.isArray(response.items) ? response.items : []))
      .catch((cause) => {
        if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Vitals history could not be loaded.')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [demoMode, isAuthenticated])

  if (!isAuthenticated && !demoMode) return null

  function setField(key, value) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  async function runSyntheticOcrFixture() {
    setError('')
    if (demoMode) {
      const sample = deviceType === 'glucometer'
        ? { blood_glucose_mg_dl: 96, fasting_or_postprandial: 'fasting' }
        : deviceType === 'bp_monitor'
          ? { systolic_mmhg: 118, diastolic_mmhg: 76, pulse_bpm: 72 }
          : { spo2_pct: 98 }
      const fixture = {
        id: `synthetic-ocr-${Date.now()}`,
        device_type: deviceType,
        source: 'synthetic_ocr',
        recorded_at: 'Synthetic example · not stored',
        readings: sample,
        emergency_warning: false,
        disclaimer: 'Synthetic OCR fixture only. No image was read or stored.',
      }
      setResult(fixture)
      setHistory((current) => [fixture, ...current])
      return
    }

    setSaving(true)
    try {
      const response = await apiRequest('/api/health/log-device-reading', {
        method: 'POST',
        body: { device_type: deviceType, source: 'synthetic_ocr' },
      })
      setResult(response)
      setHistory((current) => [{
        id: response.id,
        device_type: response.device_type,
        source: response.source,
        recorded_at: response.recorded_at,
        readings: response.readings,
      }, ...current])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Synthetic sample could not be loaded.')
    } finally {
      setSaving(false)
    }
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

    if (demoMode) {
      const current = {
        id: `synthetic-vital-${Date.now()}`,
        device_type: deviceType,
        source: 'synthetic_fixture',
        recorded_at: 'Synthetic example · not stored',
        readings: Object.fromEntries(Object.entries(reading).filter(([key]) => key !== 'device_type' && key !== 'source')),
      }
      const currentValues = current.readings
      const critical = (currentValues.systolic_mmhg >= 180)
        || (currentValues.diastolic_mmhg >= 120)
        || (currentValues.spo2_pct < 90)
        || (currentValues.blood_glucose_mg_dl < 55)
      setResult({
        ...current,
        emergency_warning: critical,
        emergency_message: critical ? 'Synthetic threshold fixture: if this reflects a real reading, call 112 or 108 or seek urgent professional help.' : null,
        disclaimer: 'Demo only. No reading was stored or sent.',
      })
      setHistory((currentHistory) => [current, ...currentHistory])
      return
    }

    setSaving(true)
    try {
      const response = await apiRequest('/api/health/log-device-reading', {
        method: 'POST',
        body: reading,
      })
      setResult(response)
      setHistory((current) => [{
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
      <form className="home-vitals-form" onSubmit={(event) => void submitReading(event)}>
        <label>
          Device type
          <select value={deviceType} onChange={(event) => setDeviceType(event.target.value)}>
            <option value="glucometer">Glucometer</option>
            <option value="bp_monitor">Blood-pressure monitor</option>
            <option value="pulse_oximeter">Pulse oximeter</option>
          </select>
        </label>
        {deviceType === 'glucometer' && <>
          <label>Blood glucose (mg/dL)<input required type="number" min="20" max="1000" step="0.1" value={values.blood_glucose_mg_dl || ''} onChange={(event) => setField('blood_glucose_mg_dl', event.target.value)} /></label>
          <label>Reading context<select value={values.fasting_or_postprandial || 'fasting'} onChange={(event) => setField('fasting_or_postprandial', event.target.value)}><option value="fasting">Fasting</option><option value="postprandial">Postprandial</option></select></label>
        </>}
        {deviceType === 'bp_monitor' && <>
          <label>Systolic (mmHg)<input required type="number" min="40" max="300" value={values.systolic_mmhg || ''} onChange={(event) => setField('systolic_mmhg', event.target.value)} /></label>
          <label>Diastolic (mmHg)<input required type="number" min="20" max="200" value={values.diastolic_mmhg || ''} onChange={(event) => setField('diastolic_mmhg', event.target.value)} /></label>
          <label>Pulse (bpm)<input required type="number" min="20" max="250" value={values.pulse_bpm || ''} onChange={(event) => setField('pulse_bpm', event.target.value)} /></label>
        </>}
        {deviceType === 'pulse_oximeter' && <label>SpO₂ (%)<input required type="number" min="0" max="100" step="0.1" value={values.spo2_pct || ''} onChange={(event) => setField('spo2_pct', event.target.value)} /></label>}
        <button type="submit" className="advanced-ai-secondary-button" disabled={saving}>{saving ? 'Saving…' : 'Save reading'}</button>
        <button type="button" className="advanced-ai-secondary-button" disabled={saving} onClick={() => void runSyntheticOcrFixture()}>Use synthetic device-screen sample</button>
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
                <td>{item.source === 'synthetic_ocr' || item.source === 'synthetic_fixture' ? 'Synthetic sample' : item.source}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
      </div>
    </section>
  )
}
