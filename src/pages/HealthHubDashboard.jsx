import { useEffect, useMemo, useState } from 'react'
import { Camera, HeartPulse, ShieldCheck } from 'lucide-react'
import ModernSubTabs from '../components/ui/ModernSubTabs'
import { KpiStatCard, StatusBadge, SlideOverDrawer } from '../components/ui/DashboardPrimitives'
import MedicineCabinet from '../MedicineCabinet'
import CaregiverAndSosPanel from '../components/CaregiverAndSosPanel'
import DoseTimelineCard from '../components/DoseTimelineCard'
import LongitudinalHealthCard from '../components/LongitudinalHealthCard'
import HomeVitalsCard from '../components/HomeVitalsCard'
import HealthRecordShareDemo from '../components/HealthRecordShareDemo'
import MedicalReportDemo from '../components/MedicalReportDemo'
import InteractionCheckerDemo from '../components/InteractionCheckerDemo'
import CustomerFeatureWorkbench from '../components/CustomerFeatureWorkbench'
import VisionPillScanner from '../components/VisionPillScanner'
import { apiRequest } from '../lib/api'
import { identityPlatformAuth } from '../lib/identityPlatform'
import { getDevAuthUser } from '../lib/devAuth'
import { isLocalDemoMode } from '../lib/localDemoMode'
import { pushAppView } from '../utils/platformNavigation'
import './HealthHubDashboard.css'

const tabs = [
  { id: 'cabinet', label: 'Medicine Cabinet' },
  { id: 'sos', label: 'SOS Card & Caregivers' },
  { id: 'labs', label: 'Labs & Vitals' },
  { id: 'privacy', label: 'AI & DPDP Privacy' },
]

export default function HealthHubDashboard({ childrenSlots = {} }) {
  const devUser = getDevAuthUser()
  const currentUser = identityPlatformAuth?.currentUser
  const isAuthenticated = Boolean(devUser || currentUser)
  const demoMode = isLocalDemoMode() || Boolean(devUser)
  const userId = devUser?.uid || currentUser?.uid
  const [activeTab, setActiveTab] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('tab')
    return tabs.some((tab) => tab.id === requested) ? requested : 'cabinet'
  })
  const [cabinetItems, setCabinetItems] = useState([])
  const [caregiverLinks, setCaregiverLinks] = useState([])
  const [reminderLog, setReminderLog] = useState([])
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
    if (!isAuthenticated) return
    let active = true
    void Promise.all([
      apiRequest('/api/medicine-cabinet').catch(() => []),
      apiRequest('/api/caregiver/dashboard').catch(() => ({ members: [] })),
      apiRequest('/api/customer/reminders').catch(() => []),
    ]).then(([items, caregiver, reminders]) => {
      if (!active) return
      setCabinetItems(Array.isArray(items) ? items : [])
      setCaregiverLinks(Array.isArray(caregiver?.members) ? caregiver.members : [])
      setReminderLog(Array.isArray(reminders) ? reminders : [])
    })
    return () => { active = false }
  }, [isAuthenticated])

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

  const reminderCount = useMemo(() => reminderLog.filter((entry) =>
    typeof entry?.taken_at === 'string' || typeof entry?.status === 'string'
  ).length, [reminderLog])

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
      if (purpose === 'cabinet_photo') setCabinetPhotoConsent(granted)
    } catch (cause) {
      setEraseError(cause instanceof Error ? cause.message : 'The consent change could not be saved.')
    } finally {
      setConsentBusy('')
    }
  }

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

      <section className="health-hub-kpis" aria-label="Health hub metrics">
        <KpiStatCard label="Private cabinet items" value={cabinetItems.length} delta={cabinetItems.length ? 'Private' : 'Empty'} deltaTone="safe" caption="Consent-protected" onClick={() => selectTab('cabinet')} />
        <KpiStatCard label="7-day reminder log" value={reminderCount} delta={reminderCount ? 'Recent' : 'Clear'} deltaTone="safe" caption="Recorded in your account" onClick={() => selectTab('cabinet')} />
        <KpiStatCard label="Active caregiver links" value={caregiverLinks.length} delta={caregiverLinks.length ? 'Linked' : 'None'} deltaTone="safe" caption="Consented only" onClick={() => selectTab('sos')} />
        <KpiStatCard label="Privacy & RLS guard" value="Active" delta="Protected" deltaTone="safe" caption="DPDP controls" onClick={() => selectTab('privacy')} />
      </section>

      <ModernSubTabs
        label="Health hub sections"
        value={activeTab}
        onChange={selectTab}
        tabs={tabs}
      />

      {activeTab === 'cabinet' && (
        <section className="health-hub-panel" aria-label="Medicine cabinet">
          {childrenSlots.medicineCabinet || <MedicineCabinet />}
          <InteractionCheckerDemo demoMode={demoMode} isAuthenticated={isAuthenticated} />
          {childrenSlots.doseTimeline || <DoseTimelineCard isAuthenticated={isAuthenticated} demoMode={demoMode} />}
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

      {activeTab === 'sos' && (
        <section className="health-hub-panel" aria-label="Caregiver and SOS">
          {childrenSlots.caregiver || <CaregiverAndSosPanel
            demoMode={demoMode}
            isAuthenticated={isAuthenticated}
            userId={userId}
            showSosCard
            showScanner={false}
            showClinicQr={false}
            showPushNotifications
          />}
          <button type="button" className="secondary-button" onClick={() => setSosOpen(true)}>
            Open offline emergency card
          </button>
        </section>
      )}

      {activeTab === 'labs' && (
        <section className="health-hub-panel" aria-label="Labs and vitals">
          {childrenSlots.labTimeline || <LongitudinalHealthCard isAuthenticated={isAuthenticated} demoMode={demoMode} />}
          {childrenSlots.vitals || <HomeVitalsCard isAuthenticated={isAuthenticated} demoMode={demoMode} />}
          <HealthRecordShareDemo isAuthenticated={isAuthenticated} demoMode={demoMode} />
          <MedicalReportDemo isAuthenticated={isAuthenticated} demoMode={demoMode} />
        </section>
      )}

      {activeTab === 'privacy' && (
        <section className="health-hub-panel" aria-label="AI and DPDP privacy">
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
                disabled={!isAuthenticated || consentBusy === 'cabinet_photo'}
                onChange={(event) => void setExplicitConsent('cabinet_photo', event.target.checked)}
              />
              <span><strong>Cabinet photo consent</strong><small>Opt in before storing cabinet photos.</small></span>
            </label>
          </section>
          <CustomerFeatureWorkbench
            isAuthenticated={isAuthenticated}
            demoMode={demoMode}
            tabGroup="ai"
          />
          <CustomerFeatureWorkbench
            isAuthenticated={isAuthenticated}
            demoMode={demoMode}
            tabGroup="privacy"
          />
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
