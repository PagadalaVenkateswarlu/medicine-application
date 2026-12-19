import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Camera, ChevronRight, CircleHelp, FileText, HeartPulse, Languages, ShieldCheck, Users } from 'lucide-react'
import { signOut as identityPlatformSignOut } from '@firebase/auth'
import { KpiStatCard, ModernSubTabs, StatusBadge, SlideOverDrawer } from '../components/ui/DashboardPrimitives'
import MedicineCabinet from '../MedicineCabinet'
import CaregiverAndSosPanel from '../components/CaregiverAndSosPanel'
import DoseTimelineCard from '../components/DoseTimelineCard'
import LongitudinalHealthCard from '../components/LongitudinalHealthCard'
import HomeVitalsCard from '../components/HomeVitalsCard'
import InteractionChecker from '../components/InteractionChecker'
import CustomerFeatureWorkbench from '../components/CustomerFeatureWorkbench'
import VisionPillScanner from '../components/VisionPillScanner'
import PushNotificationsOptIn from '../components/PushNotificationsOptIn'
import { apiRequest } from '../lib/api'
import { identityPlatformAuth } from '../lib/identityPlatform'
import { clearDevAuthSession, getDevAuthUser } from '../lib/devAuth'
import { isLocalDemoEnabled, isLocalDemoMode } from '../lib/localDemoMode'
import { pushAppView } from '../utils/platformNavigation'
import './HealthHubDashboard.css'

const tabs = [
  { id: 'cabinet', label: 'Daily Doses & Voice Log' },
  { id: 'labs', label: 'Lab Ranges & Rx Vault' },
  { id: 'sos', label: 'Family & Emergency SOS' },
  { id: 'privacy', label: 'Privacy & Consents' },
]

const HealthRecordShareDemo = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'
  ? lazy(() => import('../components/HealthRecordShareDemo'))
  : null
const MedicalReportDemo = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'
  ? lazy(() => import('../components/MedicalReportDemo'))
  : null

