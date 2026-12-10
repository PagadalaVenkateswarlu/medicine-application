import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiRequest } from './lib/api'
import { isLocalDemoBuild, isLocalDemoMode } from './lib/localDemoMode'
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

function dateAfterDays(days) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function isReviewCurrent(timestamp, days) {
  return timestamp && Date.now() - Date.parse(timestamp) < days * 86_400_000
}

function StatusPill({ status }) {
  return <span className={`share-status-pill share-status-${String(status || '').toLocaleLowerCase()}`}>{String(status || 'REVIEW').replaceAll('_', ' ')}</span>
}

export default function MedicineShareLab() {
  const localDemo = isLocalDemoBuild() && isLocalDemoMode()
  const [data, setData] = useState(null)
  const [form, setForm] = useState(initialForm)
  const [expiryAlertDays, setExpiryAlertDays] = useState([90, 30, 0])
  const [photo, setPhoto] = useState(null)
  const [photoInputKey, setPhotoInputKey] = useState(0)
  const [activeTab, setActiveTab] = useState('overview')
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

  const expiringItems = useMemo(() => (data?.items || []).filter((item) => {
    const days = item.assessment?.days_to_expiry
    return days !== null && days !== undefined && days >= 0 && expiryAlertDays.some((window) => days <= window)
  }), [data?.items, expiryAlertDays])
  const alreadyLogged = useMemo(() => (data?.items || []).filter((item) =>
    item.product_name.trim().toLocaleLowerCase() === form.product_name.trim().toLocaleLowerCase()
    && item.strength.trim().toLocaleLowerCase() === form.strength.trim().toLocaleLowerCase()
  ), [data?.items, form.product_name, form.strength])

  function nextStepForItem(item) {
    if (item.assessment?.status === 'DISPOSE') return 'Open disposal guidance'
    if (item.assessment?.status === 'RX_RESTRICTED') return 'Review clinic-only request checks'
    if (item.assessment?.can_list) return 'Create a local mock listing'
    return 'Review quality checks and blockers'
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

  if (!data) return <section className="medicine-share-lab"><p role="status">Loading local medicine-share tracker…</p>{error && <p role="alert">{error}</p>}</section>

  return <section className="medicine-share-lab" aria-labelledby="medicine-share-title">
    <header className="medicine-share-header">
      <div>
        <p className="medicine-share-eyebrow">PRIVATE HOUSEHOLD TRACKER · LOCAL TEST ONLY</p>
        <h2 id="medicine-share-title">Medicine share & expiry tracker</h2>
        <p>Rules, not AI, decide mock eligibility. No real sharing, notifications, or external services are connected.</p>
      </div>
      <span className="medicine-share-demo-badge">DEMO ONLY</span>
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

        <div className="medicine-share-stats" aria-label="Local tracker summary">
          <article><strong>{data.items.length}</strong><span>Items logged</span></article>
          <article><strong>{expiringItems.length}</strong><span>Expiring in selected alert windows</span></article>
          <article><strong>{data.items.filter((item) => item.assessment?.can_list).length}</strong><span>Passed mock eligibility rules</span></article>
          <article><strong>{[...data.requests, ...data.guided_requests].filter((item) => item.status === 'owner_review_pending_mock').length}</strong><span>Awaiting owner review</span></article>
          <article><strong>{data.digest.duplicate_groups.length}</strong><span>Cross-household duplicates</span></article>
        </div>

        <nav className="medicine-share-tabs" aria-label="Medicine tracker sections">
          {[
            ['overview', 'Overview'],
            ['cabinet', 'My cabinet'],
            ['requests', 'Requests & handovers'],
            ['help', 'Disposal, help & privacy'],
          ].map(([id, label]) => <button key={id} type="button" className={activeTab === id ? 'is-active' : ''} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setActiveTab(id)}>{label}</button>)}
        </nav>

        {activeTab === 'overview' && <div className="medicine-share-content">
          <section className="medicine-share-overview">
            <div className="medicine-share-section-heading">
              <div><p className="medicine-share-eyebrow">YOUR NEXT STEP</p><h3>Welcome back to your medicine cabinet</h3><p>Review expiry dates and quality checks. This local demo does not recommend taking, stopping, or changing medicines.</p></div>
              <button type="button" className="storefront-button" disabled={busy || data.items.length >= 3} onClick={() => void addStarterKit()}>{data.items.length >= 3 ? 'Starter set added' : 'Add 3 synthetic test records'}</button>
            </div>
            {!data.items.length
              ? <p className="medicine-share-empty">Your demo cabinet is empty. Add three clearly labelled synthetic drafts to see the expiry, duplicate, and review workflows. Photo proof is intentionally not fabricated.</p>
              : <div className="medicine-share-next-actions">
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

        {activeTab === 'cabinet' && <div className="medicine-share-content">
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
            <label>Product name<input value={form.product_name} onChange={(event) => setForm((current) => ({ ...current, product_name: event.target.value }))} required /></label>
            <label>Strength<input value={form.strength} onChange={(event) => setForm((current) => ({ ...current, strength: event.target.value }))} required /></label>
            <label>Form<select value={form.form} onChange={(event) => setForm((current) => ({ ...current, form: event.target.value }))}><option>tablet</option><option>capsule</option><option>syrup</option><option>inhaler</option><option>patch</option><option>sharps</option></select></label>
            <label>Pack size<input value={form.pack_size} onChange={(event) => setForm((current) => ({ ...current, pack_size: event.target.value }))} /></label>
            <label>Pack count<input type="number" min="1" max="100" value={form.quantity} onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))} required /></label>
            <label>Batch number<input value={form.batch_number} onChange={(event) => setForm((current) => ({ ...current, batch_number: event.target.value }))} required /></label>
            <label>Manufacturer<input value={form.manufacturer} onChange={(event) => setForm((current) => ({ ...current, manufacturer: event.target.value }))} required /></label>
            <label>Expiry date<input type="date" value={form.expiry_date} onChange={(event) => setForm((current) => ({ ...current, expiry_date: event.target.value }))} required /></label>
            <label>Pack condition<select value={form.pack_condition} onChange={(event) => setForm((current) => ({ ...current, pack_condition: event.target.value }))}><option value="sealed">Sealed original pack</option><option value="opened">Opened</option><option value="damaged">Damaged</option></select></label>
            <label>Storage condition<select value={form.storage_type} onChange={(event) => setForm((current) => ({ ...current, storage_type: event.target.value }))}><option value="ambient">Room temperature</option><option value="cool">Cool</option><option value="cold_chain">Cold chain</option></select></label>
            <label>Item category<select value={form.item_type} onChange={(event) => setForm((current) => ({ ...current, item_type: event.target.value }))}><option value="tablet">Tablet</option><option value="syrup">Syrup or liquid</option><option value="injection">Injection</option><option value="inhaler">Inhaler</option><option value="patch">Patch</option><option value="sharps">Sharps</option></select></label>
            <label>Estimated waste value (optional, synthetic INR)<input type="number" min="0" max="100000" value={form.estimated_waste_value_inr} onChange={(event) => setForm((current) => ({ ...current, estimated_waste_value_inr: event.target.value }))} /></label>
            <label>Household member<select value={form.household_member_id} onChange={(event) => setForm((current) => ({ ...current, household_member_id: event.target.value }))}>{data.household_members.map((member) => <option key={member.id} value={member.id}>{member.label}</option>)}</select></label>
            <label className="medicine-share-checkbox"><input type="checkbox" checked={form.seal_intact} onChange={(event) => setForm((current) => ({ ...current, seal_intact: event.target.checked }))} /><span>Original seal is intact</span></label>
            <label className="medicine-share-checkbox"><input type="checkbox" checked={form.prescription_required} onChange={(event) => setForm((current) => ({ ...current, prescription_required: event.target.checked }))} /><span>Prescription-only test case</span></label>
            <label className="medicine-share-photo-input">Pack and expiry photo proof<input key={photoInputKey} type="file" accept="image/jpeg,image/png,image/webp" disabled={!data.photo_consent_enabled} onChange={(event) => setPhoto(event.target.files?.[0] || null)} required /></label>
            <p className="medicine-share-form-note">Only synthetic product, batch, and manufacturer values containing “DEMO” are accepted. Photos stay in browser IndexedDB only after separate consent; revoke photo consent to remove local photos.</p>
            {alreadyLogged.length > 0 && <p className="medicine-share-duplicate-notice"><strong>Before-you-buy check:</strong> matching synthetic packs are already logged: {alreadyLogged.map((item) => `${item.quantity} pack(s), expires ${item.expiry_date}`).join('; ')}. This is a duplicate warning only; no purchase suggestion is made.</p>}
            <button type="submit" className="storefront-button" disabled={busy || !data.photo_consent_enabled || (Boolean(labelReadPreview) && !labelReadConfirmed)}>{busy ? 'Saving…' : 'Save synthetic item'}</button>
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
            {data.items.map((item) => <article className="medicine-share-item-card" key={item.id}>
              <div className="medicine-share-item-top">
                <div><h4>{item.product_name} <small>{item.strength}</small></h4><p>{item.manufacturer} · Batch {item.batch_number} · Expires {item.expiry_date}</p></div>
                <StatusPill status={item.status} />
              </div>
              <p className="medicine-share-expiry">{expiryLabel(item.assessment?.days_to_expiry, item.expiry_alert_day)} · {item.photo_available ? 'Photo confirmed locally' : 'Photo proof missing'}</p>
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
                {!item.prescription_required && <button type="button" className="storefront-button secondary" disabled={busy || !item.assessment?.can_list || item.listing_status === 'listed_mock'} onClick={() => void listItem(item.id)}>{item.listing_status === 'listed_mock' ? 'Listed in local demo' : 'Create mock listing'}</button>}
                <label>Test recipient
                  <select value={selectedRecipients[item.id] || ''} onChange={(event) => setSelectedRecipients((current) => ({ ...current, [item.id]: event.target.value }))}>
                    <option value="">Choose a synthetic recipient</option>
                    {data.recipients.map((recipient) => <option key={recipient.id} value={recipient.id} disabled={recipient.status !== 'mock_verified'}>{recipient.name} · {recipient.status === 'mock_verified' ? 'verified fixture' : 'pending review'}</option>)}
                  </select>
                </label>
                <button type="button" className="storefront-button secondary" disabled={busy || (!item.prescription_required && item.listing_status !== 'listed_mock')} onClick={() => void createRequest(item)}>{item.prescription_required ? 'Test licensed-clinic request' : 'Create anonymous request'}</button>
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

        {activeTab === 'requests' && <div className="medicine-share-content">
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
          {data.guided_requests.map((request) => <article className="medicine-share-request-card" key={request.id}>
            <div><span className="medicine-share-eyebrow">{request.anonymous_id}</span><StatusPill status={request.status} /><h4>{request.product_name} · {request.strength}</h4><p>Quantity {request.quantity} · {request.urgency} · {request.requester_type}</p><p>{request.next_step}</p></div>
            <p><strong>Owner:</strong> {request.assigned_owner} · <strong>Deadline:</strong> {new Date(request.deadline_at).toLocaleString()}</p>
            <p className="medicine-share-fallback">{request.fallback}</p>
            <p>Patient identity exposed: no · prescription image stored: no</p>
            <button type="button" className="medicine-share-link-button" disabled={busy} onClick={() => void reportRequestProblem(request.id)}>Report a problem / request human help</button>
            {request.timeline?.length > 0 && <details className="medicine-share-timeline"><summary>Request timeline</summary><ol>{request.timeline.map((event, index) => <li key={`${event.event}-${index}`}>{event.event.replaceAll('_', ' ')} · {new Date(event.created_at).toLocaleString()}</li>)}</ol></details>}
          </article>)}
          {data.requests.map((request) => <article className="medicine-share-request-card" key={request.id}>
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

        {activeTab === 'help' && <div className="medicine-share-content medicine-share-help-grid">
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
