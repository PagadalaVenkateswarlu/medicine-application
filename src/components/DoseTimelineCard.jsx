import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const demoSchedule = {
  mode: 'synthetic_demo_fixture',
  schedule: [
    { key: 'empty_stomach', meal_window: 'Empty Stomach', time: '6:30 AM', medicines: [{ medicine_name: 'DEMO ONLY · Levothyroxine', strength: 'synthetic fixture' }] },
    { key: 'post_breakfast', meal_window: 'Post-Breakfast', time: '9:00 AM', medicines: [] },
    { key: 'post_lunch', meal_window: 'Post-Lunch', time: '1:30 PM', medicines: [] },
    { key: 'post_dinner', meal_window: 'Post-Dinner', time: '8:30 PM', medicines: [] },
    { key: 'bedtime', meal_window: 'Bedtime', time: '10:00 PM', medicines: [] },
  ],
  requires_pharmacist_confirmation: [],
  spacing_and_lifestyle_notes: ['Synthetic example only; no real cabinet was read.'],
  dose_or_frequency_changed: false,
  disclaimer: 'Demo fixture only. Confirm all medication timing with your doctor or pharmacist.',
}

export default function DoseTimelineCard({ isAuthenticated, demoMode = false }) {
  const [result, setResult] = useState(demoMode ? demoSchedule : null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(isAuthenticated && !demoMode)

  useEffect(() => {
    if (!isAuthenticated || demoMode) return undefined
    const controller = new AbortController()
    apiRequest('/api/health/optimize-dose-schedule', {
      method: 'POST',
      body: {},
      signal: controller.signal,
    })
      .then(setResult)
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          setError(cause instanceof Error ? cause.message : 'Schedule preview could not be loaded.')
        }
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [demoMode, isAuthenticated])

  if (!isAuthenticated && !demoMode) return null
  return (
    <section className="advanced-ai-card dose-timeline-card" aria-labelledby="dose-timeline-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">TIMING REVIEW · NOT A PRESCRIPTION</span>
          <h2 id="dose-timeline-title">Meal-aligned dose timing preview</h2>
        </div>
        {result?.mode === 'synthetic_demo_fixture' && <span className="advanced-ai-badge is-synthetic">Synthetic example</span>}
      </div>
      {loading && <p role="status">Preparing a timing preview from your consented cabinet…</p>}
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result && !loading && <>
        <p className="advanced-ai-disclaimer">{result.disclaimer}</p>
        <div className="dose-timeline-windows">
          {(result.schedule || []).map((window) => (
            <article key={window.key}>
              <strong>{window.meal_window}</strong>
              <time>{window.time}</time>
              {window.medicines.length
                ? <ul>{window.medicines.map((item, index) => <li key={`${item.cabinet_item_id || item.medicine_name}-${index}`}>{item.medicine_name}{item.strength ? ` · ${item.strength}` : ''}</li>)}</ul>
                : <p>No candidate medicine assigned</p>}
            </article>
          ))}
        </div>
        {result.requires_pharmacist_confirmation?.length > 0 && (
          <div className="dose-timeline-review">
            <strong>Requires pharmacist confirmation — not placed in a time window</strong>
            <ul>{result.requires_pharmacist_confirmation.map((item, index) => <li key={`${item.cabinet_item_id || item.medicine_name}-${index}`}>{item.medicine_name}: {item.reason}</li>)}</ul>
          </div>
        )}
        {result.spacing_and_lifestyle_notes?.length > 0 && (
          <ul className="dose-timeline-notes">{result.spacing_and_lifestyle_notes.map((note) => <li key={note}>{note}</li>)}</ul>
        )}
        <p className="advanced-ai-disclaimer">No dose or frequency was changed. Confirm timing changes with your doctor or pharmacist.</p>
      </>}
    </section>
  )
}
