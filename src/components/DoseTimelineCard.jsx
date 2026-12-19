import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import VoiceInputButton from '../VoiceInputButton'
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

export default function DoseTimelineCard({ isAuthenticated, demoMode = false, userId }) {
  const [result, setResult] = useState(demoMode ? demoSchedule : null)
  const [loading, setLoading] = useState(isAuthenticated && !demoMode)
  const [reminders, setReminders] = useState([])
  const [reminderConsent, setReminderConsent] = useState(false)
  const [consentLoading, setConsentLoading] = useState(isAuthenticated)
  const [consentBusy, setConsentBusy] = useState(false)
  const [doseError, setDoseError] = useState('')
  const [doseMessage, setDoseMessage] = useState('')
  const [doseBusy, setDoseBusy] = useState(false)
  const [voiceLanguage, setVoiceLanguage] = useState('en-IN')
  const [pendingDose, setPendingDose] = useState(null)

  async function loadReminders(signal) {
    const response = await apiRequest('/api/customer/reminders', { signal })
    const items = Array.isArray(response) ? response : response.reminders
    if (!Array.isArray(items)) throw new Error('The reminder service returned an invalid response.')
    setReminders(items.map((reminder) => ({
      ...reminder,
      status: reminder.status || (reminder.taken ? 'Taken' : 'Upcoming'),
    })))
  }

  useEffect(() => {
    if (!isAuthenticated) {
      return undefined
    }
    const controller = new AbortController()
    async function loadDoseData() {
      try {
        const consents = await apiRequest('/api/customer/consents', { signal: controller.signal })
        if (controller.signal.aborted) return
        if (!Array.isArray(consents)) throw new Error('Consent status could not be verified.')
        const granted = consents.some((record) => record.purpose === 'medication_reminders' && record.granted)
        const cabinetGranted = consents.some((record) => record.purpose === 'medicine_cabinet' && record.granted)
        setReminderConsent(granted)
        if (granted) await loadReminders(controller.signal)
        if (!demoMode && cabinetGranted) {
          const schedule = await apiRequest('/api/health/optimize-dose-schedule', {
            method: 'POST',
            body: {},
            signal: controller.signal,
          })
          if (!controller.signal.aborted) setResult(schedule)
        } else if (!demoMode) {
          setResult(null)
        }
      } catch (cause) {
        if (cause.name !== 'AbortError') {
          setDoseError(cause instanceof Error ? cause.message : 'Dose reminders could not be loaded.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
          setConsentLoading(false)
        }
      }
    }
    void loadDoseData()
    return () => controller.abort()
  }, [demoMode, isAuthenticated, userId])

  if (!isAuthenticated && !demoMode) return null

  async function updateReminderConsent(granted) {
    setConsentBusy(true)
    setDoseError('')
    setDoseMessage('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: {
          purpose: 'medication_reminders',
          granted,
          notice_version: 'health-hub-reminders-v1',
        },
      })
      setReminderConsent(granted)
      setPendingDose(null)
      if (granted) {
        await loadReminders()
        setDoseMessage('Reminder consent recorded. Dose logs require your explicit confirmation.')
      } else {
        setReminders([])
        setDoseMessage('Reminder consent revoked. No new dose logs can be recorded.')
      }
    } catch (cause) {
      setDoseError(cause instanceof Error ? cause.message : 'Reminder consent could not be updated.')
    } finally {
      setConsentBusy(false)
    }
  }

  async function confirmDoseTaken() {
    if (!pendingDose || doseBusy) return
    setDoseBusy(true)
    setDoseError('')
    setDoseMessage('')
    try {
      await apiRequest(`/api/customer/reminders/${encodeURIComponent(pendingDose.reminder.id)}/taken`, {
        method: 'POST',
        body: { taken: true },
      })
      await loadReminders()
      setDoseMessage(`Your confirmation for ${pendingDose.reminder.medicine_name} was recorded.`)
      setPendingDose(null)
    } catch (cause) {
      setDoseError(cause instanceof Error ? cause.message : 'The dose confirmation could not be recorded.')
    } finally {
      setDoseBusy(false)
    }
  }

  const takenToday = reminders.filter((reminder) => reminder.status === 'Taken').length
  const progress = reminders.length ? Math.round((takenToday / reminders.length) * 100) : 0
  const ringCircumference = 2 * Math.PI * 40

  return (
    <section className="advanced-ai-card dose-timeline-card" aria-labelledby="dose-timeline-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">TIMING REVIEW · NOT A PRESCRIPTION</span>
          <h2 id="dose-timeline-title">Meal-aligned dose timing preview</h2>
        </div>
        {result?.mode === 'synthetic_demo_fixture' && <span className="advanced-ai-badge is-preview">Preview Mode</span>}
      </div>
      <section className="dose-adherence" aria-labelledby="dose-adherence-title">
        <div className="dose-adherence-summary">
          <div className="dose-adherence-ring" role="img" aria-label={`${takenToday} of ${reminders.length} reminders marked taken today`}>
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle className="dose-adherence-ring-track" cx="50" cy="50" r="40" />
              <circle
                className="dose-adherence-ring-value"
                cx="50"
                cy="50"
                r="40"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringCircumference * (1 - progress / 100)}
              />
            </svg>
            <span>{reminders.length ? `${progress}%` : '—'}</span>
          </div>
          <div>
            <h3 id="dose-adherence-title">Daily dose log</h3>
            <p>{reminders.length
              ? `${takenToday} of ${reminders.length} reminders marked taken today`
              : 'No reminder schedules are available.'}</p>
            <small>Recorded confirmations only; this does not verify whether a dose was taken.</small>
          </div>
        </div>
        {isAuthenticated && consentLoading
          ? <p role="status">Checking reminder consent…</p>
          : <label className="dose-reminder-consent">
            <input
              type="checkbox"
              checked={reminderConsent}
              disabled={!isAuthenticated || consentBusy}
              onChange={(event) => void updateReminderConsent(event.target.checked)}
            />
            <span>Allow this account to store reminder schedules and my dose-log confirmations.</span>
          </label>}
        {reminderConsent && reminders.length > 0 && <>
          <label className="dose-voice-language">
            Voice language
            <select value={voiceLanguage} disabled={doseBusy} onChange={(event) => setVoiceLanguage(event.target.value)}>
              <option value="en-IN">English (India)</option>
              <option value="te-IN">Telugu</option>
              <option value="hi-IN">Hindi</option>
            </select>
          </label>
          <div className="dose-reminder-list">
            {reminders.map((reminder) => (
              <article className="dose-reminder-row" key={reminder.id}>
                <div>
                  <strong>{reminder.medicine_name}</strong>
                  <span>{reminder.period} · {reminder.scheduled_time} · {reminder.status}</span>
                </div>
                {reminder.status !== 'Taken' && <div className="dose-reminder-actions">
                  <span>Tap &amp; say: “Taken Dose”</span>
                  <VoiceInputButton
                    lang={voiceLanguage}
                    purpose="taken dose confirmation"
                    onTranscript={(transcript) => {
                      setDoseError('')
                      setDoseMessage('')
                      setPendingDose({ reminder, transcript })
                    }}
                  />
                  <button type="button" className="advanced-ai-secondary-button" disabled={doseBusy} onClick={() => setPendingDose({ reminder, transcript: '' })}>
                    Mark taken
                  </button>
                </div>}
              </article>
            ))}
          </div>
        </>}
        {pendingDose && <div className="dose-confirmation" role="group" aria-label="Confirm dose log">
          {pendingDose.transcript && <p>Heard: <strong>{pendingDose.transcript}</strong></p>}
          <p>Confirm that you took <strong>{pendingDose.reminder.medicine_name}</strong>?</p>
          <button type="button" className="advanced-ai-secondary-button" disabled={doseBusy} onClick={() => void confirmDoseTaken()}>
            {doseBusy ? 'Recording…' : 'Confirm taken'}
          </button>
          <button type="button" className="advanced-ai-secondary-button" disabled={doseBusy} onClick={() => setPendingDose(null)}>Cancel</button>
        </div>}
        {doseMessage && <p role="status">{doseMessage}</p>}
        {doseError && <p className="advanced-ai-error" role="alert">{doseError}</p>}
      </section>
      {loading && <p role="status">Preparing a timing preview from your consented cabinet…</p>}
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
