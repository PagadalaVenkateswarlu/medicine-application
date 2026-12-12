import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const demoSignals = {
  synthetic: true,
  signals: [{
    topic: 'fever',
    label: 'Vector-borne / monsoon-fever search interest',
    recent_7d_searches: 11,
    prior_23d_searches: 12,
    seasonal_weight: 1.35,
    adjusted_velocity_estimate: 1.77,
    alert_level: 'review',
    action: 'Review local safety-stock policy with an authorized wholesaler; no purchase quantity is calculated.',
    is_outbreak_diagnosis: false,
    synthetic: true,
  }],
  disclaimer: 'Synthetic estimates only; not an outbreak declaration or purchase order.',
}

export default function OutbreakSignals({ demoMode = false }) {
  const [result, setResult] = useState(demoMode ? demoSignals : null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(!demoMode)

  useEffect(() => {
    if (demoMode) return undefined
    const controller = new AbortController()
    apiRequest('/api/store/analytics/outbreak-signals', { signal: controller.signal })
      .then(setResult)
      .catch((cause) => {
        if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Regional estimates could not be loaded.')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [demoMode])

  return (
    <section className="advanced-ai-card" aria-labelledby="outbreak-signals-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">REGIONAL SEARCH ESTIMATES</span>
          <h2 id="outbreak-signals-title">Hyperlocal interest & safety-stock review</h2>
        </div>
        {result?.synthetic && <span className="advanced-ai-badge is-synthetic">Synthetic demo</span>}
      </div>
      {loading && <p role="status">Loading regional aggregates…</p>}
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result && !loading && <>
        {result.signals?.length ? <div className="outbreak-signal-list">
          {result.signals.map((signal) => <article key={signal.topic}>
            <div><strong>{signal.label}</strong><span className="advanced-ai-badge">{signal.alert_level.replaceAll('_', ' ')}</span></div>
            <p>{signal.recent_7d_searches} recent category searches · {signal.prior_23d_searches} in the preceding period · seasonal weight {signal.seasonal_weight}</p>
            <p>{signal.action}</p>
          </article>)}
        </div> : <p>No regional search-interest estimates currently meet the minimum display threshold.</p>}
        <p className="advanced-ai-disclaimer">{result.disclaimer}</p>
      </>}
    </section>
  )
}
