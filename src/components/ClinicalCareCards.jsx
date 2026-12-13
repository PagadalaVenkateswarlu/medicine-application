import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

export default function ClinicalCareCards({ isAuthenticated, demoMode = false }) {
  const [profiles, setProfiles] = useState([])
  const [activeProfile, setActiveProfile] = useState('')
  const [depletion, setDepletion] = useState(demoMode ? {
    items: [{ cabinet_item_id: 1, medicine_name: 'Synthetic medicine', strength: 'Demo', days_remaining: 4, refill_prompt: true }],
  } : null)
  const [polypharmacy, setPolypharmacy] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isAuthenticated || demoMode) return undefined
    apiRequest('/api/family-profiles')
      .then((response) => setProfiles(Array.isArray(response) ? response : []))
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Family profiles could not be loaded.'))
    return undefined
  }, [demoMode, isAuthenticated])

  async function loadDepletion(profileId = activeProfile) {
    if (demoMode) return
    setError('')
    try {
      const query = profileId ? `?family_profile_id=${encodeURIComponent(profileId)}` : ''
      setDepletion(await apiRequest(`/api/health/depletion-forecast${query}`))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Refill forecast could not be loaded.')
    }
  }

  async function runPolypharmacyAudit() {
    if (demoMode) {
      setPolypharmacy({
        active_medicine_count: 5,
        polypharmacy_threshold_crossed: true,
        duplicate_salts: [],
        geriatric_risk_items: [],
        requires_human_verification: true,
        confidence_score: 0.0,
        disclaimer: 'Synthetic demo only.',
      })
      return
    }
    setError('')
    try {
      setPolypharmacy(await apiRequest('/api/safety/polypharmacy-audit', {
        method: 'POST',
        body: { family_profile_id: activeProfile ? Number(activeProfile) : null },
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Medication review could not be generated.')
    }
  }

  if (!isAuthenticated && !demoMode) return null

  return (
    <section className="advanced-ai-card-grid" aria-label="Clinical care cards">
      {!demoMode && (
        <article className="advanced-ai-card">
          <p className="advanced-ai-card-eyebrow">Family profile</p>
          <h3>Family Profile Switcher</h3>
          <label>
            Active profile
            <select value={activeProfile} onChange={(event) => setActiveProfile(event.target.value)}>
              <option value="">Guardian / household</option>
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>{profile.name}</option>
              ))}
            </select>
          </label>
        </article>
      )}

      <article className="advanced-ai-card">
        <p className="advanced-ai-card-eyebrow">Refill forecast</p>
        <h3>Refill Countdown Banner</h3>
        {depletion?.items?.filter((item) => item.refill_prompt).map((item) => (
          <p key={item.cabinet_item_id}>
            {item.medicine_name}: about {item.days_remaining} days remaining. Confirm the next dose and pharmacy before ordering.
          </p>
        ))}
        {!demoMode && <button type="button" onClick={() => loadDepletion()} disabled={false}>Refresh forecast</button>}
      </article>

      <article className="advanced-ai-card">
        <p className="advanced-ai-card-eyebrow">Medication review</p>
        <h3>Polypharmacy Shield Card</h3>
        <button type="button" onClick={runPolypharmacyAudit}>Run human-reviewed audit</button>
        {polypharmacy && (
          <p>
            {polypharmacy.polypharmacy_threshold_crossed
              ? 'Five or more active medicines detected. '
              : 'No threshold result. '}
            This is not a stopping or substitution recommendation.
          </p>
        )}
      </article>

      <article className="advanced-ai-card">
        <p className="advanced-ai-card-eyebrow">Clinical review</p>
        <h3>Rx / Discharge / Pre-visit tools</h3>
        <p>Use the Rx Scanner, Discharge Decoder, and Pre-Visit Brief cards for draft extraction only. A pharmacist or clinician must verify every result.</p>
      </article>

      {error && <p role="alert" className="advanced-ai-card-error">{error}</p>}
    </section>
  )
}
