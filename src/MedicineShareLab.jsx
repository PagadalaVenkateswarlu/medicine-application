import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiRequest } from './lib/api'
import { isLocalDemoBuild, isLocalDemoMode } from './lib/localDemoMode'
import './MedicineShareTheme.css'
import './MedicineShareLab.css'

const initialForm = {
  product_name: 'DEMO ONLY Paracetamol',
  strength: '500 mg',
  form: 'tablet',
  pack_size: '10 tablets',
  quantity: '1',
  batch_number: 'DEMO ONLY Batch-100',
  manufacturer: 'DEMO ONLY Sample manufacturer',
  expiry_date: '',
  pack_condition: 'sealed',
  seal_intact: true,
  prescription_required: false,
  storage_type: 'ambient',
  item_type: 'tablet',
  estimated_waste_value_inr: '',
  household_member_id: 'DEMO-HOUSEHOLD-MEMBER-001',
}

function expiryLabel(days, alertDay) {
  if (days === null || days === undefined) return 'Expiry needs review'
  if (days < 0) return 'Expired · disposal next step'
  if (days === 0) return 'Expires today · check the label'
  if (alertDay !== null && alertDay !== undefined) return `Expires in ${days} days · ${alertDay}-day alert`
  return 'Outside selected alert windows'
}

function expiryMonthPreview(expiryDate) {
  if (!expiryDate) return ''
  const expiry = new Date(`${expiryDate}T23:59:59`)
  if (Number.isNaN(expiry.getTime())) return 'Enter a valid expiry date.'
  const days = Math.ceil((expiry.getTime() - Date.now()) / 86_400_000)
  if (days < 0) return 'Past expiry date. The review flow will mark this item expired.'
  const months = Math.ceil(days / 30.4375)
  return `Expires in ${months} month${months === 1 ? '' : 's'}.`
}

function dateAfterDays(days) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function isReviewCurrent(timestamp, days) {
  return timestamp && Date.now() - Date.parse(timestamp) < days * 86_400_000
}

const STATUS_PRESENTATION = {
  KEEP: { label: 'Keep', icon: 'check', tone: 'keep' },
  USE_SOON_CHECK: { label: 'Use soon', icon: 'clock', tone: 'soon' },
  SHARE_CANDIDATE: { label: 'Ready to share', icon: 'share', tone: 'share' },
  RX_RESTRICTED: { label: 'Prescription only', icon: 'lock', tone: 'restricted' },
  HOLD_QUALITY: { label: 'Quality hold · review', icon: 'alert', tone: 'hold' },
  BATCH_FLAGGED: { label: 'Batch flagged', icon: 'alert', tone: 'hold' },
  DISPOSE: { label: 'Dispose safely', icon: 'bin', tone: 'dispose' },
  OWNER_REVIEW_PENDING_MOCK: { label: 'Owner review pending · demo', icon: 'clock', tone: 'pending' },
  AWAITING_TWO_PARTY_CONFIRMATION_MOCK: { label: 'Awaiting both confirmations · demo', icon: 'clock', tone: 'pending' },
  BOTH_CONFIRMED_MOCK: { label: 'Both confirmed · demo', icon: 'check', tone: 'keep' },
  HUMAN_FOLLOW_UP_REQUIRED: { label: 'Human follow-up needed', icon: 'alert', tone: 'pending' },
  APPEAL_NEEDS_HUMAN_REVIEW: { label: 'Appeal needs human review', icon: 'clock', tone: 'pending' },
  REQUESTED: { label: 'Requested · demo', icon: 'share', tone: 'request' },
  COMPLETED: { label: 'Completed · demo', icon: 'check', tone: 'keep' },
  FULFILLED: { label: 'Fulfilled · demo', icon: 'check', tone: 'keep' },
  REFERRED: { label: 'Referred · demo', icon: 'share', tone: 'request' },
}

