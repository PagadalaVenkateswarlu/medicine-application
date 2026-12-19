import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import BiomarkerRangeBars from './BiomarkerRangeBars'
import './AdvancedAiCards.css'

const localDemoDataEnabled = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'

const demoSummary = {
  timeline: [],
  synthetic_trend_fixture: [
    { recorded_at: 'Synthetic example · earlier', source: 'synthetic_trend_fixture', biomarkers: { egfr: 88, hba1c: 5.7 } },
    { recorded_at: 'Synthetic example · later', source: 'synthetic_trend_fixture', biomarkers: { egfr: 86, hba1c: 5.8 } },
  ],
  synthetic_trend_fixture_included: true,
  adherence: {
    '7d': { taken_logs: 6, logged_total: 7, recorded_taken_pct: 85.7 },
    '30d': { taken_logs: 24, logged_total: 28, recorded_taken_pct: 85.7 },
  },
  active_cabinet_medicines: [],
  physician_preconsult_brief: [
    'Share the dates and source of each lab result; values here are transcribed, not clinically interpreted.',
    'Review any recorded biomarker trend with your clinician; this app does not generate a diagnosis or risk category.',
    'Discuss the 7-day and 30-day reminder-log counts if they are useful context.',
    'Bring an up-to-date list of medicines, including the exact name and strength shown on the label.',
    'Ask your clinician what follow-up, if any, is appropriate; this app does not recommend treatment or dose changes.',
  ],
  disclaimer: 'Synthetic trend fixtures are examples only and are not your health history.',
}

function formatBiomarker(value) {
  if (typeof value === 'number') return value.toLocaleString(undefined, { maximumFractionDigits: 2 })
  return typeof value === 'string' ? value : '—'
}

function biomarkerValue(record, key) {
  const match = Object.entries(record.biomarkers || {}).find(([name]) =>
    name.toLowerCase().replaceAll(/[^a-z0-9]/g, '') === key,
  )
  return match ? formatBiomarker(match[1]) : '—'
}

export default function LongitudinalHealthCard({
  isAuthenticated,
  demoMode: requestedDemoMode = false,
  reportedTests = [],
  reportedTestsLoading = false,
  reportedTestsError = '',
  reportedTestsNote = '',
  userId,
}) {
  const demoMode = localDemoDataEnabled && requestedDemoMode
  const [summary, setSummary] = useState(demoMode ? demoSummary : null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(isAuthenticated && !demoMode)

  useEffect(() => {
    if (!isAuthenticated || demoMode) return undefined
    const controller = new AbortController()
    apiRequest('/api/health/longitudinal-summary', { signal: controller.signal })
      .then(setSummary)
      .catch((cause) => {
        if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Health summary could not be loaded.')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [demoMode, isAuthenticated, userId])

  if (!isAuthenticated && !demoMode) return null
  const records = summary?.timeline || []
  const fixture = summary?.synthetic_trend_fixture || []
  const latestVitals = Object.values(summary?.vitals_summary?.latest_by_device || {})
  return (
    <section className="advanced-ai-card" aria-labelledby="health-trends-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">PRE-CONSULT SUMMARY</span>
          <h2 id="health-trends-title">Health trends & doctor brief</h2>
        </div>
        {summary?.synthetic_trend_fixture_included && <span className="advanced-ai-badge is-preview">Preview Mode</span>}
      </div>
      {loading && <p role="status">Loading your encrypted health summary…</p>}
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {summary && !loading && <>
        <p className="advanced-ai-disclaimer">{summary.disclaimer}</p>
        <BiomarkerRangeBars
          tests={reportedTests}
          targets={['hba1c', 'egfr', 'ldl']}
          loading={reportedTestsLoading}
          error={reportedTestsError}
          note={reportedTestsNote}
        />
        {records.length > 0 && <div className="health-trend-records">
          <h3>Your stored lab records</h3>
          <div className="table-scroll responsive-table-wrap">
            <table className="data-table responsive-health-table">
              <thead><tr><th>Recorded</th><th>eGFR</th><th>HbA1c</th><th>Creatinine</th><th>Potassium</th><th>Source &amp; other values</th></tr></thead>
              <tbody>{records.slice(0, 5).map((record) => (
                <tr key={`${record.recorded_at}-${record.source}`}>
                  <td>{new Date(record.recorded_at).toLocaleDateString()}</td>
                  <td>{biomarkerValue(record, 'egfr')}</td>
                  <td>{biomarkerValue(record, 'hba1c')}</td>
                  <td>{biomarkerValue(record, 'creatinine')}</td>
                  <td>{biomarkerValue(record, 'potassium')}</td>
                  <td><span>{record.source}</span>{Object.keys(record.biomarkers || {}).length > 0 && <details><summary>Show all recorded values</summary><span>{Object.entries(record.biomarkers || {}).map(([key, value]) => `${key.toUpperCase()} ${formatBiomarker(value)}`).join(' · ')}</span></details>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>}
        {latestVitals.length > 0 && <div className="health-trend-records">
          <h3>Latest stored home-device readings · not interpreted</h3>
          {latestVitals.map((record) => (
            <article key={`${record.device_type}-${record.recorded_at}`}>
              <time>{record.device_type.replaceAll('_', ' ')} · {new Date(record.recorded_at).toLocaleDateString()}</time>
              <span>{Object.entries(record.readings || {}).map(([key, value]) => `${key.replaceAll('_', ' ').toUpperCase()} ${formatBiomarker(value)}`).join(' · ')}{record.source === 'synthetic_ocr' ? ' · SYNTHETIC SAMPLE' : ''}</span>
            </article>
          ))}
        </div>}
        {fixture.length > 0 && <div className="health-trend-fixture">
          <strong>Synthetic trend fixture — not your lab history</strong>
          {fixture.map((record, index) => (
            <p key={`${record.source}-${index}`}>{record.recorded_at}: {Object.entries(record.biomarkers || {}).map(([key, value]) => `${key.toUpperCase()} ${formatBiomarker(value)}`).join(' · ')}</p>
          ))}
        </div>}
        <div className="health-adherence-summary">
          {['7d', '30d'].map((period) => {
            const data = summary.adherence?.[period]
            return <div key={period}><strong>{period === '7d' ? '7-day' : '30-day'} reminder logs</strong><span>{data?.recorded_taken_pct == null ? 'No data' : `${data.recorded_taken_pct}% marked taken`}</span><small>{data?.taken_logs || 0} of {data?.logged_total || 0} recorded actions</small></div>
          })}
        </div>
        {summary.active_cabinet_medicines?.length > 0 && <div className="health-cabinet-list">
          <h3>Active cabinet medicines</h3>
          <ul>{summary.active_cabinet_medicines.map((item) => <li key={item.id}>{item.medicine_name}{item.strength ? ` · ${item.strength}` : ''}</li>)}</ul>
        </div>}
        <div className="health-physician-brief">
          <h3>5-bullet physician pre-consult brief</h3>
          <ol>{summary.physician_preconsult_brief.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ol>
        </div>
        <p className="advanced-ai-disclaimer">Reminder-log percentages describe recorded actions only; they do not prove that a dose was taken.</p>
      </>}
    </section>
  )
}
