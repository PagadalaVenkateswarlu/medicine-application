import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

export default function ClinicalCareCards({ isAuthenticated, demoMode = false }) {
  const [profiles, setProfiles] = useState([])
  const [activeProfile, setActiveProfile] = useState(
    () => new URL(window.location.href).searchParams.get('profile') || '',
  )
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

  useEffect(() => {
    function syncDeepLink() {
      const url = new URL(window.location.href)
      setActiveProfile(url.searchParams.get('profile') || '')
      const tab = url.searchParams.get('tab')
      if (tab) {
        const cardId = ['scanner', 'discharge', 'polypharmacy', 'pathways', 'refill'].includes(tab)
          ? tab
          : ''
        window.requestAnimationFrame(() => {
          if (cardId) {
            const card = document.querySelector(`[data-clinical-card="${cardId}"]`)
            card?.closest('details')?.setAttribute('open', '')
            card?.scrollIntoView({
                block: 'start',
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 'auto'
                  : 'smooth',
              })
          }
        })
      }
    }
    syncDeepLink()
    window.addEventListener('popstate', syncDeepLink)
    return () => window.removeEventListener('popstate', syncDeepLink)
  }, [])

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
        <article className="advanced-ai-card" data-clinical-card="refill">
          <p className="advanced-ai-card-eyebrow">Family profile</p>
          <h3>Family Profile Switcher</h3>
          <label>
            Active profile
            <select value={activeProfile} onChange={(event) => {
              const profile = event.target.value
              setActiveProfile(profile)
              const url = new URL(window.location.href)
              if (profile) url.searchParams.set('profile', profile)
              else url.searchParams.delete('profile')
              window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`)
            }}>
              <option value="">Guardian / household</option>
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>{profile.name}</option>
              ))}
            </select>
          </label>
        </article>
      )}

      <article className="advanced-ai-card" data-clinical-card="refill">
        <p className="advanced-ai-card-eyebrow">Refill forecast</p>
        <h3>Refill Countdown Banner</h3>
        {depletion?.items?.filter((item) => item.refill_prompt).map((item) => (
          <p key={item.cabinet_item_id}>
            {item.medicine_name}: about {item.days_remaining} days remaining. Confirm the next dose and pharmacy before ordering.
          </p>
        ))}
        {!demoMode && <button type="button" onClick={() => loadDepletion()} disabled={false}>Refresh forecast</button>}
      </article>

      <article className="advanced-ai-card" data-clinical-card="polypharmacy">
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

      <article className="advanced-ai-card" data-clinical-card="scanner">
        <p className="advanced-ai-card-eyebrow">Clinical review</p>
        <h3>Rx Scanner / Pre-Visit tools</h3>
        <p>Use draft extraction only. A pharmacist or clinician must verify every result.</p>
      </article>

      <article className="advanced-ai-card" data-clinical-card="discharge">
        <p className="advanced-ai-card-eyebrow">Discharge decoder</p>
        <h3>Post-discharge document review</h3>
        <p>Decoded medicines, taper schedules, follow-up dates, and red flags require clinician verification.</p>
      </article>

      <article className="advanced-ai-card" data-clinical-card="pathways">
        <p className="advanced-ai-card-eyebrow">Post-discharge tracker</p>
        <h3>Recovery pathways</h3>
        <p>Use the care pathway check-in template for structured monitoring, not diagnosis or treatment changes.</p>
      </article>

      {error && <p role="alert" className="advanced-ai-card-error">{error}</p>}
    </section>
  )
}
