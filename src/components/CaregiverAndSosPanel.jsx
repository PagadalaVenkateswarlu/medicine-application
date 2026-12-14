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
const DEMO_WEEKLY_DIGEST = {
  priority: 'REVIEW',
  reason: 'THREE_CONSECUTIVE_EVENING_REMINDER_GAPS',
  consecutive_evening_gaps: 3,
  percentage_point_drop: null,
  disclaimer: 'Synthetic example only. No real caregiver link or adherence records were read.',
}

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
  const [caregiverUid, setCaregiverUid] = useState('')
  const [patientUid, setPatientUid] = useState('')
  const [relationshipLabel, setRelationshipLabel] = useState('Family')
  const [linkRequestStatus, setLinkRequestStatus] = useState('')
  const [linkRequestPending, setLinkRequestPending] = useState(false)
  const sosData = getEmergencyCardData(activeProfile)
  const useLocalProfiles = demoMode || !isAuthenticated || !userId || isOffline
  const currentDashboard = dashboardResult?.userId === userId ? dashboardResult : null
  const dashboardMembers = useLocalProfiles
    ? (isOffline ? getLocalFallback(familyProfiles) : familyProfiles)
    : currentDashboard?.items || []
  const dashboardError = currentDashboard?.error || ''
  const dashboardLoading = !useLocalProfiles && !currentDashboard
  const weeklyDigest = demoMode ? DEMO_WEEKLY_DIGEST : currentDashboard?.weekly_digest || null

  async function requestCheckIn() {
    if (checkInPending) return
    if (demoMode) {
      setCheckInStatus('Synthetic demo only; no pharmacist, doctor, or caregiver was contacted.')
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
        setLinkRequestStatus('Synthetic preview only; no invitation or caregiver link was created.')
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
        setLinkRequestStatus('Synthetic preview only; no caregiver link was activated.')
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
            <h3>Invite a caregiver</h3>
            <label>Caregiver account ID
              <input required maxLength={128} value={caregiverUid} onChange={(event) => setCaregiverUid(event.target.value)} autoComplete="off" />
            </label>
            <button type="submit" disabled={linkRequestPending || !isAuthenticated && !demoMode}>
              {linkRequestPending ? 'Sending…' : demoMode ? 'Preview invitation' : 'Send patient invitation'}
            </button>
          </form>
          <form onSubmit={(event) => void acceptCaregiverInvite(event)}>
            <h3>Accept an invitation</h3>
            <label>Inviting patient account ID
              <input required maxLength={128} value={patientUid} onChange={(event) => setPatientUid(event.target.value)} autoComplete="off" />
            </label>
            <label>Relationship
              <input required maxLength={64} value={relationshipLabel} onChange={(event) => setRelationshipLabel(event.target.value)} />
            </label>
            <button type="submit" disabled={linkRequestPending || !isAuthenticated && !demoMode}>
              {linkRequestPending ? 'Accepting…' : demoMode ? 'Preview acceptance' : 'Accept patient invitation'}
            </button>
          </form>
        </div>
        <p className="caregiver-link-consent-note">A patient must invite the caregiver first. Accepting an invitation does not create patient consent or reveal profile details by itself.</p>
        {linkRequestStatus && <p role="status">{linkRequestStatus}</p>}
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
            <button type="button" onClick={requestCheckIn} disabled={checkInPending}>
              {checkInPending ? 'Recording request…' : 'Request Pharmacist / Doctor Check-In'}
            </button>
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
                  <button
                    type="button"
                    onClick={() => onTriggerRefill?.(member)}
                  >
                    {DEMO_MODE ? 'Preview refill (demo only)' : 'Find refill options'}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>}
    </div>
  )
}
