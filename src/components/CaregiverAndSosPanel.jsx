import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import ClinicQrPad from './ClinicQrPad'
import PushNotificationsOptIn from './PushNotificationsOptIn'
import VisionPillScanner from './VisionPillScanner'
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
  userId,
  onTriggerRefill,
}) {
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false)
  const [dashboardResult, setDashboardResult] = useState(null)
  const [checkInPending, setCheckInPending] = useState(false)
  const [checkInStatus, setCheckInStatus] = useState('')
  const sosData = getEmergencyCardData(activeProfile)
  const useLocalProfiles = DEMO_MODE || !isAuthenticated || !userId || isOffline
  const currentDashboard = dashboardResult?.userId === userId ? dashboardResult : null
  const dashboardMembers = useLocalProfiles
    ? (isOffline ? getLocalFallback(familyProfiles) : familyProfiles)
    : currentDashboard?.items || []
  const dashboardError = currentDashboard?.error || ''
  const dashboardLoading = !useLocalProfiles && !currentDashboard
  const weeklyDigest = currentDashboard?.weekly_digest || null

  async function requestCheckIn() {
    if (!weeklyDigest?.link_id || checkInPending) return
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

  useEffect(() => {
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    if (activeProfile) {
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
  }, [activeProfile])

  useEffect(() => {
    if (DEMO_MODE || !isAuthenticated || !userId || isOffline) return undefined

    const controller = new AbortController()
    apiRequest('/api/caregiver/dashboard', { signal: controller.signal })
      .then((result) => {
        setDashboardResult({
          userId,
          items: Array.isArray(result.items) ? result.items : [],
          error: '',
        })
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setDashboardResult({ userId, items: [], error: error.message })
        }
      })

    return () => controller.abort()
  }, [isAuthenticated, isOffline, userId])

  return (
    <div className="caregiver-sos-panel">
      {isOffline && (
        <div className="caregiver-sos-offline" role="status">
          Offline Mode Active — Showing locally cached Emergency SOS Card and schedule.
        </div>
      )}

      {sosData && (
        <section className="caregiver-sos-card" aria-labelledby="caregiver-sos-title">
          <div className="caregiver-sos-card-heading">
            <div>
              <span className="caregiver-sos-badge">Emergency SOS Medical Card</span>
              <h2 id="caregiver-sos-title">{sosData.fullName}</h2>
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

      {(isAuthenticated || DEMO_MODE) && (
        <>
          <VisionPillScanner isAuthenticated={isAuthenticated} offline={isOffline} />
          <ClinicQrPad isAuthenticated={isAuthenticated} offline={isOffline} />
          <PushNotificationsOptIn isAuthenticated={isAuthenticated} />
        </>
      )}

      <section className="caregiver-family-panel" aria-labelledby="caregiver-family-title">
        <h2 id="caregiver-family-title">Family Caregiver Co-Management</h2>
        {dashboardLoading && <p role="status">Loading consented caregiver links…</p>}
        {dashboardError && <p className="caregiver-family-error" role="alert">{dashboardError}</p>}
        {weeklyDigest && (
          <aside className="caregiver-weekly-digest" aria-labelledby="caregiver-weekly-digest-title">
            <div>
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
      </section>
    </div>
  )
}
