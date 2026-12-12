import { useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const syntheticReport = {
  report_type: 'PvPI_DRAFT_SIGNAL_REPORT',
  synthetic: true,
  pii_included: false,
  minimum_cluster_size: 2,
  signals: [{
    signal_type: 'ADVERSE_REACTION_CLUSTER',
    salt: 'Synthetic test salt',
    batch_number: 'SYN-TEST-BATCH',
    report_count: 2,
    time_window_days: 30,
    cdsco_recall_link: null,
    pii_included: false,
    synthetic: true,
  }],
  disclaimer: 'Synthetic example only. Preliminary, PII-free draft signals require qualified human review; not a causality finding or regulatory report.',
}

export default function PharmacovigilanceSignals({ demoMode = false }) {
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function loadSignals() {
    setLoading(true)
    setError('')
    setReport(null)
    try {
      setReport(demoMode ? syntheticReport : await apiRequest('/api/admin/pharmacovigilance/signals'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'PvPI draft signals could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="advanced-ai-card specialized-workbench" aria-labelledby="pv-signals-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">PLATFORM ADMIN · HUMAN REVIEW REQUIRED</span>
          <h2 id="pv-signals-title">PvPI pharmacovigilance draft signals</h2>
        </div>
        {demoMode && <span className="advanced-ai-badge is-synthetic">Synthetic sample</span>}
      </div>
      <p className="advanced-ai-disclaimer">PII-free cluster summaries only. Live access requires platform-admin authorization and an MFA claim; signals are not proof of causality or a regulatory report.</p>
      <button className="advanced-ai-secondary-button" type="button" onClick={() => void loadSignals()} disabled={loading}>
        {loading ? 'Loading draft signals…' : 'Load pharmacovigilance signals'}
      </button>
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {report && <>
        <p className="advanced-ai-disclaimer" role="status">{report.synthetic ? 'Synthetic fixture' : 'Live server response'} · PII included: {report.pii_included ? 'yes' : 'no'} · Minimum cluster: {report.minimum_cluster_size}</p>
        {report.signals?.length
          ? <div className="outbreak-signal-list">{report.signals.map((signal, index) => <article key={`${signal.salt || 'no-salt'}-${signal.batch_number || index}`}>
            <div><strong>{signal.signal_type}</strong><span>{signal.report_count} reports / {signal.time_window_days} days</span></div>
            <p>Salt: {signal.salt || 'Not specified'} · Batch: {signal.batch_number || 'Not specified'}</p>
            {signal.cdsco_recall_link && <p>Recall link: {signal.cdsco_recall_link.drug_name} · {signal.cdsco_recall_link.alert_date}</p>}
          </article>)}</div>
          : <p>No qualifying signal clusters were returned.</p>}
        <p className="advanced-ai-disclaimer">{report.disclaimer}</p>
      </>}
    </section>
  )
}
