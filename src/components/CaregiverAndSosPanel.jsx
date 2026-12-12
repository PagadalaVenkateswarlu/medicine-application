import { useEffect, useState } from 'react'
import './CaregiverAndSosPanel.css'

const SOS_STORAGE_KEY = 'med_app_offline_sos_v1'

export default function CaregiverAndSosPanel({ activeProfile, familyProfiles = [], onTriggerRefill }) {
  const [sosData, setSosData] = useState(null)
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false)

  useEffect(() => {
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    if (activeProfile) {
      const payload = {
        fullName: activeProfile.name,
        bloodGroup: activeProfile.bloodGroup || 'Not Set',
        allergies: activeProfile.allergies || ['None recorded'],
        criticalMeds: activeProfile.activeMedicines || [],
        emergencyContact: activeProfile.emergencyContact || '',
        abhaAddress: activeProfile.abhaAddress || 'Not Linked',
        updatedAt: new Date().toLocaleDateString('en-IN'),
      }
      try {
        localStorage.setItem(SOS_STORAGE_KEY, JSON.stringify(payload))
      } catch {
        // The panel remains usable when browser storage is unavailable.
      }
      setSosData(payload)
    } else {
      try {
        const cached = localStorage.getItem(SOS_STORAGE_KEY)
        if (cached) setSosData(JSON.parse(cached))
      } catch {
        setSosData(null)
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [activeProfile])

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

      <section className="caregiver-family-panel" aria-labelledby="caregiver-family-title">
        <h2 id="caregiver-family-title">Family Caregiver Co-Management</h2>
        {familyProfiles.length === 0 ? (
          <p className="caregiver-family-empty">No family profiles linked. Add a synthetic profile only in demo mode.</p>
        ) : (
          <div className="caregiver-family-grid">
            {familyProfiles.map((member) => (
              <article key={member.id} className="caregiver-family-card">
                <div className="caregiver-family-card-heading">
                  <strong>{member.name}</strong>
                  <span className={member.adherencePct >= 85 ? 'good' : 'review'}>
                    {member.adherencePct}% Weekly Adherence
                  </span>
                </div>
                <p>Location: {member.city} • {member.daysOfStockLeft} days of strips remaining</p>
                {member.daysOfStockLeft <= 5 && (
                  <button
                    type="button"
                    onClick={() => onTriggerRefill?.(member.id)}
                  >
                    One-Tap Refill & Pay ({member.nextRefillTotal})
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
