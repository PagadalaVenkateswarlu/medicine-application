import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import ClinicQrPad from './ClinicQrPad'
import PushNotificationsOptIn from './PushNotificationsOptIn'
import VisionPillScanner from './VisionPillScanner'
import BrandMark from './ui/BrandMark'
import './CaregiverAndSosPanel.css'

const SOS_STORAGE_KEY = 'med_app_offline_sos_v1'
const DEMO_MODE = import.meta.env.VITE_DEMO_BUILD === 'true'
  || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
const OFFLINE_FAMILY_FIXTURES = [{
  id: 'offline-family-sample',
  name: 'Offline sample (not a linked profile)',
  city: null,
  adherencePct: null,
  daysOfStockLeft: null,
  nextRefillTotal: null,
}]
function getLocalFallback(profiles) {
  return profiles.length ? profiles : OFFLINE_FAMILY_FIXTURES
}

function getEmergencyCardData(profile) {
  if (profile) {
    return {
      fullName: profile.name,
      bloodGroup: profile.bloodGroup || 'Not Set',
      allergies: profile.allergies || ['None recorded'],
      criticalMeds: profile.activeMedicines || [],
      emergencyContact: profile.emergencyContact || '',
      abhaAddress: profile.abhaAddress || 'Not Linked',
      updatedAt: new Date().toLocaleDateString('en-IN'),
    }
  }

  try {
    const cached = localStorage.getItem(SOS_STORAGE_KEY)
    return cached ? JSON.parse(cached) : null
  } catch {
    return null
  }
}

