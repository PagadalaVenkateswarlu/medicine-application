import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './MedicalReportDemo.css'

const CONSENT_NOTICE = 'synthetic-medical-reports-v1'

function getErrorMessage(cause, fallback) {
  return cause instanceof Error ? cause.message : fallback
}

export default function MedicalReportDemo({ isAuthenticated, demoMode }) {
  const [consentGranted, setConsentGranted] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)
  const [busyAction, setBusyAction] = useState('')
  const [reportCapture, setReportCapture] = useState(null)
  const [reviewConfirmed, setReviewConfirmed] = useState(false)
  const [reports, setReports] = useState([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!isAuthenticated || !demoMode) {
      setConsentGranted(false)
      setReports([])
      setReportCapture(null)
      setReviewConfirmed(false)
      return undefined
    }

    let active = true
    async function loadReports() {
      try {
        const consents = await apiRequest('/api/customer/consents')
        if (!active) return
        const granted = consents.some((record) => record.purpose === 'medical_reports' && record.granted)
        setConsentGranted(granted)
        if (granted) {
          setReports(await apiRequest('/api/medical-reports'))
        }
      } catch (cause) {
        if (active) setError(getErrorMessage(cause, 'Could not load local report consent.'))
      }
    }
    void loadReports()
    return () => { active = false }
  }, [demoMode, isAuthenticated])

  async function updateConsent(granted) {
    setConsentBusy(true)
    setError('')
    setMessage('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'medical_reports', granted, notice_version: CONSENT_NOTICE },
      })
      setConsentGranted(granted)
      setReportCapture(null)
      setReviewConfirmed(false)
      if (granted) {
        setReports(await apiRequest('/api/medical-reports'))
        setMessage('Local synthetic report consent enabled. No file will be uploaded or processed.')
      } else {
        setReports([])
        setMessage('Consent revoked and local mock reports cleared.')
      }
    } catch (cause) {
      setError(getErrorMessage(cause, 'Could not update local report consent.'))
    } finally {
      setConsentBusy(false)
    }
  }

  async function loadSyntheticReport() {
    setBusyAction('capture')
    setError('')
    setMessage('')
    try {
      const report = await apiRequest('/api/medical-reports/capture', {
        method: 'POST',
        body: {},
      })
      setReportCapture(report)
      setReviewConfirmed(false)
      setMessage('Fixed synthetic report fixture loaded. No file was uploaded or processed.')
    } catch (cause) {
      setError(getErrorMessage(cause, 'Could not load the synthetic report fixture.'))
    } finally {
      setBusyAction('')
    }
  }

  async function saveSyntheticReport(event) {
    event.preventDefault()
    if (!reportCapture || !reviewConfirmed) return

    setBusyAction('save')
    setError('')
    setMessage('')
    try {
      const tests = reportCapture.sections.flatMap((section) => section.tests.map((test) => ({
        section_name: section.name,
        name: test.name,
        value: test.value,
        unit: test.unit,
        reference_range: test.reference_range,
        confidence: test.confidence,
      })))
      await apiRequest('/api/medical-reports/confirm', {
        method: 'POST',
        body: {
          patient_name: reportCapture.patient_name,
          report_date: reportCapture.report_date,
          lab_name: reportCapture.lab_name,
          report_type: reportCapture.report_type,
          consent_confirmed: true,
          tests,
        },
      })
      setReports(await apiRequest('/api/medical-reports'))
      setReportCapture(null)
      setReviewConfirmed(false)
      setMessage('Synthetic report saved locally for organization only. It has no clinical meaning.')
    } catch (cause) {
      setError(getErrorMessage(cause, 'Could not save the synthetic report.'))
    } finally {
      setBusyAction('')
    }
  }

  return (
    <section className="medical-report-demo" aria-labelledby="medical-report-demo-title">
      <header>
        <p className="medical-report-demo-eyebrow">LOCAL DEMO ONLY</p>
        <h3 id="medical-report-demo-title">Medical report workflow</h3>
        <p>Review and save a fixed synthetic report fixture. This does not read files, interpret results, or provide medical advice.</p>
      </header>
      {!demoMode && <p className="medical-report-demo-note" role="note">The synthetic report workflow is disabled outside local demo mode.</p>}
      {!isAuthenticated && <p className="medical-report-demo-note" role="note">Sign in to test the local report consent flow.</p>}
      <label className="medical-report-demo-consent">
        <input
          type="checkbox"
          checked={consentGranted}
          disabled={!isAuthenticated || !demoMode || consentBusy}
          onChange={(event) => void updateConsent(event.target.checked)}
        />
        <span>
          <strong>Report storage consent</strong>
          <small>Required to create or save a synthetic report. Revoking clears saved demo reports.</small>
        </span>
      </label>
      {consentGranted && (
        <button
          type="button"
          disabled={!isAuthenticated || !demoMode || Boolean(busyAction)}
          onClick={() => void loadSyntheticReport()}
        >
          {busyAction === 'capture' ? 'Loading fixture…' : 'Load synthetic report fixture'}
        </button>
      )}
      {reportCapture && consentGranted && (
        <form className="medical-report-demo-review" onSubmit={(event) => void saveSyntheticReport(event)}>
          <div>
            <h4>Review before saving</h4>
            <p>This fixed fixture is for workflow testing only. No patient data or clinical measurements are collected.</p>
          </div>
          <dl>
            <div><dt>Patient</dt><dd>{reportCapture.patient_name}</dd></div>
            <div><dt>Report date</dt><dd>{reportCapture.report_date}</dd></div>
            <div><dt>Lab</dt><dd>{reportCapture.lab_name}</dd></div>
            <div><dt>Report type</dt><dd>{reportCapture.report_type}</dd></div>
            {reportCapture.sections.flatMap((section) => section.tests.map((test) => (
              <div key={`${section.name}-${test.name}`}>
                <dt>{section.name} · {test.name}</dt>
                <dd>{test.value} · {test.reference_range}</dd>
              </div>
            )))}
          </dl>
          <label className="medical-report-demo-confirm">
            <input
              type="checkbox"
              checked={reviewConfirmed}
              disabled={Boolean(busyAction)}
              onChange={(event) => setReviewConfirmed(event.target.checked)}
            />
            <span>I reviewed this synthetic fixture and consent to save it locally.</span>
          </label>
          <button type="submit" disabled={!reviewConfirmed || Boolean(busyAction)}>
            {busyAction === 'save' ? 'Saving…' : 'Confirm and save report'}
          </button>
        </form>
      )}
      {error && <p className="medical-report-demo-error" role="alert">{error}</p>}
      {message && <p className="medical-report-demo-message" role="status">{message}</p>}
      <div className="medical-report-demo-list" aria-label="Saved synthetic reports">
        <h4>Saved reports</h4>
        {!consentGranted
          ? <p>Grant consent to manage local demo reports.</p>
          : reports.length
            ? reports.map((report) => (
              <article key={report.id || report.report_id}>
                <strong>{report.report_type || 'Synthetic report'}</strong>
                <span>{report.lab_name || 'DEMO laboratory'} · {report.report_date || 'Date not recorded'}</span>
                <small>{report.status || 'Mock only'}</small>
              </article>
            ))
            : <p>No saved reports yet.</p>}
      </div>
      <p className="medical-report-demo-footnote">
        Mock reports stay in local demo storage and are deleted when consent is revoked. No report is sent to a clinician, lab, or health-record provider.
      </p>
    </section>
  )
}
