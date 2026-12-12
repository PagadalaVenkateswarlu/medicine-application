import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from './lib/api'
import { isLocalDemoBuild, isLocalDemoMode } from './lib/localDemoMode'
import './MedicineShareOperations.css'

const sampleCsv = [
  'product_name,manufacturer,batch_number,list_month,reason',
  'DEMO ONLY Paracetamol,DEMO ONLY Sample manufacturer,DEMO ONLY Batch-100,2026-11,DEMO ONLY quality test fixture',
].join('\n')

export default function MedicineShareOperations() {
  const localDemo = isLocalDemoBuild() && isLocalDemoMode()
  const [data, setData] = useState(null)
  const [minimumMonths, setMinimumMonths] = useState('')
  const [otcEnabled, setOtcEnabled] = useState(false)
  const [csv, setCsv] = useState(sampleCsv)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    if (!localDemo) return
    const result = await apiRequest('/api/store/medicine-share/operations')
    setData(result)
    setMinimumMonths(result.policy.minimum_shelf_life_months ?? '')
    setOtcEnabled(result.policy.otc_household_sharing_enabled === true)
    return result
  }, [localDemo])

  useEffect(() => {
    let active = true
    if (!localDemo) return undefined
    apiRequest('/api/store/medicine-share/operations')
      .then((result) => {
        if (!active) return
        setData(result)
        setMinimumMonths(result.policy.minimum_shelf_life_months ?? '')
        setOtcEnabled(result.policy.otc_household_sharing_enabled === true)
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load local share operations.') })
    return () => { active = false }
  }, [localDemo])

  async function runAction(action, successMessage) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      await refresh()
      setNotice(successMessage)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The local operation could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function savePolicy(event) {
    event.preventDefault()
    await runAction(() => apiRequest('/api/store/medicine-share/policy', {
      method: 'PUT',
      body: {
        minimum_shelf_life_months: minimumMonths === '' ? null : Number(minimumMonths),
        otc_household_sharing_enabled: otcEnabled,
      },
    }), 'Synthetic test policy saved. This is not pharmacist approval or legal permission.')
  }

  async function importCsv(event) {
    event.preventDefault()
    await runAction(() => apiRequest('/api/store/medicine-share/batch-import', {
      method: 'POST',
      body: { csv },
    }), 'Synthetic batch list imported locally. Alerts are saved as simulated records; none were sent.')
  }

  async function reviewRequest(request, status) {
    await runAction(() => apiRequest(`/api/store/medicine-share/requests/${request.id}`, {
      method: 'PATCH',
      body: { status },
    }), `Human review recorded as ${status.replaceAll('_', ' ')}.`)
  }

  async function reviewGuidedRequest(request, decision) {
    await runAction(() => apiRequest(`/api/store/medicine-share/guided-requests/${request.id}`, {
      method: 'PATCH',
      body: { decision },
    }), 'Synthetic next-step plan recorded locally. No referral or external contact was sent.')
  }

  async function confirmRecipient(handoverId) {
    await runAction(() => apiRequest(`/api/store/medicine-share/handovers/${handoverId}/confirm`, {
      method: 'POST',
      body: {},
    }), 'Recipient confirmation recorded. The handover closes only after both parties confirm.')
  }

  async function resolveDispute(disputeId) {
    await runAction(() => apiRequest(`/api/store/medicine-share/disputes/${disputeId}`, {
      method: 'PATCH',
      body: { status: 'resolved_mock', resolution: 'DEMO ONLY · reviewed by mock operator' },
    }), 'Local human-review status recorded.')
  }

  async function reviewFlag(flagId) {
    await runAction(() => apiRequest(`/api/store/medicine-share/review-flags/${flagId}`, {
      method: 'PATCH',
      body: { status: 'reviewed_mock', decision: 'DEMO ONLY · reviewed by mock operator' },
    }), 'Human review action recorded locally.')
  }

  async function reviewAppeal(appealId) {
    await runAction(() => apiRequest(`/api/store/medicine-share/appeals/${appealId}`, {
      method: 'PATCH',
      body: { status: 'reviewed_mock', decision: 'DEMO ONLY · reviewed by mock operator' },
    }), 'Human appeal review recorded locally.')
  }

  async function verifyRecipient(recipientId) {
    await runAction(() => apiRequest(`/api/store/medicine-share/recipients/${recipientId}`, {
      method: 'PATCH',
      body: { status: 'mock_verified', registration_verified: true, license_verified: true },
    }), 'Synthetic recipient verification fixture updated. No documents or licence were verified.')
  }

  if (!localDemo) return <div className="share-ops-info">The medicine-share operations lab is disabled outside local demo mode.</div>
  if (!data) return <div className="share-ops-info">{error || 'Loading local medicine-share operations…'}</div>

  return <section className="share-ops" aria-labelledby="share-ops-title">
    <header className="share-ops-heading">
      <div>
        <p>LOCAL OPERATIONS · SYNTHETIC DATA ONLY</p>
        <h3 id="share-ops-title">Medicine share operations lab</h3>
        <span>Human review is simulated. This screen does not verify organizations, licenses, legal policy, or real stock.</span>
      </div>
      <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void refresh()}>Refresh</button>
    </header>

    {error && <p className="share-ops-message is-error" role="alert">{error}</p>}
    {notice && <p className="share-ops-message" role="status">{notice}</p>}
    <aside className="share-ops-warning" role="note"><strong>Default is fail-closed:</strong> minimum shelf-life policy is unset and household OTC sharing is off. Changing either below creates only a local test scenario, never an approved policy.</aside>

    <div className="share-ops-grid items-stretch">
      <section className="share-ops-card">
        <h4>Eligibility test policy</h4>
        <form className="share-ops-policy-form" onSubmit={(event) => void savePolicy(event)}>
          <label>Minimum shelf-life test threshold (months)
            <input type="number" min="1" max="36" placeholder="Unset · blocks eligibility" value={minimumMonths} onChange={(event) => setMinimumMonths(event.target.value)} />
          </label>
          <label className="share-ops-check"><input type="checkbox" checked={otcEnabled} onChange={(event) => setOtcEnabled(event.target.checked)} /><span>Enable OTC household sharing in local test scenario</span></label>
          <button type="submit" className="storefront-button secondary" disabled={busy}>Save mock scenario</button>
        </form>
        <p className="share-ops-muted">Current: {data.policy.minimum_shelf_life_months === null ? 'unset' : `${data.policy.minimum_shelf_life_months} months`} · OTC {data.policy.otc_household_sharing_enabled ? 'test enabled' : 'off'}</p>
      </section>

      <section className="share-ops-card">
        <h4>Import synthetic batch CSV</h4>
        <p>Required exact match: product, manufacturer, batch. Re-imports are idempotent. “No match” never means safe.</p>
        <form className="share-ops-csv-form" onSubmit={(event) => void importCsv(event)}>
          <label htmlFor="share-ops-csv">CSV fixture</label>
          <textarea id="share-ops-csv" value={csv} onChange={(event) => setCsv(event.target.value)} rows="5" spellCheck="false" />
          <button type="submit" className="storefront-button secondary" disabled={busy}>Import synthetic list</button>
        </form>
        <p className="share-ops-muted">{data.batch_imports.length} local import(s); {data.audit.filter((event) => event.action === 'synthetic_batch_list_imported').length} import audit event(s).</p>
      </section>
    </div>

    <section className="share-ops-card">
      <h4>Recipient review fixtures</h4>
      <p>Approval state is a mock scenario only. Real verification requires registration documents, a responsible person, licence checks where required, and independent human review.</p>
      <div className="share-ops-list">{data.recipients.map((recipient) => <article key={recipient.id}>
        <div><strong>{recipient.name}</strong><span>{recipient.type} · {recipient.region} · {recipient.status.replaceAll('_', ' ')}</span><small>Registration fixture: {recipient.registration_verified ? 'pass' : 'pending'} · Licence fixture: {recipient.license_required ? (recipient.license_verified ? 'pass' : 'pending') : 'not required in fixture'}</small></div>
        {recipient.status !== 'mock_verified' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void verifyRecipient(recipient.id)}>Mark mock verified</button>}
      </article>)}</div>
    </section>

    <section className="share-ops-card">
      <h4>Request review queue</h4>
      {!data.requests.length && <p>No anonymous mock requests yet. Create one from the customer tracker.</p>}
      <div className="share-ops-list">{data.requests.map((request) => <article key={request.id}>
        <div><strong>{request.anonymous_id} · {request.recipient_name}</strong><span>Status: {request.status.replaceAll('_', ' ')} · assigned {request.assigned_owner}</span><small>Deadline {new Date(request.deadline_at).toLocaleString()} · PII excluded: {request.patient_identity_exposed ? 'no' : 'yes'}</small></div>
        {request.status === 'owner_review_pending_mock' && <div className="share-ops-actions">
          <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void reviewRequest(request, 'accepted_mock')}>Accept mock request</button>
          <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void reviewRequest(request, 'declined_mock')}>Decline</button>
          <button type="button" className="share-ops-text-button" disabled={busy} onClick={() => void reviewRequest(request, 'human_review_mock')}>Needs human review</button>
        </div>}
        <p>{request.next_step}</p>
      </article>)}</div>
    </section>

    <section className="share-ops-card">
      <h4>Guided request next steps</h4>
      {!data.guided_requests.length && <p>No synthetic guided requests are waiting for an owner decision.</p>}
      <div className="share-ops-list">{data.guided_requests.map((request) => <article key={request.id}>
        <div><strong>{request.anonymous_id} · {request.product_name}</strong><span>{request.status.replaceAll('_', ' ')} · {request.urgency} · {request.requester_type}</span><small>Owner {request.assigned_owner} · deadline {new Date(request.deadline_at).toLocaleString()} · identity excluded</small></div>
        <p>{request.next_step}</p>
        {request.review_status !== 'reviewed_mock' && <div className="share-ops-actions">
          <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void reviewGuidedRequest(request, 'referral_recorded_mock')}>Record referral plan</button>
          <button type="button" className="share-ops-text-button" disabled={busy} onClick={() => void reviewGuidedRequest(request, 'follow_up_plan_recorded_mock')}>Record human follow-up plan</button>
        </div>}
      </article>)}</div>
    </section>

    <section className="share-ops-card">
      <h4>Two-party handovers</h4>
      {!data.handovers.length && <p>No handovers yet. Accept a request to create a two-party test handover.</p>}
      <div className="share-ops-list">{data.handovers.map((handover) => <article key={handover.id}>
        <div><strong>{handover.id}</strong><span>Status: {handover.status.replaceAll('_', ' ')}</span><small>Donor: {handover.donor_confirmed ? 'confirmed' : 'awaiting'} · Recipient: {handover.recipient_confirmed ? 'confirmed' : 'awaiting'}</small></div>
        {!handover.recipient_confirmed && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void confirmRecipient(handover.id)}>Confirm as mock recipient</button>}
      </article>)}</div>
    </section>

    <section className="share-ops-card">
      <h4>Disputes and human review</h4>
      {!data.disputes.length && !data.review_flags.length && !data.appeals.length && <p>No current flags. All mock decisions require a human action; no account is automatically suspended.</p>}
      <div className="share-ops-list">{data.disputes.map((dispute) => <article key={dispute.id}>
        <div><strong>{dispute.issue}</strong><span>{dispute.id} · {dispute.status.replaceAll('_', ' ')}</span><small>{dispute.contact_path}</small></div>
        {dispute.status !== 'resolved_mock' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void resolveDispute(dispute.id)}>Record human follow-up</button>}
      </article>)}</div>
      <div className="share-ops-list">{data.review_flags.map((flag) => <article key={flag.id}>
        <div><strong>{flag.code.replaceAll('_', ' ')}</strong><span>{flag.reason}</span><small>{flag.status.replaceAll('_', ' ')} · {flag.item_id || flag.request_id}</small></div>
        {flag.status !== 'reviewed_mock' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void reviewFlag(flag.id)}>Record human review</button>}
      </article>)}</div>
      <div className="share-ops-list">{data.appeals.map((appeal) => <article key={appeal.id}>
        <div><strong>{appeal.reason}</strong><span>{appeal.id} · {appeal.status.replaceAll('_', ' ')}</span><small>Item {appeal.item_id} · {appeal.contact_path}</small></div>
        {appeal.status !== 'reviewed_mock' && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void reviewAppeal(appeal.id)}>Review appeal</button>}
      </article>)}</div>
    </section>

    <div className="share-ops-grid items-stretch">
      <section className="share-ops-card">
        <h4>NGO / clinic stock ledger · FIFO</h4>
        <p>Completed synthetic handovers appear earliest-expiry first; every row includes a mock staff ID and time.</p>
        {!data.ledger.length && <p>No confirmed stock yet. Both donor and recipient must confirm first.</p>}
        <div className="share-ops-list">{data.ledger.map((entry) => <article key={entry.id}>
          <div><strong>{entry.item_name} · qty {entry.quantity}</strong><span>Expires {entry.expiry_date} · staff {entry.staff_id}</span><small>{new Date(entry.created_at).toLocaleString()}</small></div>
        </article>)}</div>
      </section>
      <section className="share-ops-card">
        <h4>Monthly impact · synthetic</h4>
        <dl className="share-ops-impact">
          <div><dt>Month</dt><dd>{data.monthly_report.month}</dd></div>
          <div><dt>Confirmed mock handovers</dt><dd>{data.monthly_report.completed_handovers}</dd></div>
          <div><dt>Pack records</dt><dd>{data.monthly_report.item_count}</dd></div>
          <div><dt>Entered synthetic waste-value estimate</dt><dd>₹{data.monthly_report.estimated_waste_value_inr}</dd></div>
        </dl>
        <p className="share-ops-muted">This report is local mock data, not verified impact or a leaderboard. No rupee value is inferred when none was entered.</p>
      </section>
    </div>

    <details className="share-ops-audit">
      <summary>Local audit log ({data.audit.length})</summary>
      <ol>{data.audit.map((event) => <li key={event.id}><strong>{event.action.replaceAll('_', ' ')}</strong> · {new Date(event.created_at).toLocaleString()}</li>)}</ol>
    </details>
  </section>
}