export default function CaregiverAndSosPanel({
  activeProfile,
  familyProfiles = [],
  isAuthenticated = false,
  demoMode = DEMO_MODE,
  userId,
  onTriggerRefill,
  showSosCard = true,
  showCareManagement = true,
  showScanner = true,
  showClinicQr = true,
  showPushNotifications = true,
}) {
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false)
  const [dashboardResult, setDashboardResult] = useState(null)
  const [checkInPending, setCheckInPending] = useState(false)
  const [checkInStatus, setCheckInStatus] = useState('')
  const [caregiverUid, setCaregiverUid] = useState(() => demoMode ? 'DEMO-CAREGIVER-001' : '')
  const [patientUid, setPatientUid] = useState(() => demoMode ? 'local-demo-customer' : '')
  const [relationshipLabel, setRelationshipLabel] = useState('Family')
  const [linkRequestStatus, setLinkRequestStatus] = useState('')
  const [linkRequestPending, setLinkRequestPending] = useState(false)
  const [caregiverAlertsConsent, setCaregiverAlertsConsent] = useState(false)
  const [mockInvites, setMockInvites] = useState([])
  const [mockAlerts, setMockAlerts] = useState([])
  const [mockLinkPending, setMockLinkPending] = useState(false)
  const sosData = getEmergencyCardData(activeProfile)
  const useLocalProfiles = demoMode || !isAuthenticated || !userId || isOffline
  const currentDashboard = dashboardResult?.userId === userId ? dashboardResult : null
  const dashboardMembers = demoMode
    ? currentDashboard?.items || []
    : useLocalProfiles
      ? (isOffline ? getLocalFallback(familyProfiles) : familyProfiles)
    : currentDashboard?.items || []
  const dashboardError = currentDashboard?.error || ''
  const dashboardLoading = !useLocalProfiles && !currentDashboard
  const weeklyDigest = currentDashboard?.weekly_digest || null

  async function requestCheckIn() {
    if (checkInPending) return
    if (demoMode) {
      if (!weeklyDigest?.link_id) {
        setCheckInStatus('Accept the synthetic invitation and explicitly share reminder summary before testing an alert.')
        return
      }
      setCheckInPending(true)
      setCheckInStatus('')
      try {
        const result = await apiRequest(`/api/caregiver/links/${encodeURIComponent(weeklyDigest.link_id)}/alerts`, {
          method: 'POST',
          body: { kind: 'check_in' },
        })
        setCheckInStatus(result.message)
        await refreshMockCaregiverData()
      } catch (error) {
        setCheckInStatus(error instanceof Error ? error.message : 'The synthetic alert could not be created.')
      } finally {
        setCheckInPending(false)
      }
      return
    }
    if (!weeklyDigest?.link_id) return
    setCheckInPending(true)
    setCheckInStatus('')
    try {
      const result = await apiRequest(`/api/caregiver/links/${encodeURIComponent(weeklyDigest.link_id)}/check-in-request`, {
        method: 'POST',
      })
      setCheckInStatus(result.message || 'The request was recorded.')
    } catch (error) {
      setCheckInStatus(error instanceof Error ? error.message : 'The check-in request could not be recorded.')
    } finally {
      setCheckInPending(false)
    }
  }

  async function submitCaregiverInvite(event) {
    event.preventDefault()
    if (linkRequestPending) return
    setLinkRequestPending(true)
    setLinkRequestStatus('')
    try {
      if (demoMode) {
        if (!isAuthenticated) throw new Error('Sign in as the local mock customer before creating a synthetic invitation.')
        const invite = await apiRequest('/api/caregiver/invitations', {
          method: 'POST',
          body: { caregiver_uid: caregiverUid.trim() },
        })
        setLinkRequestStatus(`Synthetic invitation ${invite.id} is pending. No real account was contacted.`)
        await refreshMockCaregiverData()
        return
      }
      const result = await apiRequest('/api/caregiver/invitations', {
        method: 'POST',
        body: { caregiver_uid: caregiverUid.trim() },
      })
      setLinkRequestStatus(`Invitation request recorded (${result.status}). Ask the caregiver to sign in and accept it.`)
      setCaregiverUid('')
    } catch (error) {
      setLinkRequestStatus(error instanceof Error ? error.message : 'The invitation could not be sent.')
    } finally {
      setLinkRequestPending(false)
    }
  }

  async function acceptCaregiverInvite(event) {
    event.preventDefault()
    if (linkRequestPending) return
    setLinkRequestPending(true)
    setLinkRequestStatus('')
    try {
      if (demoMode) {
        if (!isAuthenticated) throw new Error('Sign in as the local mock customer before simulating acceptance.')
        const result = await apiRequest('/api/caregiver/links', {
          method: 'POST',
          body: { patient_uid: patientUid.trim(), relationship_label: relationshipLabel.trim() },
        })
        setLinkRequestStatus(`Synthetic caregiver acceptance recorded (${result.consent_status}). No account was verified or health data shared.`)
        await refreshMockCaregiverData()
        return
      }
      const result = await apiRequest('/api/caregiver/links', {
        method: 'POST',
        body: {
          patient_uid: patientUid.trim(),
          relationship_label: relationshipLabel.trim(),
        },
      })
      setLinkRequestStatus(`Caregiver invitation ${result.consent_status === 'ACTIVE' ? 'accepted' : 'updated'}.`)
      setPatientUid('')
    } catch (error) {
      setLinkRequestStatus(error instanceof Error ? error.message : 'The caregiver invitation could not be accepted.')
    } finally {
      setLinkRequestPending(false)
    }
  }

  async function refreshMockCaregiverData() {
    const [dashboard, invitations, consents] = await Promise.all([
      apiRequest('/api/caregiver/dashboard'),
      apiRequest('/api/caregiver/invitations'),
      apiRequest('/api/customer/consents'),
    ])
    setCaregiverAlertsConsent(consents.some((record) => record.purpose === 'caregiver_alerts' && record.granted))
    setMockInvites(invitations)
    setMockAlerts(dashboard.alerts || [])
    setDashboardResult({
      userId,
      items: Array.isArray(dashboard.items) ? dashboard.items : [],
      weekly_digest: dashboard.weekly_digest || null,
      links: dashboard.links || [],
      error: '',
    })
  }

  async function setMockAlertConsent(granted) {
    setLinkRequestPending(true)
    setLinkRequestStatus('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'caregiver_alerts', granted, notice_version: 'caregiver-alerts-demo-v1' },
      })
      setCaregiverAlertsConsent(granted)
      setLinkRequestStatus(granted
        ? 'Synthetic in-app alert simulation enabled. No push, SMS, or WhatsApp messages will be sent.'
        : 'Synthetic alert permission disabled.')
    } catch (error) {
      setLinkRequestStatus(error instanceof Error ? error.message : 'Alert permission could not be updated.')
    } finally {
      setLinkRequestPending(false)
    }
  }

  async function setMockShareScope(link, scope, granted) {
    const scopes = new Set(link.consent_scopes || [])
    if (granted) scopes.add(scope)
    else scopes.delete(scope)
    setMockLinkPending(true)
    setLinkRequestStatus('')
    try {
      await apiRequest(`/api/caregiver/links/${encodeURIComponent(link.id)}/consent`, {
        method: 'PUT',
        body: { scopes: [...scopes] },
      })
      await refreshMockCaregiverData()
      setLinkRequestStatus('Synthetic sharing choices saved. You can revoke them at any time.')
    } catch (error) {
      setLinkRequestStatus(error instanceof Error ? error.message : 'Synthetic sharing choices could not be saved.')
    } finally {
      setMockLinkPending(false)
    }
  }

  async function revokeMockInvite(invite) {
    setMockLinkPending(true)
    setLinkRequestStatus('')
    try {
      await apiRequest(`/api/caregiver/invitations/${encodeURIComponent(invite.id)}/revoke`, {
        method: 'PATCH',
        body: {},
      })
      await refreshMockCaregiverData()
      setLinkRequestStatus('Synthetic caregiver link revoked and its optional sharing scopes cleared.')
    } catch (error) {
      setLinkRequestStatus(error instanceof Error ? error.message : 'The synthetic caregiver link could not be revoked.')
    } finally {
      setMockLinkPending(false)
    }
  }

  useEffect(() => {
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    if (showSosCard && activeProfile && !demoMode) {
      try {
        localStorage.setItem(SOS_STORAGE_KEY, JSON.stringify(getEmergencyCardData(activeProfile)))
      } catch {
        // The panel remains usable when browser storage is unavailable.
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [activeProfile, demoMode, showSosCard])

  useEffect(() => {
    if (!showCareManagement || demoMode || !isAuthenticated || !userId || isOffline) return undefined

    const controller = new AbortController()
    apiRequest('/api/caregiver/dashboard', { signal: controller.signal })
      .then((result) => {
        setDashboardResult({
          userId,
          items: Array.isArray(result.items) ? result.items : [],
          weekly_digest: result.weekly_digest || null,
          error: '',
        })
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setDashboardResult({ userId, items: [], error: error.message })
        }
      })

    return () => controller.abort()
  }, [demoMode, isAuthenticated, isOffline, showCareManagement, userId])

  useEffect(() => {
    if (!showCareManagement || !demoMode || !isAuthenticated) return undefined
    let active = true
    Promise.all([
      apiRequest('/api/caregiver/dashboard'),
      apiRequest('/api/caregiver/invitations'),
      apiRequest('/api/customer/consents'),
    ]).then(([dashboard, invitations, consents]) => {
      if (!active) return
      setCaregiverAlertsConsent(consents.some((record) => record.purpose === 'caregiver_alerts' && record.granted))
      setMockInvites(invitations)
      setMockAlerts(dashboard.alerts || [])
      setDashboardResult({
        userId,
        items: Array.isArray(dashboard.items) ? dashboard.items : [],
        weekly_digest: dashboard.weekly_digest || null,
        links: dashboard.links || [],
        error: '',
      })
    }).catch((error) => {
      if (active && error.name !== 'AbortError') setDashboardResult({ userId, items: [], error: error.message })
    })
    return () => { active = false }
  }, [demoMode, isAuthenticated, showCareManagement, userId])

  return (
    <div className="caregiver-sos-panel">
      {showSosCard && isOffline && (
        <div className="caregiver-sos-offline" role="status">
          Offline Mode Active — Showing locally cached Emergency SOS Card and schedule.
        </div>
      )}

      {showSosCard && sosData && (
        <section className="caregiver-sos-card" aria-labelledby="caregiver-sos-title">
          <div className="caregiver-sos-card-heading">
            <div className="caregiver-sos-identity">
              <BrandMark className="caregiver-sos-brand-mark" decorative />
              <div>
                <span className="caregiver-sos-badge">Emergency SOS Medical Card</span>
                <h2 id="caregiver-sos-title">{sosData.fullName}</h2>
              </div>
            </div>
            <div className="caregiver-sos-blood">
              <span>Blood Group</span>
              <strong>{sosData.bloodGroup}</strong>
            </div>
          </div>
          <div className="caregiver-sos-grid">
            <div>
              <strong>Known Drug Allergies</strong>
              <p>{sosData.allergies.join(', ')}</p>
            </div>
            <div>
              <strong>ABHA Health ID</strong>
              <p>{sosData.abhaAddress}</p>
            </div>
            {sosData.emergencyContact && <div>
              <strong>Emergency Contact</strong>
              <p><a href={`tel:${sosData.emergencyContact.replace(/[^\d+]/g, '')}`}>{sosData.emergencyContact}</a></p>
            </div>}
            <div className="caregiver-sos-medicines">
              <strong>Active Critical Medications</strong>
              {sosData.criticalMeds.length > 0 ? (
                <ul>
                  {sosData.criticalMeds.map((med, index) => (
                    <li key={`${med.name || 'medicine'}-${index}`}>
                      <strong>{med.name}</strong> ({med.strength}) — {med.schedule}
                    </li>
                  ))}
                </ul>
              ) : <p>No active medications synced</p>}
            </div>
          </div>
        </section>
      )}

      {(isAuthenticated || demoMode) && (
        <>
          {showScanner && <VisionPillScanner isAuthenticated={isAuthenticated} offline={isOffline} />}
          {showClinicQr && <ClinicQrPad isAuthenticated={isAuthenticated} offline={isOffline} />}
          {showPushNotifications && <PushNotificationsOptIn isAuthenticated={isAuthenticated} />}
        </>
      )}

      {showCareManagement && <section className="caregiver-family-panel" aria-labelledby="caregiver-family-title">
        <h2 id="caregiver-family-title">Family Caregiver Co-Management</h2>
        <div className="caregiver-link-actions">
          <form onSubmit={(event) => void submitCaregiverInvite(event)}>
            <h3>{demoMode ? 'Create a synthetic caregiver invitation' : 'Invite a caregiver'}</h3>
            <label>{demoMode ? 'Synthetic caregiver account ID' : 'Caregiver account ID'}
              <input required maxLength={128} value={caregiverUid || (demoMode ? 'DEMO-CAREGIVER-001' : '')} onChange={(event) => setCaregiverUid(event.target.value)} autoComplete="off" />
            </label>
            <button type="submit" disabled={linkRequestPending || !isAuthenticated}>
              {linkRequestPending ? 'Sending…' : demoMode ? 'Create synthetic invitation' : 'Send patient invitation'}
            </button>
          </form>
          <form onSubmit={(event) => void acceptCaregiverInvite(event)}>
            <h3>{demoMode ? 'Simulate caregiver acceptance' : 'Accept an invitation'}</h3>
            <label>{demoMode ? 'Synthetic patient account ID' : 'Inviting patient account ID'}
              <input required maxLength={128} value={patientUid || (demoMode ? 'local-demo-customer' : '')} onChange={(event) => setPatientUid(event.target.value)} autoComplete="off" />
            </label>
            <label>Relationship
              <input required maxLength={64} value={relationshipLabel} onChange={(event) => setRelationshipLabel(event.target.value)} />
            </label>
            <button type="submit" disabled={linkRequestPending || !isAuthenticated}>
              {linkRequestPending ? 'Accepting…' : demoMode ? 'Simulate acceptance' : 'Accept patient invitation'}
            </button>
          </form>
        </div>
        <p className="caregiver-link-consent-note">{demoMode
          ? 'Synthetic workflow only. Acceptance does not share health summaries. No real account is verified and no external alert is sent.'
          : 'A patient must invite the caregiver first. Accepting an invitation does not create patient consent or reveal profile details by itself.'}</p>
        {linkRequestStatus && <p role="status">{linkRequestStatus}</p>}
        {demoMode && <>
          <label className="caregiver-demo-alert-consent">
            <input type="checkbox" checked={caregiverAlertsConsent} disabled={linkRequestPending || !isAuthenticated} onChange={(event) => void setMockAlertConsent(event.target.checked)} />
            Allow synthetic in-app caregiver alert tests (no push, SMS, or WhatsApp)
          </label>
          {mockInvites.filter((invite) => invite.status === 'invited').map((invite) => <p key={invite.id} className="caregiver-demo-invite" role="status">{invite.id}: waiting for synthetic caregiver acceptance</p>)}
          {(currentDashboard?.links || []).filter((link) => link.status === 'active').map((link) => <article className="caregiver-demo-consent-card" key={link.id}>
            <h3>DEMO ONLY · {link.relationship_label} caregiver link</h3>
            <p>Choose which synthetic summaries to share. Acceptance alone shares nothing.</p>
            <label><input type="checkbox" checked={link.consent_scopes.includes('reminder_summary')} disabled={mockLinkPending} onChange={(event) => void setMockShareScope(link, 'reminder_summary', event.target.checked)} /> Share synthetic reminder summary</label>
            <label><input type="checkbox" checked={link.consent_scopes.includes('cabinet_summary')} disabled={mockLinkPending} onChange={(event) => void setMockShareScope(link, 'cabinet_summary', event.target.checked)} /> Share synthetic cabinet summary</label>
            {caregiverAlertsConsent && link.consent_scopes.includes('reminder_summary') && <button type="button" disabled={checkInPending || mockLinkPending} onClick={() => void requestCheckIn()}>Simulate in-app caregiver alert</button>}
            <button type="button" className="caregiver-demo-revoke" disabled={mockLinkPending} onClick={() => {
              const invite = mockInvites.find((item) => item.caregiver_uid === link.caregiver_uid && item.patient_uid === link.patient_uid && item.status !== 'revoked')
              if (invite) void revokeMockInvite(invite)
            }}>Revoke link &amp; sharing</button>
          </article>)}
          {mockAlerts.length > 0 && <section aria-label="Synthetic caregiver alert history">
            <h3>Mock alert history</h3>
            {mockAlerts.map((alert) => <p key={alert.id} role="status">{alert.id} · {alert.status} · {alert.message}</p>)}
          </section>}
        </>}
        {dashboardLoading && <p role="status">Loading consented caregiver links…</p>}
        {dashboardError && <p className="caregiver-family-error" role="alert">{dashboardError}</p>}
        {weeklyDigest && (
          <aside className="caregiver-weekly-digest" aria-labelledby="caregiver-weekly-digest-title">
            <div>
              {demoMode && <span className="advanced-ai-badge is-preview">Preview Mode</span>}
              <span className="caregiver-digest-priority">{weeklyDigest.priority} PRIORITY · WEEKLY DIGEST</span>
              <h3 id="caregiver-weekly-digest-title">A gentle check-in may help</h3>
              {weeklyDigest.reason === 'THREE_CONSECUTIVE_EVENING_REMINDER_GAPS'
                ? <p>{weeklyDigest.consecutive_evening_gaps} evening reminder opportunities had no take-log recorded.</p>
                : <p>Recorded reminder actions were down {weeklyDigest.percentage_point_drop} percentage points week over week.</p>}
              <p>{weeklyDigest.disclaimer}</p>
            </div>
            {!demoMode && <button type="button" onClick={requestCheckIn} disabled={checkInPending || !isAuthenticated}>
              {checkInPending ? 'Recording request…' : demoMode ? 'Simulate in-app caregiver alert' : 'Request Pharmacist / Doctor Check-In'}
            </button>}
            {checkInStatus && <p role="status">{checkInStatus}</p>}
          </aside>
        )}
        {!dashboardMembers.length && !dashboardLoading && !dashboardError ? (
          <p className="caregiver-family-empty">No family profiles linked. Add a synthetic profile only in demo mode.</p>
        ) : (
          <div className="caregiver-family-grid">
            {dashboardMembers.map((member) => (
              <article key={member.id} className="caregiver-family-card">
                <div className="caregiver-family-card-heading">
                  <strong>{member.name}</strong>
                  {member.adherencePct == null
                    ? <span className="review">7-day reminder logs unavailable</span>
                    : <span className={member.adherencePct >= 85 ? 'good' : 'review'}>{member.adherencePct}% of scheduled reminders logged</span>}
                </div>
                <p>
                  Location: {member.city || 'Not shared'} •{' '}
                  {member.daysOfStockLeft == null
                    ? 'Stock duration unavailable'
                    : `${member.daysOfStockLeft} days of stock remaining`}
                </p>
                {member.cabinetItemCount > 0 && (
                  <p>{member.cabinetItemCount} current cabinet items · {member.remainingQuantity || 0} recorded units</p>
                )}
                {((member.daysOfStockLeft != null && member.daysOfStockLeft <= 5)
                  || (DEMO_MODE && member.daysOfStockLeft != null && member.daysOfStockLeft <= 5)
                  || (member.cabinetItems?.length > 0)) && (
                  <div className="caregiver-family-card-footer">
                    <button
                      type="button"
                      onClick={() => onTriggerRefill?.(member)}
                    >
                      {DEMO_MODE ? 'Preview refill (demo only)' : 'Find refill options'}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>}
    </div>
  )
}
