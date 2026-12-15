import { useEffect, useState } from 'react'
import { apiRequest } from '../../lib/api'
import './AdminFeedbackTriagePanel.css'

const statuses = ['new', 'reviewed', 'planned', 'resolved', 'dismissed']

export default function AdminFeedbackTriagePanel() {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  async function load() {
    setError('')
    try {
      const response = await apiRequest('/api/admin/feedback?limit=100')
      setItems(Array.isArray(response.items) ? response.items : [])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Feedback triage could not be loaded.')
    }
  }

  useEffect(() => { void load() }, [])

  async function updateStatus(id, status) {
    setBusyId(id)
    setError('')
    try {
      const updated = await apiRequest(`/api/admin/feedback/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status },
      })
      setItems((current) => current.map((item) => item.id === updated.id ? updated : item))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Feedback status could not be updated.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="admin-feedback-triage" aria-labelledby="admin-feedback-triage-title">
      <header>
        <div>
          <span>COMMUNITY FEEDBACK</span>
          <h2 id="admin-feedback-triage-title">MFA feedback triage</h2>
        </div>
        <button type="button" className="secondary-button" onClick={() => void load()}>Refresh</button>
      </header>
      {error && <p className="admin-feedback-error" role="alert">{error}</p>}
      {items.length === 0
        ? <div className="admin-feedback-empty"><strong>No feedback records</strong><p>New sanitized submissions will appear here.</p></div>
        : <div className="admin-feedback-list">
          {items.map((item) => (
            <article key={item.id}>
              <div className="admin-feedback-meta">
                <strong>{item.category}</strong>
                <span>{item.rating}/5</span>
              </div>
              <p>{item.message}</p>
              <small>{item.route_path} · {item.locale} · {item.app_variant}</small>
              <label>
                Triage status
                <select
                  value={item.triage_status || item.status || 'new'}
                  disabled={busyId === item.id}
                  onChange={(event) => void updateStatus(item.id, event.target.value)}
                >
                  {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </label>
            </article>
          ))}
        </div>}
    </section>
  )
}