export default function HealthHubDashboard({ childrenSlots = {} }) {
  const devUser = getDevAuthUser()
  const currentUser = identityPlatformAuth?.currentUser
  const isAuthenticated = Boolean(devUser || currentUser)
  const demoMode = isLocalDemoEnabled()
  const localDemo = isLocalDemoMode()
  const userId = devUser?.uid || currentUser?.uid
  const [activeTab, setActiveTab] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('tab')
    return tabs.some((tab) => tab.id === requested) ? requested : 'cabinet'
  })
  const [cabinetItems, setCabinetItems] = useState([])
  const [caregiverLinks, setCaregiverLinks] = useState(0)
  const [caregiverInvitations, setCaregiverInvitations] = useState([])
  const [reminderLog, setReminderLog] = useState([])
  const [overviewLoading, setOverviewLoading] = useState(isAuthenticated)
  const [overviewError, setOverviewError] = useState('')
  const [familyProfiles, setFamilyProfiles] = useState([])
  const [familyProfilesLoading, setFamilyProfilesLoading] = useState(false)
  const [familyProfilesError, setFamilyProfilesError] = useState('')
  const [refillReview, setRefillReview] = useState(null)
  const [reportedTests, setReportedTests] = useState([])
  const [reportedTestsLoading, setReportedTestsLoading] = useState(false)
  const [reportedTestsError, setReportedTestsError] = useState('')
  const [reportedTestsNote, setReportedTestsNote] = useState('')
  const [auditEvents, setAuditEvents] = useState([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditError, setAuditError] = useState('')
  const [auditUnavailableNote, setAuditUnavailableNote] = useState('')
  const [revokingInvitationId, setRevokingInvitationId] = useState('')
  const [privacyMessage, setPrivacyMessage] = useState('')
  const [selectedMedicine, setSelectedMedicine] = useState(null)
  const [sosOpen, setSosOpen] = useState(false)
  const [eraseBusy, setEraseBusy] = useState(false)
  const [eraseResult, setEraseResult] = useState(null)
  const [eraseError, setEraseError] = useState('')
  const [aiChatConsent, setAiChatConsent] = useState(false)
  const [cabinetPhotoConsent, setCabinetPhotoConsent] = useState(false)
  const [consentBusy, setConsentBusy] = useState('')
  const [scanOpen, setScanOpen] = useState(false)

  useEffect(() => {
    if (!isAuthenticated) {
      setCabinetItems([])
      setCaregiverLinks(0)
      setCaregiverInvitations([])
      setReminderLog([])
      setAiChatConsent(false)
      setCabinetPhotoConsent(false)
      setRefillReview(null)
      setOverviewLoading(false)
      return undefined
    }
    const controller = new AbortController()
    async function loadOverview() {
      setOverviewLoading(true)
      setOverviewError('')
      setCabinetItems([])
      setCaregiverLinks(0)
      setCaregiverInvitations([])
      setReminderLog([])
      setAiChatConsent(false)
      setCabinetPhotoConsent(false)
      try {
        const consents = await apiRequest('/api/customer/consents', { signal: controller.signal })
        if (controller.signal.aborted) return
        if (!Array.isArray(consents)) throw new Error('Consent status could not be verified.')
        const granted = (purpose) => consents.some((record) => record.purpose === purpose && record.granted)
        const [items, invitations, reminders] = await Promise.all([
          granted('medicine_cabinet') ? apiRequest('/api/medicine-cabinet', { signal: controller.signal }) : Promise.resolve([]),
          apiRequest('/api/caregiver/invitations', { signal: controller.signal }),
          granted('medication_reminders') ? apiRequest('/api/customer/reminders', { signal: controller.signal }) : Promise.resolve({ reminders: [] }),
        ])
        if (controller.signal.aborted) return
        const reminderItems = Array.isArray(reminders) ? reminders : reminders.reminders
        if (!Array.isArray(items) || !Array.isArray(invitations) || !Array.isArray(reminderItems)) {
          throw new Error('The Health Hub summary service returned an invalid response.')
        }
        setAiChatConsent(granted('ai_chat'))
        setCabinetPhotoConsent(granted('medicine_cabinet_photo'))
        setCabinetItems(items)
        setCaregiverInvitations(invitations)
        setCaregiverLinks(invitations.filter((invite) => invite.status === 'accepted').length)
        setReminderLog(reminderItems)
      } catch (cause) {
        if (cause.name !== 'AbortError') {
          setOverviewError(cause instanceof Error ? cause.message : 'Health Hub summary could not be loaded.')
        }
      } finally {
        if (!controller.signal.aborted) setOverviewLoading(false)
      }
    }
    void loadOverview()
    return () => controller.abort()
  }, [isAuthenticated, userId])

  useEffect(() => {
    if (!isAuthenticated || activeTab !== 'sos') {
      setFamilyProfiles([])
      setFamilyProfilesError('')
      setFamilyProfilesLoading(false)
      return undefined
    }
    const controller = new AbortController()
    setFamilyProfiles([])
    setFamilyProfilesLoading(true)
    setFamilyProfilesError('')
    apiRequest('/api/family-profiles', { signal: controller.signal })
      .then((profiles) => {
        if (controller.signal.aborted) return
        if (!Array.isArray(profiles)) throw new Error('The family profile service returned an invalid response.')
        setFamilyProfiles(profiles)
      })
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          setFamilyProfilesError(cause instanceof Error ? cause.message : 'Family profiles could not be loaded.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setFamilyProfilesLoading(false)
      })
    return () => controller.abort()
  }, [activeTab, isAuthenticated, userId])

  useEffect(() => {
    if (!isAuthenticated || activeTab !== 'labs') {
      setReportedTests([])
      setReportedTestsError('')
      setReportedTestsNote('')
      setReportedTestsLoading(false)
      return undefined
    }
    if (localDemo) {
      setReportedTests([])
      setReportedTestsNote('Isolated local demo reports are synthetic and do not provide clinical reference ranges.')
      setReportedTestsLoading(false)
      return undefined
    }
    const controller = new AbortController()
    async function loadReportedTests() {
      setReportedTestsLoading(true)
      setReportedTests([])
      setReportedTestsError('')
      setReportedTestsNote('')
      try {
        const consents = await apiRequest('/api/customer/consents', { signal: controller.signal })
        if (controller.signal.aborted) return
        if (!Array.isArray(consents)) throw new Error('Consent status could not be verified.')
        if (!consents.some((record) => record.purpose === 'medical_reports' && record.granted)) {
          setReportedTests([])
          setReportedTestsNote('Medical-report consent is not active; report-based range bars are unavailable.')
          return
        }
        const reports = await apiRequest('/api/medical-reports', { signal: controller.signal })
        if (!Array.isArray(reports)) throw new Error('The medical report service returned an invalid list.')
        const confirmedReports = reports.filter((report) => report.confirmed_at).slice(0, 5)
        const details = await Promise.all(confirmedReports.map((report) =>
          apiRequest(`/api/medical-reports/${encodeURIComponent(report.id)}`, { signal: controller.signal }),
        ))
        if (controller.signal.aborted) return
        const tests = details.flatMap((report, index) => {
          if (!Array.isArray(report.tests) || !Array.isArray(report.sections)) {
            throw new Error('A medical report returned invalid test details.')
          }
          const sectionTests = (report.sections || []).flatMap((section) => section.tests || [])
          return [...(report.tests || []), ...sectionTests].map((test) => ({
            ...test,
            report_date: report.report_date || confirmedReports[index].report_date,
          }))
        }).sort((left, right) => String(right.report_date || '').localeCompare(String(left.report_date || '')))
        setReportedTests(tests)
        if (tests.length === 0) setReportedTestsNote('No confirmed reports are available with measured lab values.')
      } catch (cause) {
        if (cause.name !== 'AbortError') {
          setReportedTestsError(cause instanceof Error ? cause.message : 'Report reference ranges could not be loaded.')
        }
      } finally {
        if (!controller.signal.aborted) setReportedTestsLoading(false)
      }
    }
    void loadReportedTests()
    return () => controller.abort()
  }, [activeTab, isAuthenticated, localDemo, userId])

  useEffect(() => {
    if (!isAuthenticated || activeTab !== 'privacy') {
      setAuditEvents([])
      setAuditError('')
      setAuditUnavailableNote('')
      setAuditLoading(false)
      return undefined
    }
    if (localDemo) {
      setAuditEvents([])
      setAuditUnavailableNote('The isolated local demo does not model viewer audit events; no sample access entries are shown.')
      return undefined
    }
    const controller = new AbortController()
    setAuditLoading(true)
    setAuditEvents([])
    setAuditError('')
    setAuditUnavailableNote('')
    apiRequest('/api/customer/audit', { signal: controller.signal })
      .then((events) => {
        if (controller.signal.aborted) return
        if (!Array.isArray(events)) throw new Error('The audit service returned an invalid event list.')
        setAuditEvents(events)
      })
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          setAuditError(cause instanceof Error ? cause.message : 'Recorded data activity could not be loaded.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setAuditLoading(false)
      })
    return () => controller.abort()
  }, [activeTab, isAuthenticated, localDemo, userId])

  useEffect(() => {
    const sync = () => {
      const requested = new URLSearchParams(window.location.search).get('tab')
      if (tabs.some((tab) => tab.id === requested)) setActiveTab(requested)
    }
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  function selectTab(id) {
    setActiveTab(id)
    pushAppView({ tab: id, workspace: 'health-hub' })
  }

  async function signOut() {
    if (devUser) clearDevAuthSession()
    if (identityPlatformAuth) await identityPlatformSignOut(identityPlatformAuth)
    window.location.replace('/account')
  }

  const reminderCount = useMemo(() => reminderLog.filter((entry) =>
    entry?.status === 'Taken'
  ).length, [reminderLog])
  const adherenceScore = useMemo(() => {
    const recent = reminderLog.slice(-7)
    if (!recent.length) return null
    const scheduled = recent.filter((entry) => entry?.status).length
    if (!scheduled) return null
    return Math.round((recent.filter((entry) => entry.status === 'Taken').length / scheduled) * 100)
  }, [reminderLog])
  const adherenceStreak = useMemo(() => {
    const takenDates = new Set(reminderLog
      .filter((entry) => entry?.status === 'Taken')
      .map((entry) => {
        const raw = entry.taken_at || entry.completed_at || entry.updated_at || entry.created_at
        const date = raw ? new Date(raw) : null
        return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null
      })
      .filter(Boolean))
    if (!takenDates.size) return 0
    let count = 0
    const cursor = new Date()
    for (;;) {
      const key = cursor.toISOString().slice(0, 10)
      if (!takenDates.has(key)) break
      count += 1
      cursor.setUTCDate(cursor.getUTCDate() - 1)
    }
    return count
  }, [reminderLog])
  const wellnessPoints = Math.min(100, reminderCount * 10)

  async function runErasureDryRun() {
    if (!window.confirm('Run a DPDP erasure dry run? No account data is deleted when the server is in dry-run mode.')) return
    setEraseBusy(true)
    setEraseError('')
    setEraseResult(null)
    try {
      setEraseResult(await apiRequest('/api/privacy/self-erase', {
        method: 'POST',
        body: { confirmation: 'ERASE MY ACCOUNT' },
      }))
    } catch (cause) {
      setEraseError(cause instanceof Error ? cause.message : 'The erasure dry run could not be completed.')
    } finally {
      setEraseBusy(false)
    }

  }

  async function setExplicitConsent(purpose, granted) {
    if (purpose === 'medicine_cabinet_photo' && !granted
      && !window.confirm('Revoke photo consent and permanently delete saved cabinet photos?')) return
    if (!isAuthenticated) {
      setEraseError('Sign in before changing protected health consent.')
      return
    }
    setConsentBusy(purpose)
    setEraseError('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: {
          purpose,
          granted,
          notice_version: `${purpose}-health-hub-v1`,
        },
      })
      if (purpose === 'ai_chat') setAiChatConsent(granted)
      if (purpose === 'medicine_cabinet_photo') setCabinetPhotoConsent(granted)
    } catch (cause) {
      setEraseError(cause instanceof Error ? cause.message : 'The consent change could not be saved.')
    } finally {
      setConsentBusy('')
    }
  }

  async function revokeCaregiverAccess(invitation) {
    if (revokingInvitationId) return
    setRevokingInvitationId(String(invitation.id))
    setPrivacyMessage('')
    setEraseError('')
    try {
      await apiRequest(`/api/caregiver/invitations/${encodeURIComponent(invitation.id)}/revoke`, {
        method: 'PATCH',
        body: {},
      })
      setCaregiverInvitations((current) => current.map((item) => item.id === invitation.id
        ? { ...item, status: 'revoked' }
        : item))
      setCaregiverLinks((current) => Math.max(0, current - (invitation.status === 'accepted' ? 1 : 0)))
      setPrivacyMessage('Caregiver access revoked and sharing scopes cleared.')
    } catch (cause) {
      setEraseError(cause instanceof Error ? cause.message : 'Caregiver access could not be revoked.')
    } finally {
      setRevokingInvitationId('')
    }
  }

  function startRefillReview(profile) {
    setRefillReview(profile)
  }

  const refillItems = refillReview
    ? Array.isArray(refillReview.current_medicines)
      ? refillReview.current_medicines
      : (refillReview.cabinetItems || []).map((item) => [item.medicine_name, item.strength].filter(Boolean).join(' · '))
    : []

  return (
    <main className="health-hub-dashboard">
      <header className="health-hub-heading">
        <div>
          <span className="health-hub-eyebrow">PRIVATE HEALTH HUB</span>
          <h1>Your care, in one calm view.</h1>
          <p>Cabinet, reminder, caregiver, and privacy controls remain consent-gated.</p>
        </div>
        <div className="health-hub-heading-actions">
          <button type="button" className="secondary-button" onClick={() => setScanOpen(true)}><Camera size={16} /> Scan Strip / Batch</button>
          <button type="button" className="health-sos-button" onClick={() => setSosOpen(true)}>
            SOS 112 / 108
          </button>
        </div>
      </header>

      <section className="health-hub-streak-banner" aria-label="Wellness and adherence summary">
        <div>
          <span>7-DAY ADHERENCE</span>
          <strong>{adherenceScore == null ? 'No logs yet' : `${adherenceScore}%`}</strong>
          <small>{reminderCount ? `${reminderCount} doses recorded` : 'Confirm doses to begin tracking'}</small>
        </div>
        <div className="health-hub-streak-actions">
          <span className="health-hub-streak-badge">Streak · {adherenceStreak} day{adherenceStreak === 1 ? '' : 's'}</span>
          <span className="health-hub-streak-badge">{wellnessPoints} PTS</span>
          <button type="button" onClick={() => selectTab('cabinet')}>Log dose</button>
          <button type="button" onClick={() => setSosOpen(true)}>SOS</button>
        </div>
      </section>

      <nav className="health-hub-profile-settings" aria-label="Health profile and settings">
        {[
          { label: 'My Prescriptions', href: '/cabinet', Icon: FileText },
          { label: 'Family Profiles', href: '/health-hub?tab=sos', Icon: Users },
          { label: 'DPDP Privacy Log', href: '/health-hub?tab=privacy', Icon: ShieldCheck },
          { label: 'Language & Text Size', href: '/account', Icon: Languages },
          { label: 'Help & SOS', href: '/health-hub?tab=sos', Icon: CircleHelp },
        ].map(({ label, href, Icon }) => (
          <a href={href} key={label}>
            <span className="health-hub-settings-icon"><Icon size={18} aria-hidden="true" /></span>
            <strong>{label}</strong>
            <ChevronRight size={18} aria-hidden="true" />
          </a>
        ))}
        <button type="button" className="health-hub-signout" onClick={() => void signOut()}>
          Sign Out
        </button>
      </nav>

      <section className="health-hub-kpis" aria-label="Health hub metrics">
        <KpiStatCard label="Private cabinet items" value={cabinetItems.length} delta={cabinetItems.length ? 'Private' : 'Empty'} deltaTone="safe" caption="Consent-protected" onClick={() => selectTab('cabinet')} />
        <KpiStatCard label="Doses marked today" value={reminderCount} delta={reminderCount ? 'Recorded' : 'No logs'} deltaTone="safe" caption="Confirmation logs only" onClick={() => selectTab('cabinet')} />
        <KpiStatCard label="Active caregiver links" value={caregiverLinks} delta={caregiverLinks ? 'Linked' : 'None'} deltaTone="safe" caption="Patient-controlled" onClick={() => selectTab('sos')} />
        <KpiStatCard label="Privacy controls" value="Review" delta="Consent" deltaTone="safe" caption="Manage access and data" onClick={() => selectTab('privacy')} />
      </section>
      {overviewLoading && <p role="status">Loading your private Health Hub summary…</p>}
      {overviewError && <p className="health-hub-error" role="alert">{overviewError}</p>}

      <ModernSubTabs
        label="Health hub sections"
        value={activeTab}
        onChange={selectTab}
        tabs={tabs}
      />

      {activeTab === 'cabinet' && (
        <section className="health-hub-card-grid" aria-label="Cabinet and daily doses">
          {childrenSlots.medicineCabinet || <MedicineCabinet />}
          {childrenSlots.doseTimeline || <DoseTimelineCard key={userId || 'guest'} userId={userId} isAuthenticated={isAuthenticated} demoMode={demoMode} />}
          {cabinetItems.length > 0 && (
            <div className="health-hub-medicine-grid">
              {cabinetItems.slice(0, 8).map((item) => (
                <button type="button" key={item.id} onClick={() => setSelectedMedicine(item)}>
                  <span>{item.name || item.medicine_name}</span>
                  <b className="tabular-clinical">{item.strength || 'Strength not recorded'}</b>
                  <small>Inspect pack details</small>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'labs' && (
        <section className="health-hub-card-grid" aria-label="Lab ranges and reports">
          {childrenSlots.labTimeline || <LongitudinalHealthCard
            key={`health-trends-${userId || 'guest'}`}
            userId={userId}
            isAuthenticated={isAuthenticated}
            demoMode={demoMode}
            reportedTests={reportedTests}
            reportedTestsLoading={reportedTestsLoading}
            reportedTestsError={reportedTestsError}
            reportedTestsNote={reportedTestsNote}
          />}
          {childrenSlots.vitals || <HomeVitalsCard
            key={`home-vitals-${userId || 'guest'}`}
            userId={userId}
            isAuthenticated={isAuthenticated}
            demoMode={demoMode}
            reportedTests={reportedTests}
            reportedTestsLoading={reportedTestsLoading}
            reportedTestsError={reportedTestsError}
            reportedTestsNote={reportedTestsNote}
          />}
          {HealthRecordShareDemo && <Suspense fallback={<p role="status">Loading local demo…</p>}>
            <HealthRecordShareDemo isAuthenticated={isAuthenticated} demoMode={demoMode} />
          </Suspense>}
          {MedicalReportDemo && <Suspense fallback={<p role="status">Loading local demo…</p>}>
            <MedicalReportDemo isAuthenticated={isAuthenticated} demoMode={demoMode} />
          </Suspense>}
        </section>
      )}

      {activeTab === 'sos' && (
        <section className="health-hub-card-grid" aria-label="Family and emergency SOS">
          <section className="health-hub-family-profiles" aria-labelledby="health-hub-family-profiles-title">
            <header>
              <div>
                <h2 id="health-hub-family-profiles-title">Family profiles</h2>
                <p>Review saved relationship labels and allergy notes. These entries are not a complete allergy or safety assessment.</p>
              </div>
              {demoMode && <span className="advanced-ai-badge is-preview">Demo data may be synthetic</span>}
            </header>
            {familyProfilesLoading && <p role="status">Loading family profiles…</p>}
            {familyProfilesError && <p className="health-hub-error" role="alert">{familyProfilesError}</p>}
            {!familyProfilesLoading && !familyProfilesError && familyProfiles.length === 0 && <p>No saved family profiles are available.</p>}
            <div className="health-hub-profile-grid">
              {familyProfiles.map((profile) => (
                <article className="health-hub-profile-card" key={profile.id}>
                  <div className="health-hub-profile-heading">
                    <strong>{profile.name || 'Family member'}</strong>
                    <span>{({
                      self: 'Self',
                      parent: 'Parent',
                      spouse: 'Spouse',
                      child: 'Child',
                      other: 'Other',
                    })[profile.relationship] || profile.relationship || 'Relationship not recorded'}</span>
                  </div>
                  <div>
                    <strong>Allergy notes</strong>
                    {profile.allergies?.length
                      ? <ul className="health-hub-allergy-tags">{profile.allergies.map((allergy, index) => <li key={`${profile.id}-${index}`}>{allergy}</li>)}</ul>
                      : <p>No allergy notes recorded; this is not confirmation that no allergies exist.</p>}
                  </div>
                  {Array.isArray(profile.current_medicines) && profile.current_medicines.length > 0 && (
                    <button type="button" className="secondary-button" onClick={() => startRefillReview(profile)}>
                      Start 30-day refill review
                    </button>
                  )}
                </article>
              ))}
            </div>
          </section>
          {childrenSlots.caregiver || <CaregiverAndSosPanel
            demoMode={demoMode}
            isAuthenticated={isAuthenticated}
            userId={userId}
            onTriggerRefill={startRefillReview}
            showSosCard
            showScanner={false}
            showClinicQr={false}
            showPushNotifications={false}
          />}
          <button type="button" className="secondary-button" onClick={() => setSosOpen(true)}>
            Open offline emergency card
          </button>
        </section>
      )}

      {activeTab === 'privacy' && (
        <section className="health-hub-card-grid" aria-label="Privacy and consent">
          <div className="health-hub-privacy-banner" role="note">
            <ShieldCheck size={20} />
            <div>
              <strong>Explicit consent remains required</strong>
              <p>AI care tools do not diagnose or prescribe. Cabinet-photo and account-erasure actions stay visibly controlled.</p>
            </div>
          </div>
          <section className="health-hub-consent-switches" aria-label="Protected health consent switches">
            <label>
              <input
                type="checkbox"
                checked={aiChatConsent}
                disabled={!isAuthenticated || consentBusy === 'ai_chat'}
                onChange={(event) => void setExplicitConsent('ai_chat', event.target.checked)}
              />
              <span><strong>AI care chat consent</strong><small>Opt in before any ai_chat use.</small></span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={cabinetPhotoConsent}
                disabled={!isAuthenticated || consentBusy === 'medicine_cabinet_photo'}
                onChange={(event) => void setExplicitConsent('medicine_cabinet_photo', event.target.checked)}
              />
              <span><strong>Cabinet photo consent</strong><small>Revoking deletes saved cabinet photos.</small></span>
            </label>
          </section>
          <PushNotificationsOptIn isAuthenticated={isAuthenticated} />
          <CustomerFeatureWorkbench isAuthenticated={isAuthenticated} demoMode={demoMode} tabGroup="ai" />
          <InteractionChecker isAuthenticated={isAuthenticated} />
          <CustomerFeatureWorkbench isAuthenticated={isAuthenticated} demoMode={demoMode} tabGroup="privacy" />
          <section className="health-hub-audit-panel" aria-labelledby="health-hub-audit-title">
            <header>
              <div>
                <h2 id="health-hub-audit-title">Who viewed my data — recorded app activity</h2>
                <p>This timeline contains events recorded by this app. It does not identify every viewer or external access and is not a complete access log.</p>
              </div>
            </header>
            {auditLoading && <p role="status">Loading recorded data activity…</p>}
            {auditUnavailableNote && <p role="note">{auditUnavailableNote}</p>}
            {auditError && <p className="health-hub-error" role="alert">{auditError}</p>}
            {!auditLoading && !auditError && auditEvents.length === 0 && !auditUnavailableNote && <p>No recorded app activity is available.</p>}
            {auditEvents.length > 0 && <ol className="health-hub-audit-timeline">
              {auditEvents.map((event) => (
                <li key={event.id}>
                  <strong>{event.event_type.replaceAll('.', ' ')}</strong>
                  <span>{event.resource_type}</span>
                  <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
                </li>
              ))}
            </ol>}
            <div className="health-hub-access-revocation">
              <h3>Caregiver access</h3>
              <p>Revoke a pending invitation or accepted caregiver link. Revocation clears its sharing scopes.</p>
              {caregiverInvitations.filter((invite) => ['invited', 'accepted'].includes(invite.status)).length === 0
                ? <p>No active caregiver invitations or links.</p>
                : caregiverInvitations.filter((invite) => ['invited', 'accepted'].includes(invite.status)).map((invite) => (
                  <div className="health-hub-access-row" key={invite.id}>
                    <span>{invite.status === 'accepted' ? 'Caregiver access active' : 'Caregiver invitation pending'}</span>
                    <time>{invite.created_at ? new Date(invite.created_at).toLocaleDateString() : 'Date unavailable'}</time>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={Boolean(revokingInvitationId)}
                      onClick={() => void revokeCaregiverAccess(invite)}
                    >
                      {revokingInvitationId === String(invite.id) ? 'Revoking…' : 'Revoke access'}
                    </button>
                  </div>
                ))}
              {privacyMessage && <p role="status">{privacyMessage}</p>}
              {eraseError && <p className="health-hub-error" role="alert">{eraseError}</p>}
            </div>
          </section>
          {isAuthenticated && (
            <section className="health-hub-erasure">
              <h2>DPDP self-erasure dry run</h2>
              <p>Run the existing server dry-run path without deleting account data.</p>
              <button type="button" className="secondary-button" disabled={eraseBusy} onClick={() => void runErasureDryRun()}>
                {eraseBusy ? 'Running dry run…' : 'Run erasure dry run'}
              </button>
              {eraseResult && <pre role="status">{JSON.stringify(eraseResult, null, 2)}</pre>}
              {eraseError && <p className="health-hub-error" role="alert">{eraseError}</p>}
            </section>
          )}
        </section>
      )}

      {refillReview && (
        <SlideOverDrawer
          open={Boolean(refillReview)}
          onOpenChange={(open) => { if (!open) setRefillReview(null) }}
          title="30-day refill review"
          description="Review only; no order, reservation, or payment is created."
        >
          <p>Profile: <strong>{refillReview.name || 'Linked family member'}</strong></p>
          {refillItems.length > 0
            ? <ul>{refillItems.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
            : <p>No current medicine names are recorded for this profile.</p>}
          <p className="health-hub-safety-note">Thirty days is a planning window only. The app does not infer a dose-based quantity. Confirm current use, exact product and strength, pack size, and requested quantity with the pharmacist.</p>
          <button type="button" className="secondary-button" onClick={() => {
            setRefillReview(null)
            pushAppView({ route: '/shop', searchParams: { tab: null, workspace: null } })
          }}>
            Continue to Shop to select exact products
          </button>
        </SlideOverDrawer>
      )}

      {selectedMedicine && (
        <SlideOverDrawer
          open={Boolean(selectedMedicine)}
          onOpenChange={(open) => { if (!open) setSelectedMedicine(null) }}
          title={selectedMedicine.name || selectedMedicine.medicine_name}
          description="Private medicine pack detail"
        >
          <dl className="health-hub-detail-list">
            <div><dt>Strength</dt><dd className="tabular-clinical">{selectedMedicine.strength || 'Not recorded'}</dd></div>
            <div><dt>Dosage form</dt><dd>{selectedMedicine.dosage_form || 'Not recorded'}</dd></div>
            <div><dt>Expiry</dt><dd className="tabular-clinical">{selectedMedicine.expiry_date || selectedMedicine.expiry_month || 'Not recorded'}</dd></div>
            <div><dt>Schedule</dt><dd><StatusBadge status={selectedMedicine.schedule === 'X' ? 'emergency' : 'review'}>{selectedMedicine.schedule || 'Not recorded'}</StatusBadge></dd></div>
          </dl>
          <p className="health-hub-safety-note">This view organizes your records. It does not diagnose, dose, or approve dispensing.</p>
        </SlideOverDrawer>
      )}

      {scanOpen && (
        <SlideOverDrawer
          open={scanOpen}
          onOpenChange={setScanOpen}
          title="Scan Strip / Batch"
          description="Image scanning requires consent and pharmacist review"
        >
          <VisionPillScanner isAuthenticated={isAuthenticated} offline={!navigator.onLine} />
        </SlideOverDrawer>
      )}

      {sosOpen && (
        <SlideOverDrawer
          open={sosOpen}
          onOpenChange={setSosOpen}
          title="Offline Emergency SOS Medical Card"
          description="Use this card only to provide information to emergency responders"
        >
          <div className="health-hub-sos-card">
            <HeartPulse size={22} />
            <strong>Emergency? Call 112 or 108 now.</strong>
            <p>Do not wait for app guidance. This card is stored locally for offline access and does not replace emergency services.</p>
            <div>
              <a href="tel:112">Call 112</a>
              <a href="tel:108">Call 108</a>
            </div>
          </div>
        </SlideOverDrawer>
      )}
    </main>
  )
}
