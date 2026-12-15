import { useState } from 'react'
import { X } from 'lucide-react'
import { apiRequest } from '../../lib/api'
import { useLocalization } from '../../lib/localization'
import { z } from 'zod'
import './FeedbackModal.css'

const topics = [
  ['medicine_info', 'Medicine Info / Literacy'],
  ['stock_accuracy', 'Stock or Price Accuracy'],
  ['feature_idea', 'New Feature Idea'],
  ['ui_accessibility', 'Design / Language / Accessibility'],
  ['safety_concern', 'Safety or Policy Concern'],
]

const feedbackSchema = z.object({
  category: z.enum(['medicine_info', 'stock_accuracy', 'feature_idea', 'ui_accessibility', 'safety_concern']),
  rating: z.number().int().min(1).max(5),
  message: z.string().trim().min(8).max(1000),
})

function stripFeedbackRoute(pathname, search = '') {
  return `${pathname || '/'}${search ? '' : ''}`.replace(/\?.*$/, '')
}

export default function FeedbackModal({ open, onClose, appVariant }) {
  const { language } = useLocalization()
  const [topic, setTopic] = useState(topics[0][0])
  const [rating, setRating] = useState(5)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  if (!open) return null

  async function submit(event) {
    event.preventDefault()
    setError('')
    const validation = feedbackSchema.safeParse({
      category: topic,
      rating,
      message,
    })
    if (!validation.success) {
      setError(validation.error.issues[0]?.message || 'Write 8 to 1000 characters about the screen.')
      return
    }
    setBusy(true)
    try {
      await apiRequest('/api/feedback', {
        method: 'POST',
        body: {
          category: topic,
          rating,
          message: validation.data.message,
          route_path: stripFeedbackRoute(window.location.pathname),
          locale: language,
          app_variant: appVariant,
        },
      })
      setSent(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Feedback could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="feedback-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="feedback-modal" role="dialog" aria-modal="true" aria-labelledby="feedback-modal-title">
        <header>
          <div>
            <span>COMMUNITY FEEDBACK</span>
            <h2 id="feedback-modal-title">Share a suggestion</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close feedback"><X size={18} /></button>
        </header>
        {sent ? (
          <div className="feedback-success" role="status">
            <strong>Thank you.</strong>
            <p>Your feedback was submitted for human triage.</p>
            <button type="button" className="primary-button" onClick={onClose}>Close</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <label>
              Topic
              <select value={topic} onChange={(event) => setTopic(event.target.value)}>
                {topics.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <fieldset className="feedback-rating">
              <legend>Screen rating</legend>
              <div>
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={rating === value ? 'is-active' : ''}
                    aria-pressed={rating === value}
                    onClick={() => setRating(value)}
                  >{value}</button>
                ))}
              </div>
            </fieldset>
            <label>
              Message
              <textarea
                required
                minLength={8}
                maxLength={1000}
                rows={5}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Describe what could be clearer or safer."
              />
              <small>{message.trim().length} / 1000</small>
            </label>
            <p className="feedback-privacy-note" role="note">
              Do not enter personal medical details, prescriptions, patient names, phone numbers, or email addresses. The current page path is stored without query parameters.
            </p>
            {error && <p className="feedback-error" role="alert">{error}</p>}
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Submitting…' : 'Submit feedback'}</button>
          </form>
        )}
      </section>
    </div>
  )
}