function StatusPill({ status }) {
  const key = String(status || '').toLocaleUpperCase()
  const presentation = STATUS_PRESENTATION[key] || {
    label: key ? key.replaceAll('_', ' ').toLocaleLowerCase() : 'Status needs review',
    icon: 'info',
    tone: 'neutral',
  }
  const iconPaths = {
    check: 'M5 12.5 9.5 17 19 7',
    clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    share: 'M12 16V4m0 0L7 9m5-5 5 5M5 14v5h14v-5',
    lock: 'M6 10h12v10H6zM9 10V7a3 3 0 0 1 6 0v3',
    alert: 'M12 3 2.8 20h18.4L12 3Zm0 6v5m0 3h.01',
    bin: 'M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3',
    info: 'M12 11v5m0-9h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  }
  return <span className={`share-status-pill share-status-${presentation.tone}`} aria-label={presentation.label}>
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={iconPaths[presentation.icon]} /></svg>
    <span>{presentation.label}</span>
  </span>
}

function ExpiryStrip({ days, status }) {
  if (days === null || days === undefined) return null
  const expired = days < 0
  const months = expired ? 1 : Math.max(1, Math.ceil(days / 30.4375))
  const visibleMonths = Math.min(months, 60)
  const tone = expired ? 'dispose' : days <= 30 ? 'soon' : STATUS_PRESENTATION[status]?.tone || 'keep'
  return <div
    className={`medicine-share-expiry-strip is-${tone}`}
    role="img"
    aria-label={expired
      ? 'Expiry strip: expired'
        : `Expiry strip: ${months} month${months === 1 ? '' : 's'} remaining${months > visibleMonths ? `, first ${visibleMonths} shown` : ''}`}
  >
    <div className="medicine-share-expiry-cells" aria-hidden="true">
      {Array.from({ length: visibleMonths }, (_, index) => <span key={index} />)}
      {months > visibleMonths && <span className="medicine-share-expiry-overflow">…</span>}
    </div>
    <span className="medicine-share-expiry-strip-label">{expired ? 'Expired' : `${months} month${months === 1 ? '' : 's'} left`}</span>
  </div>
}

export default function MedicineShareLab({ onTrackerReady }) {
  const localDemo = isLocalDemoBuild() && isLocalDemoMode()
  const [data, setData] = useState(null)
  const [form, setForm] = useState(initialForm)
  const [expiryAlertDays, setExpiryAlertDays] = useState([90, 30, 0])
  const [reminderSchedules, setReminderSchedules] = useState(() => {
    try {
      const saved = window.localStorage.getItem('medvaidyaready-reminder-schedules')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [doseEvents, setDoseEvents] = useState(() => {
    try {
      const saved = window.localStorage.getItem('medvaidyaready-dose-events')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [reminderDraft, setReminderDraft] = useState({
    medicine: '',
    strength: '',
    doseText: '',
    times: '08:00',
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    startDate: '',
    endDate: '',
    preAlertMinutes: '10',
    refillThreshold: '',
  })
  const [photo, setPhoto] = useState(null)
  const [photoInputKey, setPhotoInputKey] = useState(0)
  const [activeTab, setActiveTab] = useState('today')
  const [cabinetFilter, setCabinetFilter] = useState('all')
  const [requestFilter, setRequestFilter] = useState('open')
  const [selectedRecipients, setSelectedRecipients] = useState({})
  const [disposalGuidance, setDisposalGuidance] = useState({})
  const [assistantText, setAssistantText] = useState('')
  const [assistantLanguage, setAssistantLanguage] = useState('en')
  const [assistantAnswer, setAssistantAnswer] = useState(null)
  const [assistantRequestId, setAssistantRequestId] = useState('')
  const [guidedRequestText, setGuidedRequestText] = useState('DEMO ONLY household request fixture')
  const [guidedRequestResult, setGuidedRequestResult] = useState(null)
  const [guidedRequestFields, setGuidedRequestFields] = useState({
    product_name: 'DEMO ONLY Sample medicine',
    strength: '500 mg',
    quantity: '1',
    urgency: 'standard',
    requester_type: 'patient',
    prescription_required: false,
    prescription_attached: false,
  })
  const [labelReadPreview, setLabelReadPreview] = useState(null)
  const [labelReadConfirmed, setLabelReadConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    if (!localDemo) return
    const result = await apiRequest('/api/customer/medicine-share')
    setData(result)
    if (result?.expiry_alert_days) setExpiryAlertDays(result.expiry_alert_days)
    return result
  }, [localDemo])

  useEffect(() => {
    let active = true
    if (!localDemo) return undefined
    apiRequest('/api/customer/medicine-share')
      .then((result) => {
        if (!active) return
        setData(result)
        if (result?.expiry_alert_days) setExpiryAlertDays(result.expiry_alert_days)
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load the local tracker.') })
    return () => { active = false }
  }, [localDemo])

  useEffect(() => {
    if (!localDemo) return
    window.localStorage.setItem('medvaidyaready-reminder-schedules', JSON.stringify(reminderSchedules))
  }, [localDemo, reminderSchedules])

  useEffect(() => {
    if (!localDemo) return
    window.localStorage.setItem('medvaidyaready-dose-events', JSON.stringify(doseEvents))
  }, [doseEvents, localDemo])

  useEffect(() => {
    function openRequestedSection() {
      const hash = window.location.hash
      if (hash.startsWith('#reminders/')) setActiveTab('reminders')
      if (hash.startsWith('#cabinet/')) setActiveTab('cabinet')
      if (hash.startsWith('#share/') || hash.startsWith('#handover/')) setActiveTab('requests')
      if (hash.startsWith('#disposal/')) setActiveTab('help')
      if (hash === '#today' || hash === '#/today') setActiveTab('today')
    }
    openRequestedSection()
    window.addEventListener('hashchange', openRequestedSection)
    return () => window.removeEventListener('hashchange', openRequestedSection)
  }, [])

  const expiringItems = useMemo(() => (data?.items || []).filter((item) => {
    const days = item.assessment?.days_to_expiry
    return days !== null && days !== undefined && days >= 0 && expiryAlertDays.some((window) => days <= window)
  }), [data?.items, expiryAlertDays])
  const alreadyLogged = useMemo(() => (data?.items || []).filter((item) =>
    item.product_name.trim().toLocaleLowerCase() === form.product_name.trim().toLocaleLowerCase()
    && item.strength.trim().toLocaleLowerCase() === form.strength.trim().toLocaleLowerCase()
  ), [data?.items, form.product_name, form.strength])
  const cabinetFilterOptions = useMemo(() => {
    const items = data?.items || []
    return [
      { id: 'all', label: 'All', count: items.length },
      { id: 'soon', label: 'Use soon', count: items.filter((item) => item.assessment?.status === 'USE_SOON_CHECK').length },
      { id: 'flagged', label: 'Flagged', count: items.filter((item) => item.assessment?.status === 'HOLD_QUALITY' || item.assessment?.matched_batch || item.review_flags?.length).length },
      { id: 'share', label: 'Ready to share', count: items.filter((item) => item.assessment?.can_list).length },
    ]
  }, [data?.items])
  const visibleCabinetItems = useMemo(() => (data?.items || []).filter((item) => {
    if (cabinetFilter === 'soon') return item.assessment?.status === 'USE_SOON_CHECK'
    if (cabinetFilter === 'flagged') return item.assessment?.status === 'HOLD_QUALITY' || item.assessment?.matched_batch || item.review_flags?.length
    if (cabinetFilter === 'share') return item.assessment?.can_list
    return true
  }), [cabinetFilter, data?.items])
  const requestFilterOptions = useMemo(() => {
    const requests = [...(data?.requests || []), ...(data?.guided_requests || [])]
    const category = (request) => {
      const status = String(request.status || '').toLocaleLowerCase()
      if (/fulfilled|completed|both_confirmed/.test(status)) return 'fulfilled'
      if (/refer/.test(status)) return 'referred'
      return 'open'
    }
    return [
      { id: 'open', label: 'Open', count: requests.filter((request) => category(request) === 'open').length },
      { id: 'fulfilled', label: 'Fulfilled', count: requests.filter((request) => category(request) === 'fulfilled').length },
      { id: 'referred', label: 'Referred', count: requests.filter((request) => category(request) === 'referred').length },
    ]
  }, [data?.guided_requests, data?.requests])
  const requestMatchesFilter = (request) => {
    const status = String(request.status || '').toLocaleLowerCase()
    if (requestFilter === 'fulfilled') return /fulfilled|completed|both_confirmed/.test(status)
    if (requestFilter === 'referred') return /refer/.test(status)
    return !/fulfilled|completed|both_confirmed|refer/.test(status)
  }

  function nextStepForItem(item) {
    if (item.assessment?.status === 'DISPOSE') return 'Open disposal guidance'
    if (item.assessment?.status === 'RX_RESTRICTED') return 'Review clinic-only request checks'
    if (item.assessment?.can_list) return 'Create a local mock listing'
    return 'Review quality checks and blockers'
  }

  function createReminder(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!reminderDraft.medicine.trim() || !reminderDraft.times.trim() || !reminderDraft.startDate) {
      setError('Add the medicine name, at least one time, and a start date.')
      return
    }
    const schedule = {
      id: `REM-${Date.now()}`,
      ...reminderDraft,
      medicine: reminderDraft.medicine.trim(),
      strength: reminderDraft.strength.trim(),
      doseText: reminderDraft.doseText,
      status: 'saved_local',
      createdAt: new Date().toISOString(),
    }
    setReminderSchedules((current) => [schedule, ...current])
    setReminderDraft({
      medicine: '',
      strength: '',
      doseText: '',
      times: '08:00',
      days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      startDate: '',
      endDate: '',
      preAlertMinutes: '10',
      refillThreshold: '',
    })
    setNotice('Reminder schedule saved on this device. It is a synthetic local fixture; device alarms are not enabled.')
  }

  function logDose(schedule, action) {
    const snoozedUntil = action === 'Snooze'
      ? new Date(Date.now() + 10 * 60 * 1000).toISOString()
      : null
    setDoseEvents((current) => [{
      id: `DOSE-${Date.now()}`,
      scheduleId: schedule.id,
      medicine: schedule.medicine,
      action,
      snoozedUntil,
      createdAt: new Date().toISOString(),
    }, ...current])
    setNotice(action === 'Skip'
      ? 'Dose marked Skip. Check with your doctor or pharmacist.'
      : action === 'Taken'
        ? 'Dose marked Taken.'
        : 'Dose snoozed for 10 minutes in this local demo.')
  }

  async function saveConsent(purpose, granted) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose, granted, notice_version: 'medicine-share-demo-v1' },
      })
      await refresh()
      setNotice('Your choice was saved in this browser’s local demo data.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save your consent choice.')
    } finally {
      setBusy(false)
    }
  }

  async function saveExpirySettings() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/customer/medicine-share/settings', {
        method: 'PUT',
        body: { expiry_alert_days: expiryAlertDays },
      })
      await refresh()
      setNotice('Expiry alert preferences saved to this browser’s local demo data.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save expiry alert preferences.')
    } finally {
      setBusy(false)
    }
  }

  async function completeReview(reviewType) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/customer/medicine-share/review', {
        method: 'POST',
        body: { review_type: reviewType },
      })
      await refresh()
      setNotice(`${reviewType === 'weekly' ? 'Weekly' : 'Seasonal'} review completion saved locally.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this review.')
    } finally {
      setBusy(false)
    }
  }

  async function addStarterKit() {
    setBusy(true)
    setError('')
    setNotice('')
    const samples = [
      { suffix: 'A', days: 7, household_member_id: 'DEMO-HOUSEHOLD-MEMBER-001' },
      { suffix: 'B', days: 45, household_member_id: 'DEMO-HOUSEHOLD-MEMBER-002' },
      { suffix: 'C', days: 150, household_member_id: 'DEMO-HOUSEHOLD-MEMBER-001' },
    ]
    try {
      for (const sample of samples) {
        await apiRequest('/api/customer/medicine-share/items', {
          method: 'POST',
          body: {
            ...initialForm,
            product_name: `DEMO ONLY Sample tablet ${sample.suffix}`,
            batch_number: `DEMO ONLY Batch-${sample.suffix}`,
            quantity: 1,
            expiry_date: dateAfterDays(sample.days),
            household_member_id: sample.household_member_id,
            estimated_waste_value_inr: 0,
          },
        })
      }
      await refresh()
      setActiveTab('cabinet')
      setNotice('Three synthetic draft records added. They have no photo proof, are not eligible to share, and are not real medicines.')
    } catch (cause) {
      await refresh()
      setError(cause instanceof Error ? cause.message : 'Could not add the complete synthetic starter set.')
    } finally {
      setBusy(false)
    }
  }

  function previewSyntheticLabel() {
    const preview = {
      product_name: 'DEMO ONLY Sample medicine',
      strength: '500 mg',
      form: 'tablet',
      pack_size: '10 tablets',
      batch_number: 'DEMO ONLY Batch-LABEL',
      manufacturer: 'DEMO ONLY Sample manufacturer',
      expiry_date: dateAfterDays(180),
    }
    setLabelReadPreview({ ...preview, confidence: 'Synthetic fixture · no OCR was run' })
    setLabelReadConfirmed(false)
    setForm((current) => ({ ...current, ...preview, quantity: '1' }))
  }

  async function createGuidedRequest(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    setGuidedRequestResult(null)
    try {
      const result = await apiRequest('/api/customer/medicine-share', {
        method: 'POST',
        body: {
          action: 'create_guided_request',
          text: guidedRequestText,
          fields: { ...guidedRequestFields, quantity: Number(guidedRequestFields.quantity) },
        },
      })
      setGuidedRequestResult(result)
      setActiveTab('requests')
      if (result.crisis) {
        setNotice('')
      } else {
        await refresh()
        setNotice(`Anonymous mock request ${result.anonymous_id} created with a 24-hour review deadline.`)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the synthetic guided request.')
    } finally {
      setBusy(false)
    }
  }

  function exportLocalRecords() {
    const exportData = {
      exported_at: new Date().toISOString(),
      mock_only: true,
      items: data.items,
      requests: data.requests,
      guided_requests: data.guided_requests,
      handovers: data.handovers,
      expiry_alert_days: data.expiry_alert_days,
      weekly_review_at: data.weekly_review_at,
      seasonal_review_at: data.seasonal_review_at,
      note: 'Synthetic browser-local demo records only. No photo binaries, identity, contact, or external messages are included.',
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'medicine-share-demo-export.json'
    link.click()
    URL.revokeObjectURL(url)
    setNotice('Synthetic local tracker records exported. The export contains no photo binaries.')
  }

  async function createItem(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (labelReadPreview && !labelReadConfirmed) {
      setError('Review and confirm every synthetic label field before saving.')
      return
    }
    if (!data?.photo_consent_enabled) {
      setError('Grant separate photo consent before adding local proof. No photo is stored before consent.')
      return
    }
    if (!photo) {
      setError('Add a synthetic pack photo. It is required for the local eligibility check.')
      return
    }
    setBusy(true)
    try {
      const saved = await apiRequest('/api/customer/medicine-share/items', {
        method: 'POST',
        body: {
          ...form,
          quantity: Number(form.quantity),
          estimated_waste_value_inr: form.estimated_waste_value_inr ? Number(form.estimated_waste_value_inr) : 0,
        },
      })
      await apiRequest(`/api/customer/medicine-share/items/${saved.id}/photo`, { method: 'PUT', body: photo })
      setPhoto(null)
      setPhotoInputKey((key) => key + 1)
      setForm(initialForm)
      setLabelReadPreview(null)
      setLabelReadConfirmed(false)
      await refresh()
      setNotice('Synthetic item and photo saved locally. This is not a safety certification or real sharing listing.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this synthetic item.')
    } finally {
      setBusy(false)
    }
  }

  async function listItem(itemId) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/api/customer/medicine-share/items/${itemId}/list`, { method: 'POST', body: {} })
      await refresh()
      setNotice('Synthetic listing created inside this browser only. No person or organization was contacted.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This item could not be listed.')
    } finally {
      setBusy(false)
    }
  }

  async function appealItem(itemId) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/customer/medicine-share/appeals', {
        method: 'POST',
        body: { item_id: itemId },
      })
      await refresh()
      setNotice('A human-review appeal was added to the local mock operations queue. No external message was sent.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit the local review appeal.')
    } finally {
      setBusy(false)
    }
  }

  async function createRequest(item) {
    const recipientId = selectedRecipients[item.id]
    if (!recipientId) {
      setError('Choose a mock recipient fixture first.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const request = await apiRequest('/api/customer/medicine-share/requests', {
        method: 'POST',
        body: { item_id: item.id, recipient_id: recipientId, urgency: 'standard' },
      })
      await refresh()
      setActiveTab('requests')
      setNotice(`Anonymous mock request ${request.anonymous_id} created. Owner review is due within 24 hours.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the anonymous mock request.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDonor(handoverId) {
    setBusy(true)
    setError('')
    try {
      const handover = await apiRequest(`/api/customer/medicine-share/handovers/${handoverId}/confirm`, {
        method: 'POST',
        body: {},
      })
      await refresh()
      setNotice(handover.status === 'both_confirmed_mock'
        ? 'Both mock parties confirmed. The synthetic handover is complete.'
        : 'Donor confirmation recorded. The recipient must confirm separately before this mock handover can close.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not confirm this mock handover.')
    } finally {
      setBusy(false)
    }
  }

  async function reportProblem(handoverId) {
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/api/customer/medicine-share/handovers/${handoverId}/report`, {
        method: 'POST',
        body: { issue: 'DEMO ONLY · customer requested human follow-up' },
      })
      await refresh()
      setNotice('A mock human-review record was created. No external contact was sent.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not report this mock issue.')
    } finally {
      setBusy(false)
    }
  }

  async function reportRequestProblem(requestId) {
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/api/customer/medicine-share/requests/${requestId}/report`, {
        method: 'POST',
        body: { issue: 'DEMO ONLY · customer requested human follow-up' },
      })
      await refresh()
      setNotice('A mock human-review record was created for this anonymous request. No external contact was sent.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not report this mock request.')
    } finally {
      setBusy(false)
    }
  }

  async function loadDisposal(itemId) {
    setBusy(true)
    setError('')
    try {
      const guidance = await apiRequest(`/api/customer/medicine-share/items/${itemId}/disposal`)
      setDisposalGuidance((current) => ({ ...current, [itemId]: guidance }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load disposal guidance.')
    } finally {
      setBusy(false)
    }
  }

  async function simulateCaregiverAlert() {
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/medicine-share', {
        method: 'POST',
        body: { action: 'simulate_alert', channel: 'whatsapp', recipient_id: 'DEMO-CAREGIVER-001' },
      })
      await refresh()
      setNotice('Simulated WhatsApp alert recorded locally with STOP opt-out copy. No message was sent.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not simulate this alert.')
    } finally {
      setBusy(false)
    }
  }

  async function askAssistant(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setAssistantAnswer(null)
    try {
      const result = await apiRequest('/api/customer/medicine-share', {
        method: 'POST',
        body: { action: 'assistant', text: assistantText, language: assistantLanguage },
      })
      setAssistantAnswer(result)
      setAssistantText('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not run the local assistant fixture.')
    } finally {
      setBusy(false)
    }
  }

  async function escalateAssistant() {
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/customer/medicine-share', {
        method: 'POST',
        body: { action: 'human_escalation', request_id: assistantRequestId || undefined },
      })
      await refresh()
      setNotice('A fixed workflow-only summary was added to the local human-review queue. Your question text was not attached.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the local human-escalation record.')
    } finally {
      setBusy(false)
    }
  }

  if (!localDemo) {
    return <section className="medicine-share-lab">
      <div className="medicine-share-banner"><strong>Local demo only</strong><span>Medicine sharing workflows are disabled outside the isolated mock demo.</span></div>
    </section>
  }

  if (!data) return <section ref={onTrackerReady} className="medicine-share-lab" id="medicine-share-tracker"><p role="status">Loading local medicine-share tracker…</p>{error && <p role="alert">{error}</p>}</section>

  return <section ref={onTrackerReady} className="medicine-share-lab" id="medicine-share-tracker" aria-labelledby="medicine-share-title">
    <header className="medicine-share-header">
      <div>
        <p className="medicine-share-eyebrow">Private household tracker · local test only</p>
        <h2 id="medicine-share-title">Medicine share & expiry tracker</h2>
        <p>Rules, not AI, decide mock eligibility. No real sharing, notifications, or external services are connected.</p>
      </div>
      <span className="medicine-share-demo-badge">Demo only</span>
    </header>

    <aside className="medicine-share-safety-note" role="note">
      <strong>Not medical advice or a safety guarantee.</strong>
      <span>Records stay in this browser. Do not enter real medicines, people, addresses, contact details, or health information. No item is called “safe.”</span>
    </aside>

    {error && <p className="medicine-share-feedback is-error" role="alert">{error}</p>}
    {notice && <p className="medicine-share-feedback" role="status">{notice}</p>}

    {data.consent_required
      ? <div className="medicine-share-consent-card">
        <h3>Choose whether to use the local tracker</h3>
        <p>{data.notice} This consent is separate from the existing medicine cabinet and pharmacy-order features.</p>
        <button type="button" className="storefront-button" disabled={busy} onClick={() => void saveConsent('medicine_share', true)}>Agree to local synthetic testing</button>
      </div>
      : <>
        <div className="medicine-share-consent-row">
          <label><input type="checkbox" checked={data.photo_consent_enabled} disabled={busy} onChange={(event) => void saveConsent('medicine_share_photo', event.target.checked)} /><span>Allow synthetic pack photos in local browser storage (separate consent; revoke by unchecking).</span></label>
          <label><input type="checkbox" checked={data.caregiver_alerts_enabled} disabled={busy} onChange={(event) => void saveConsent('caregiver_alerts', event.target.checked)} /><span>Opt in to simulated caregiver alerts. SMS/WhatsApp will not be sent.</span></label>
          <label><input type="checkbox" checked={data.assistant_consent_enabled} disabled={busy} onChange={(event) => void saveConsent('medicine_share_assistant', event.target.checked)} /><span>Opt in to fixed, non-clinical local helper responses; messages are not retained.</span></label>
        </div>

        <div className="medicine-share-stats items-stretch" aria-label="Local tracker summary">
          <article><strong>{data.items.length}</strong><span>Items logged</span></article>
          <article><strong>{expiringItems.length}</strong><span>Expiring in selected alert windows</span></article>
          <article><strong>{data.items.filter((item) => item.assessment?.can_list).length}</strong><span>Passed mock eligibility rules</span></article>
          <article><strong>{[...data.requests, ...data.guided_requests].filter((item) => item.status === 'owner_review_pending_mock').length}</strong><span>Awaiting owner review</span></article>
          <article><strong>{data.digest.duplicate_groups.length}</strong><span>Cross-household duplicates</span></article>
        </div>

        <nav className="medicine-share-tabs items-stretch" role="tablist" aria-label="Medicine tracker sections" onKeyDown={(event) => {
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')]
          const currentIndex = tabs.indexOf(event.target)
          const nextIndex = event.key === 'Home' ? 0
            : event.key === 'End' ? tabs.length - 1
              : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
          tabs[nextIndex]?.focus()
        }}>
          {[
            ['today', 'Today'],
            ['cabinet', 'My cabinet'],
            ['reminders', 'Reminders'],
            ['requests', 'Requests & handovers'],
            ['help', 'Disposal, help & privacy'],
          ].map(([id, label]) => <button key={id} type="button" role="tab" tabIndex={activeTab === id ? 0 : -1} id={`medicine-share-tab-${id}`} aria-controls={`medicine-share-panel-${id}`} aria-selected={activeTab === id} className={activeTab === id ? 'is-active' : ''} onClick={() => {
            setActiveTab(activeTab === id ? 'today' : id)
            document.getElementById('medicine-share-title')?.scrollIntoView?.({
              block: 'start',
              behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
            })
          }}>{label}</button>)}
        </nav>

        {activeTab === 'today' && <div className="medicine-share-content" role="tabpanel" id="medicine-share-panel-today" aria-labelledby="medicine-share-tab-today">
          <section className="medicine-share-overview">
            <div className="medicine-share-section-heading">
              <div><p className="medicine-share-eyebrow">Your next step</p><h3>Welcome back to your medicine cabinet</h3><p>Review expiry dates and quality checks. This local demo does not recommend taking, stopping, or changing medicines.</p></div>
              <button type="button" className="storefront-button" disabled={busy || data.items.length >= 3} onClick={() => void addStarterKit()}>{data.items.length >= 3 ? 'Starter set added' : 'Add 3 synthetic test records'}</button>
            </div>
            {!data.items.length
              ? <p className="medicine-share-empty">Your demo cabinet is empty. Add three clearly labelled synthetic drafts to see the expiry, duplicate, and review workflows. Photo proof is intentionally not fabricated.</p>
              : <div className="medicine-share-next-actions items-stretch">
                {data.items.slice(0, 3).map((item) => <article key={item.id}>
                  <div><strong>{item.product_name}</strong><StatusPill status={item.assessment?.status} /></div>
                  <p>{expiryLabel(item.assessment?.days_to_expiry, item.expiry_alert_day)} · {nextStepForItem(item)}</p>
                  <button type="button" className="medicine-share-link-button" onClick={() => setActiveTab('cabinet')}>Review item</button>
                </article>)}
              </div>}
          </section>

          <section className="medicine-share-settings-card">
            <div><h3>Expiry alert schedule</h3><p>In-app prompts only; these settings do not send SMS, WhatsApp, or push alerts.</p></div>
            <div className="medicine-share-alert-settings">
              {[90, 30, 0].map((day) => <label key={day}><input type="checkbox" checked={expiryAlertDays.includes(day)} onChange={(event) => setExpiryAlertDays((current) => event.target.checked ? [...current, day].sort((a, b) => b - a) : current.filter((value) => value !== day))} /><span>{day === 0 ? 'Expiry date' : `${day} days before expiry`}</span></label>)}
              <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void saveExpirySettings()}>Save alert settings</button>
            </div>
          </section>

          <section className="medicine-share-settings-card">
            <div><h3>Cabinet review habit</h3><p>Weekly review checks expiring items and duplicates. Seasonal review is a reminder prompt, not medical advice.</p></div>
            <div className="medicine-share-review-actions">
              <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void completeReview('weekly')}>{isReviewCurrent(data.weekly_review_at, 7) ? 'Weekly review completed' : 'Complete weekly check'}</button>
              <span>{data.weekly_review_at ? `Last weekly check: ${new Date(data.weekly_review_at).toLocaleDateString()}` : 'No weekly check recorded yet'}</span>
              <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void completeReview('seasonal')}>{isReviewCurrent(data.seasonal_review_at, 180) ? 'Seasonal review completed' : 'Complete seasonal check'}</button>
              <span>{data.seasonal_review_at ? `Last seasonal check: ${new Date(data.seasonal_review_at).toLocaleDateString()}` : 'Seasonal prompt: review the home kit before monsoon'}</span>
            </div>
          </section>
          <p className="medicine-share-form-note">No offline sync is implemented. Changes remain in this browser’s local demo storage and do not reach a shared backend.</p>
        </div>}

        {activeTab === 'cabinet' && <div className="medicine-share-content" role="tabpanel" id="medicine-share-panel-cabinet" aria-labelledby="medicine-share-tab-cabinet">
          <div className="medicine-share-filter-row" role="group" aria-label="Filter cabinet items">
            {cabinetFilterOptions.map((option) => <button key={option.id} type="button" className={`medicine-share-filter-chip${cabinetFilter === option.id ? ' is-selected' : ''}`} aria-pressed={cabinetFilter === option.id} onClick={() => setCabinetFilter(option.id)}>
              {cabinetFilter === option.id && <span aria-hidden="true">✓ </span>}{option.label} ({option.count})
            </button>)}
          </div>
          <div className="medicine-share-section-heading">
            <div><h3>Log a synthetic pack</h3><p>Manual confirmation only. No real OCR or barcode integration is connected.</p></div>
          </div>
          <aside className="medicine-share-label-preview">
            <div><strong>Label reader test fixture</strong><p>Preview generated synthetic values only; no photo is read, barcode is scanned, or OCR accuracy is claimed.</p></div>
            <button type="button" className="storefront-button secondary" onClick={previewSyntheticLabel}>Preview synthetic label fields</button>
            {labelReadPreview && <div className="medicine-share-label-fields">
              {Object.entries(labelReadPreview).filter(([key]) => key !== 'confidence').map(([key, value]) => <span key={key}><strong>{key.replaceAll('_', ' ')}</strong> {value}</span>)}
              <p>{labelReadPreview.confidence}</p>
              <label className="medicine-share-checkbox"><input type="checkbox" checked={labelReadConfirmed} onChange={(event) => setLabelReadConfirmed(event.target.checked)} /><span>I reviewed and confirmed every field in the editable form below.</span></label>
            </div>}
          </aside>
          <form className="medicine-share-form" onSubmit={(event) => void createItem(event)}>
            <section className="medicine-share-form-section" aria-labelledby="medicine-share-details-heading">
              <div className="medicine-share-form-section-heading">
                <span aria-hidden="true">01</span>
                <div><h4 id="medicine-share-details-heading">Medicine and pack details</h4><p>Match the product and batch information printed on the pack.</p></div>
              </div>
              <div className="medicine-share-form-fields">
                <label>Product name<input value={form.product_name} onChange={(event) => setForm((current) => ({ ...current, product_name: event.target.value }))} required /></label>
                <label>Strength<input value={form.strength} onChange={(event) => setForm((current) => ({ ...current, strength: event.target.value }))} required /></label>
                <label>Form<select value={form.form} onChange={(event) => setForm((current) => ({ ...current, form: event.target.value }))}><option>tablet</option><option>capsule</option><option>syrup</option><option>inhaler</option><option>patch</option><option>sharps</option></select></label>
                <label>Pack size<input value={form.pack_size} onChange={(event) => setForm((current) => ({ ...current, pack_size: event.target.value }))} /></label>
                <label>Pack count
                  <div className="medicine-share-quantity-control">
                    <button type="button" aria-label="Decrease pack count" disabled={Number(form.quantity) <= 1} onClick={() => setForm((current) => ({ ...current, quantity: String(Math.max(1, Number(current.quantity) - 1)) }))}>−</button>
                    <input type="number" min="1" max="100" value={form.quantity} onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))} required />
                    <button type="button" aria-label="Increase pack count" disabled={Number(form.quantity) >= 100} onClick={() => setForm((current) => ({ ...current, quantity: String(Math.min(100, Number(current.quantity) + 1)) }))}>+</button>
                  </div>
                  <span className="medicine-share-field-help">Minimum 1 pack · maximum 100</span>
                </label>
                <label>Batch number<input value={form.batch_number} onChange={(event) => setForm((current) => ({ ...current, batch_number: event.target.value }))} required /></label>
                <label>Manufacturer<input value={form.manufacturer} onChange={(event) => setForm((current) => ({ ...current, manufacturer: event.target.value }))} required /></label>
                <label>Expiry date<input type="date" value={form.expiry_date} onChange={(event) => setForm((current) => ({ ...current, expiry_date: event.target.value }))} required />
                  <span className="medicine-share-field-help" aria-live="polite">{expiryMonthPreview(form.expiry_date) || 'Choose the month and year shown on the pack.'}</span>
                </label>
                <label>Pack condition<select value={form.pack_condition} onChange={(event) => setForm((current) => ({ ...current, pack_condition: event.target.value }))}><option value="sealed">Sealed original pack</option><option value="opened">Opened</option><option value="damaged">Damaged</option></select></label>
              </div>
            </section>

            <section className="medicine-share-form-section" aria-labelledby="medicine-share-storage-heading">
              <div className="medicine-share-form-section-heading">
                <span aria-hidden="true">02</span>
                <div><h4 id="medicine-share-storage-heading">Storage and item type</h4><p>Choose the closest match for how the pack is stored and presented.</p></div>
              </div>
              <div className="medicine-share-form-fields medicine-share-form-fields-classification">
                <fieldset className="medicine-share-choice-fieldset">
                  <legend>Storage condition</legend>
                  <div className="medicine-share-choice-group">
                    {[[ 'ambient', 'Room'], ['cool', 'Cool'], ['cold_chain', 'Cold chain']].map(([value, label]) => <label key={value} className={form.storage_type === value ? 'is-selected' : ''}>
                      <input type="radio" name="medicine-share-storage" value={value} checked={form.storage_type === value} onChange={() => setForm((current) => ({ ...current, storage_type: value }))} />
                      <span>{label}</span>
                    </label>)}
                  </div>
                </fieldset>
                <fieldset className="medicine-share-choice-fieldset medicine-share-category-fieldset">
                  <legend>Item category</legend>
                  <div className="medicine-share-choice-group">
                    {[
                      ['tablet', '▦', 'Tablet'],
                      ['syrup', '◒', 'Syrup or liquid'],
                      ['injection', '↗', 'Injection'],
                      ['inhaler', '◉', 'Inhaler'],
                      ['patch', '▰', 'Patch'],
                      ['sharps', '⌁', 'Sharps'],
                    ].map(([value, icon, label]) => <label key={value} className={form.item_type === value ? 'is-selected' : ''}>
                      <input type="radio" name="medicine-share-item-type" value={value} checked={form.item_type === value} onChange={() => setForm((current) => ({ ...current, item_type: value }))} />
                      <span aria-hidden="true">{icon}</span><span>{label}</span>
                    </label>)}
                  </div>
                </fieldset>
              </div>
            </section>

            <section className="medicine-share-form-section" aria-labelledby="medicine-share-owner-heading">
              <div className="medicine-share-form-section-heading">
                <span aria-hidden="true">03</span>
                <div><h4 id="medicine-share-owner-heading">Household and proof</h4><p>Keep this test record linked to the right household member and pack evidence.</p></div>
              </div>
              <div className="medicine-share-form-fields">
                <label>Household member<select value={form.household_member_id} onChange={(event) => setForm((current) => ({ ...current, household_member_id: event.target.value }))}>{data.household_members.map((member) => <option key={member.id} value={member.id}>{member.label}</option>)}</select></label>
                <label>Estimated waste value (optional, synthetic INR)<input type="number" min="0" max="100000" value={form.estimated_waste_value_inr} onChange={(event) => setForm((current) => ({ ...current, estimated_waste_value_inr: event.target.value }))} /></label>
                <label className="medicine-share-checkbox"><input type="checkbox" checked={form.seal_intact} onChange={(event) => setForm((current) => ({ ...current, seal_intact: event.target.checked }))} /><span>Original seal is intact</span></label>
                <label className="medicine-share-checkbox"><input type="checkbox" checked={form.prescription_required} onChange={(event) => setForm((current) => ({ ...current, prescription_required: event.target.checked }))} /><span>Prescription-only test case</span></label>
                <label className="medicine-share-photo-input">Pack and expiry photo proof<input key={photoInputKey} type="file" accept="image/jpeg,image/png,image/webp" disabled={!data.photo_consent_enabled} onChange={(event) => setPhoto(event.target.files?.[0] || null)} required /></label>
              </div>
            </section>

            <div className="medicine-share-form-actions">
              <p className="medicine-share-form-note">Only synthetic product, batch, and manufacturer values containing “DEMO” are accepted. Photos stay in browser IndexedDB only after separate consent; revoke photo consent to remove local photos.</p>
              {alreadyLogged.length > 0 && <p className="medicine-share-duplicate-notice"><strong>Before-you-buy check:</strong> matching synthetic packs are already logged: {alreadyLogged.map((item) => `${item.quantity} pack(s), expires ${item.expiry_date}`).join('; ')}. This is a duplicate warning only; no purchase suggestion is made.</p>}
              <div className="medicine-share-form-submit">
                <button type="submit" className="storefront-button" aria-describedby={!data.photo_consent_enabled || (Boolean(labelReadPreview) && !labelReadConfirmed) ? 'medicine-share-save-reason' : undefined} disabled={busy || !data.photo_consent_enabled || (Boolean(labelReadPreview) && !labelReadConfirmed)}>{busy ? 'Saving…' : 'Save synthetic item'}</button>
                {!data.photo_consent_enabled && <small id="medicine-share-save-reason" className="medicine-share-action-reason">Enable synthetic photo consent above before saving; the photo stays in this browser.</small>}
                {data.photo_consent_enabled && labelReadPreview && !labelReadConfirmed && <small id="medicine-share-save-reason" className="medicine-share-action-reason">Review and confirm the generated fields before saving.</small>}
              </div>
            </div>
          </form>

          {(data.digest.duplicate_groups.length > 0 || data.digest.expiring_item_ids.length > 0 || data.weekly_review_at) && <aside className="medicine-share-insights">
            <strong>Weekly cabinet check · counts from these local records</strong>
            {data.digest.expiring_item_ids.length > 0 && <p>{data.digest.expiring_count} item(s) expire within 90 days. Check the physical label; reminders do not advise when to take a medicine.</p>}
            {data.digest.duplicate_groups.map((group) => <p key={group.key}>Potential duplicate across synthetic household members: {group.item_ids.map((id) => data.items.find((item) => item.id === id)?.product_name).filter(Boolean).join(', ')}.</p>)}
            {data.weekly_review_at && <span>Last completed {new Date(data.weekly_review_at).toLocaleString()}.</span>}
          </aside>}

          <section className="medicine-share-item-list" aria-labelledby="medicine-share-items-title">
            <div className="medicine-share-section-heading"><div><h3 id="medicine-share-items-title">Your items and next steps</h3><p>Expiry alerts appear in-app using your selected windows; no SMS, push, or clinical reminder is sent.</p></div></div>
            {!data.items.length && <p className="medicine-share-empty">No synthetic packs yet. Add one above to test expiry, safety checks, and disposal routing.</p>}
            {data.items.length > 0 && !visibleCabinetItems.length && <p className="medicine-share-empty">No items match this filter.</p>}
            {visibleCabinetItems.map((item) => <article className="medicine-share-item-card" key={item.id}>
              <div className="medicine-share-item-top">
                <div><h4>{item.product_name} <small>{item.strength}</small></h4><p>{item.manufacturer} · Batch {item.batch_number} · Expires {item.expiry_date}</p></div>
                <StatusPill status={item.assessment?.matched_batch ? 'BATCH_FLAGGED' : item.assessment?.status || item.status} />
              </div>
              <p className="medicine-share-expiry">{expiryLabel(item.assessment?.days_to_expiry, item.expiry_alert_day)} · {item.photo_available ? 'Photo confirmed locally' : 'Photo proof missing'}</p>
              <ExpiryStrip days={item.assessment?.days_to_expiry} status={item.assessment?.status} />
              {item.assessment?.blockers?.length > 0 && <ul className="medicine-share-blockers">{item.assessment.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
              {item.assessment?.notices?.length > 0 && <ul className="medicine-share-notices">{item.assessment.notices.map((message) => <li key={message}>{message}</li>)}</ul>}
              {item.review_flags?.length > 0 && <div className="medicine-share-appeal">
                <strong>Human review flags</strong>
                {item.review_flags.map((flag) => <p key={flag.id}>{flag.reason}</p>)}
                {item.review_flags.some((flag) => flag.status !== 'reviewed_mock') && (item.appeals?.some((appeal) => appeal.status !== 'reviewed_mock')
                  ? <p>Your appeal is waiting for human review.</p>
                  : <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void appealItem(item.id)}>Appeal this mock review decision</button>)}
              </div>}
              <div className="medicine-share-item-actions">
                {!item.prescription_required && <>
                  <button type="button" className="storefront-button secondary" aria-describedby={!item.assessment?.can_list || item.listing_status === 'listed_mock' ? `medicine-share-listing-reason-${item.id}` : undefined} disabled={busy || !item.assessment?.can_list || item.listing_status === 'listed_mock'} onClick={() => void listItem(item.id)}>{item.listing_status === 'listed_mock' ? 'Listed in local demo' : 'Create mock listing'}</button>
                  {(!item.assessment?.can_list || item.listing_status === 'listed_mock') && <small id={`medicine-share-listing-reason-${item.id}`} className="medicine-share-action-reason">
                    {item.listing_status === 'listed_mock' ? 'A local demo listing already exists.' : 'Unavailable until all eligibility blockers above are resolved.'}
                  </small>}
                </>}
                <label>Test recipient
                  <select value={selectedRecipients[item.id] || ''} onChange={(event) => setSelectedRecipients((current) => ({ ...current, [item.id]: event.target.value }))}>
                    <option value="">Choose a synthetic recipient</option>
                    {data.recipients.map((recipient) => <option key={recipient.id} value={recipient.id} disabled={recipient.status !== 'mock_verified'}>{recipient.name} · {recipient.status === 'mock_verified' ? 'verified fixture' : 'pending review'}</option>)}
                  </select>
                </label>
                <button type="button" className="storefront-button secondary" aria-describedby={!item.prescription_required && item.listing_status !== 'listed_mock' ? `medicine-share-request-reason-${item.id}` : undefined} disabled={busy || (!item.prescription_required && item.listing_status !== 'listed_mock')} onClick={() => void createRequest(item)}>{item.prescription_required ? 'Test licensed-clinic request' : 'Create anonymous request'}</button>
                {!item.prescription_required && item.listing_status !== 'listed_mock' && <small id={`medicine-share-request-reason-${item.id}`} className="medicine-share-action-reason">Create a local mock listing first; eligibility rules still apply.</small>}
                <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void loadDisposal(item.id)}>Disposal steps</button>
              </div>
              {item.recommended_recipients?.length > 0 && <aside className="medicine-share-recommendations">
                <strong>Top mock recipient matches · hard checks first</strong>
                <ol>{item.recommended_recipients.slice(0, 3).map((recommendation) => <li key={recommendation.id}>
                  <span>{recommendation.name} · {recommendation.distance_km} km</span>
                  <small>{recommendation.reasons.join(' · ')}</small>
                </li>)}</ol>
                <small>Ranking is synthetic and informational. No request is sent or automatically accepted.</small>
              </aside>}
              {disposalGuidance[item.id] && <div className="medicine-share-disposal-result">
                <strong>Disposal next step · local test</strong>
                <ul>
                  {disposalGuidance[item.id].steps.map((step) => <li key={step}>{step}</li>)}
                  {disposalGuidance[item.id].verified_points.map((point) => <li key={point.id}>{point.name} · {point.source}</li>)}
                </ul>
                <p>{disposalGuidance[item.id].fallback || 'Synthetic directory fixture only. Confirm actual local services independently.'}</p>
              </div>}
              {item.timeline?.length > 0 && <details className="medicine-share-timeline"><summary>Item timeline</summary><ol>{item.timeline.map((event, index) => <li key={`${event.event}-${index}`}>{event.event.replaceAll('_', ' ')} · {new Date(event.created_at).toLocaleString()}</li>)}</ol></details>}
            </article>)}
          </section>
        </div>}

        {activeTab === 'reminders' && <div className="medicine-share-content medicine-share-reminders" role="tabpanel" id="medicine-share-panel-reminders" aria-labelledby="medicine-share-tab-reminders">
          <div className="medicine-share-section-heading">
            <div><p className="medicine-share-eyebrow">Device schedules</p><h3>Medicine reminders</h3><p>Add only the schedule shown on the label or prescription. This demo does not create an Android or iPhone alarm.</p></div>
          </div>
          <p className="medicine-share-safety-note"><strong>Not medical advice.</strong> Missed doses: check with your doctor or pharmacist. This is not an emergency service and does not replace 112.</p>
          <form className="medicine-share-form medicine-share-reminder-form" onSubmit={createReminder}>
            <label>Medicine name<input value={reminderDraft.medicine} onChange={(event) => setReminderDraft((current) => ({ ...current, medicine: event.target.value }))} required /></label>
            <label>Strength<input value={reminderDraft.strength} onChange={(event) => setReminderDraft((current) => ({ ...current, strength: event.target.value }))} placeholder="For example, 500 mg" /></label>
            <label>Schedule text, exactly as entered<textarea value={reminderDraft.doseText} onChange={(event) => setReminderDraft((current) => ({ ...current, doseText: event.target.value }))} placeholder="Copy text from the label or prescription" required /></label>
            <label>Times<input type="time" value={reminderDraft.times} onChange={(event) => setReminderDraft((current) => ({ ...current, times: event.target.value }))} required /><span className="medicine-share-field-help">Enter the local device time.</span></label>
            <fieldset className="medicine-share-choice-fieldset medicine-share-days-fieldset">
              <legend>Days</legend>
              <div className="medicine-share-choice-group">
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => <label key={day} className={reminderDraft.days.includes(day) ? 'is-selected' : ''}>
                  <input type="checkbox" checked={reminderDraft.days.includes(day)} onChange={(event) => setReminderDraft((current) => ({ ...current, days: event.target.checked ? [...current.days, day] : current.days.filter((value) => value !== day) }))} />
                  <span>{day.slice(0, 3)}</span>
                </label>)}
              </div>
            </fieldset>
            <label>Start date<input type="date" value={reminderDraft.startDate} onChange={(event) => setReminderDraft((current) => ({ ...current, startDate: event.target.value }))} required /></label>
            <label>End date<input type="date" value={reminderDraft.endDate} min={reminderDraft.startDate || undefined} onChange={(event) => setReminderDraft((current) => ({ ...current, endDate: event.target.value }))} /></label>
            <label>Pre-alert<select value={reminderDraft.preAlertMinutes} onChange={(event) => setReminderDraft((current) => ({ ...current, preAlertMinutes: event.target.value }))}><option value="5">5 minutes before</option><option value="10">10 minutes before</option><option value="15">15 minutes before</option></select></label>
            <label>Refill threshold, optional<input type="number" min="1" value={reminderDraft.refillThreshold} onChange={(event) => setReminderDraft((current) => ({ ...current, refillThreshold: event.target.value }))} /></label>
            <button type="submit" className="storefront-button" disabled={busy}>Save reminder schedule</button>
          </form>
          {!reminderSchedules.length
            ? <p className="medicine-share-empty">No reminder schedules saved on this device.</p>
            : reminderSchedules.map((schedule) => <article className="medicine-share-request-card medicine-share-reminder-card" key={schedule.id}>
              <div><span className="medicine-share-eyebrow">{schedule.id}</span><h4>{schedule.medicine}{schedule.strength ? ` · ${schedule.strength}` : ''}</h4><p className="medicine-share-dose-text">Schedule: {schedule.doseText}</p></div>
              <p>Time {schedule.times} · {schedule.preAlertMinutes}-minute pre-alert · {schedule.days.length} days</p>
              <p>{schedule.startDate}{schedule.endDate ? ` to ${schedule.endDate}` : ' · No end date'}</p>
              <div className="medicine-share-dose-actions">
                <button type="button" className="storefront-button" onClick={() => logDose(schedule, 'Taken')}>Taken</button>
                <button type="button" className="storefront-button secondary" onClick={() => logDose(schedule, 'Snooze')}>Snooze 10 minutes</button>
                <button type="button" className="medicine-share-link-button" onClick={() => logDose(schedule, 'Skip')}>Skip</button>
              </div>
            </article>)}
          {doseEvents.length > 0 && <details className="medicine-share-timeline"><summary>Recent dose actions</summary><ol>{doseEvents.slice(0, 20).map((dose) => <li key={dose.id}>{dose.action} · {dose.medicine} · {new Date(dose.createdAt).toLocaleString()}{dose.snoozedUntil ? ` · Snoozed until ${new Date(dose.snoozedUntil).toLocaleTimeString()}` : ''}</li>)}</ol></details>}
        </div>}

        {activeTab === 'requests' && <div className="medicine-share-content" role="tabpanel" id="medicine-share-panel-requests" aria-labelledby="medicine-share-tab-requests">
          <div className="medicine-share-filter-row" role="group" aria-label="Filter requests">
            {requestFilterOptions.map((option) => <button key={option.id} type="button" className={`medicine-share-filter-chip${requestFilter === option.id ? ' is-selected' : ''}`} aria-pressed={requestFilter === option.id} onClick={() => setRequestFilter(option.id)}>
              {requestFilter === option.id && <span aria-hidden="true">✓ </span>}{option.label} ({option.count})
            </button>)}
          </div>
          <div className="medicine-share-section-heading"><div><h3>Guided requests and handovers</h3><p>Anonymous local workflow only. No patient name, address, prescription image, or contact details are accepted or exposed.</p></div></div>
          <section className="medicine-share-guided-request">
            <h4>Request assistant · synthetic test</h4>
            <p>Structure a mock household or clinic request. Crisis words stop the flow and show emergency routing; they are not saved.</p>
            <form className="medicine-share-guided-form" onSubmit={(event) => void createGuidedRequest(event)}>
              <label>Test request text<textarea value={guidedRequestText} onChange={(event) => setGuidedRequestText(event.target.value)} maxLength={300} required /></label>
              <button type="button" className="medicine-share-link-button" onClick={() => {
                setGuidedRequestText('DEMO ONLY sample clinic request, urgency standard')
                setGuidedRequestFields((current) => ({ ...current, requester_type: 'clinic' }))
              }}>Fill voice-transcript fixture (no microphone access)</button>
              <label>Product<input value={guidedRequestFields.product_name} onChange={(event) => setGuidedRequestFields((current) => ({ ...current, product_name: event.target.value }))} required /></label>
              <label>Strength<input value={guidedRequestFields.strength} onChange={(event) => setGuidedRequestFields((current) => ({ ...current, strength: event.target.value }))} required /></label>
              <label>Quantity<input type="number" min="1" max="10" value={guidedRequestFields.quantity} onChange={(event) => setGuidedRequestFields((current) => ({ ...current, quantity: event.target.value }))} required /></label>
              <label>Urgency<select value={guidedRequestFields.urgency} onChange={(event) => setGuidedRequestFields((current) => ({ ...current, urgency: event.target.value }))}><option value="standard">Standard</option><option value="urgent">Urgent (mock rank only)</option></select></label>
              <label>Requester<select value={guidedRequestFields.requester_type} onChange={(event) => setGuidedRequestFields((current) => ({ ...current, requester_type: event.target.value }))}><option value="patient">Household</option><option value="clinic">Clinic (synthetic)</option></select></label>
              <label className="medicine-share-checkbox"><input type="checkbox" checked={guidedRequestFields.prescription_required} onChange={(event) => setGuidedRequestFields((current) => ({ ...current, prescription_required: event.target.checked }))} /><span>Prescription-only request fixture</span></label>
              {guidedRequestFields.prescription_required && <label className="medicine-share-checkbox"><input type="checkbox" checked={guidedRequestFields.prescription_attached} onChange={(event) => setGuidedRequestFields((current) => ({ ...current, prescription_attached: event.target.checked }))} /><span>Synthetic prescription marked attached (not verified; no upload)</span></label>}
              <p className="medicine-share-form-note">No prescription upload or clinical review is connected. A prescription-only request without an attachment is routed to a clinic referral; an attachment still requires human review.</p>
              <button type="submit" className="storefront-button" disabled={busy}>Create anonymous mock request</button>
            </form>
            {guidedRequestResult?.crisis && <div className="medicine-share-answer is-crisis" role="alert">
              <strong>Request paused · emergency routing</strong>
              <p>{guidedRequestResult.message}</p>
              <p>Numbers need verification before launch. The request text was not retained.</p>
            </div>}
          </section>
          {!data.requests.length && !data.guided_requests.length && <p className="medicine-share-empty">Requests will appear here after you create a synthetic guided request or clinic-only test request.</p>}
          {(data.requests.length > 0 || data.guided_requests.length > 0)
            && !data.requests.some(requestMatchesFilter)
            && !data.guided_requests.some(requestMatchesFilter)
            && <p className="medicine-share-empty">No requests match this filter.</p>}
          {data.guided_requests.filter(requestMatchesFilter).map((request) => <article className="medicine-share-request-card" key={request.id}>
            <div><span className="medicine-share-eyebrow">{request.anonymous_id}</span><StatusPill status={request.status} /><h4>{request.product_name} · {request.strength}</h4><p>Quantity {request.quantity} · {request.urgency} · {request.requester_type}</p><p>{request.next_step}</p></div>
            <p><strong>Owner:</strong> {request.assigned_owner} · <strong>Deadline:</strong> {new Date(request.deadline_at).toLocaleString()}</p>
            <p className="medicine-share-fallback">{request.fallback}</p>
            <p>Patient identity exposed: no · prescription image stored: no</p>
            <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void reportRequestProblem(request.id)}>Report a problem / request human help</button>
            {request.timeline?.length > 0 && <details className="medicine-share-timeline"><summary>Request timeline</summary><ol>{request.timeline.map((event, index) => <li key={`${event.event}-${index}`}>{event.event.replaceAll('_', ' ')} · {new Date(event.created_at).toLocaleString()}</li>)}</ol></details>}
          </article>)}
          {data.requests.filter(requestMatchesFilter).map((request) => <article className="medicine-share-request-card" key={request.id}>
            <div><span className="medicine-share-eyebrow">{request.anonymous_id}</span><StatusPill status={request.status} /><h4>{request.recipient_name}</h4><p>{request.next_step}</p></div>
            <p><strong>Owner:</strong> {request.assigned_owner} · <strong>Deadline:</strong> {new Date(request.deadline_at).toLocaleString()}</p>
            <p className="medicine-share-fallback">{request.fallback}</p>
            <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void reportRequestProblem(request.id)}>Report a problem / request human help</button>
            {request.handover_id && <div className="medicine-share-handover-actions">
              <p>Two separate confirmations are required. The store-owner account records the recipient confirmation.</p>
              {data.handovers.find((handover) => handover.id === request.handover_id)?.status !== 'both_confirmed_mock' && <button type="button" className="storefront-button secondary" disabled={busy || data.handovers.find((handover) => handover.id === request.handover_id)?.donor_confirmed} onClick={() => void confirmDonor(request.handover_id)}>Confirm as donor</button>}
              <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void reportProblem(request.handover_id)}>Report a problem / request human help</button>
            </div>}
            {request.timeline?.length > 0 && <details className="medicine-share-timeline"><summary>Request timeline</summary><ol>{request.timeline.map((event, index) => <li key={`${event.event}-${index}`}>{event.event.replaceAll('_', ' ')} · {new Date(event.created_at).toLocaleString()}</li>)}</ol></details>}
          </article>)}
        </div>}

        {activeTab === 'help' && <div className="medicine-share-content medicine-share-help-grid items-stretch" role="tabpanel" id="medicine-share-panel-help" aria-labelledby="medicine-share-tab-help">
          <section>
            <h3>Disposal guidance</h3>
            <p>For expired, opened, damaged, or otherwise blocked items, use a verified directory point only if one is available. The list is synthetic and has no real addresses.</p>
            <p className="medicine-share-never-drain">Never flush or pour medicines down drains.</p>
            <p>Keep packs away from children and pets. Used needles and sharps need an approved puncture-resistant container and must never go in household bins. If no verified point is shown, ask the municipal body or a pharmacist.</p>
          </section>
          <section>
            <h3>Caregiver alert simulation</h3>
            <p>Uses only a named synthetic caregiver fixture. Every simulated SMS/WhatsApp message has STOP opt-out copy; nothing leaves this browser.</p>
            <button type="button" className="storefront-button secondary" disabled={busy || !data.caregiver_alerts_enabled} onClick={() => void simulateCaregiverAlert()}>Simulate WhatsApp alert</button>
            {data.alerts.length > 0 && <ul className="medicine-share-alert-list">{data.alerts.map((alert) => <li key={alert.id}><strong>{alert.language === 'hi' ? 'हिंदी · simulated' : 'English · simulated'}</strong><span>{alert.message}</span></li>)}</ul>}
          </section>
          <section>
            <h3>Non-clinical helper</h3>
            <p>Fixed local response only; it cannot diagnose, advise on doses, suggest substitutes, or approve sharing. A pharmacist is one step away.</p>
            <form className="medicine-share-assistant" onSubmit={(event) => void askAssistant(event)}>
              <label htmlFor="medicine-share-helper-language">Response language<select id="medicine-share-helper-language" value={assistantLanguage} onChange={(event) => setAssistantLanguage(event.target.value)}><option value="en">English</option><option value="hi">Hindi</option></select></label>
              <label htmlFor="medicine-share-helper-question">Synthetic test question</label>
              <textarea id="medicine-share-helper-question" value={assistantText} onChange={(event) => setAssistantText(event.target.value)} maxLength={500} required disabled={!data.assistant_consent_enabled} placeholder={data.assistant_consent_enabled ? 'Ask about the local workflow, not personal medical advice.' : 'Opt in above to enable the helper.'} />
              <button type="submit" className="storefront-button secondary" disabled={busy || !data.assistant_consent_enabled}>Ask local helper</button>
            </form>
            <label htmlFor="medicine-share-human-request">Attach a mock request status summary (optional)
              <select id="medicine-share-human-request" value={assistantRequestId} onChange={(event) => setAssistantRequestId(event.target.value)}>
                <option value="">No request selected</option>
                {[...data.guided_requests, ...data.requests].map((request) => <option key={request.id} value={request.id}>{request.anonymous_id} · {request.status}</option>)}
              </select>
            </label>
            {assistantAnswer && <div className={`medicine-share-answer ${assistantAnswer.crisis ? 'is-crisis' : ''}`} role={assistantAnswer.crisis ? 'alert' : 'status'}>
              <strong>{assistantAnswer.crisis ? 'Emergency help' : 'Local helper response'}</strong>
              <p>{assistantAnswer.message || assistantAnswer.answer}</p>
              {assistantAnswer.sources?.map((source) => <small key={source}>Source: {source}</small>)}
              {assistantAnswer.human_help_available && <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void escalateAssistant()}>Escalate workflow question to human</button>}
            </div>}
          </section>
        </div>}

        <footer className="medicine-share-footer">
          <span>Mock-only · browser-local records · no production sync or integrations.</span>
          <button type="button" className="medicine-share-link-button" disabled={busy} onClick={exportLocalRecords}>Export synthetic records</button>
          <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void saveConsent('medicine_share', false)}>Delete local tracker records / revoke consent</button>
        </footer>
      </>}
  </section>
}
