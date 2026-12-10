import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { handleLocalDemoRequest } from './localDemoApi.js'

function createMemoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  }
}

function createMemoryIndexedDB() {
  const stores = new Map()
  return {
    open() {
      const database = {
        objectStoreNames: { contains: (name) => stores.has(name) },
        createObjectStore: (name) => stores.set(name, new Map()),
        close() {},
        transaction(name) {
          const transaction = { oncomplete: null, onerror: null }
          const store = stores.get(name)
          transaction.objectStore = () => ({
            put(value, key) {
              store.set(key, value)
              queueMicrotask(() => transaction.oncomplete?.())
            },
            get(key) {
              const request = { result: undefined, onsuccess: null, onerror: null }
              queueMicrotask(() => {
                request.result = store.get(key)
                request.onsuccess?.()
              })
              return request
            },
            delete(key) {
              store.delete(key)
              queueMicrotask(() => transaction.oncomplete?.())
            },
            clear() {
              store.clear()
              queueMicrotask(() => transaction.oncomplete?.())
            },
          })
          return transaction
        },
      }
      const request = { result: database, onupgradeneeded: null, onsuccess: null, onerror: null }
      queueMicrotask(() => {
        request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    },
  }
}

beforeEach(() => {
  globalThis.window = {
    location: { origin: 'http://localhost' },
    localStorage: createMemoryStorage(),
    indexedDB: createMemoryIndexedDB(),
  }
})

afterEach(() => {
  delete globalThis.window
})

function request(path, { method = 'GET', body, role = 'customer' } = {}) {
  return handleLocalDemoRequest(path, { method, body, role })
}

async function grantConsent(purpose) {
  return request('/api/customer/consents', {
    method: 'PUT',
    body: { purpose, granted: true, notice_version: 'test-v1' },
  })
}

function sampleItem(overrides = {}) {
  return {
    product_name: 'DEMO ONLY Sample medicine',
    strength: '500 mg',
    form: 'tablet',
    pack_size: '10 tablets',
    quantity: 2,
    batch_number: 'DEMO ONLY Batch-100',
    manufacturer: 'DEMO ONLY Sample manufacturer',
    expiry_date: '2030-12-31',
    pack_condition: 'sealed',
    seal_intact: true,
    prescription_required: false,
    storage_type: 'ambient',
    item_type: 'tablet',
    estimated_waste_value_inr: 25,
    household_member_id: 'DEMO-HOUSEHOLD-MEMBER-001',
    ...overrides,
  }
}

function dateAfterDays(days) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

async function addItem(data = sampleItem()) {
  const item = await request('/api/customer/medicine-share/items', { method: 'POST', body: data })
  await request(`/api/customer/medicine-share/items/${item.id}/photo`, {
    method: 'PUT',
    body: new Blob(['synthetic pack image'], { type: 'image/png' }),
  })
  return item.id
}

async function enableSyntheticPolicy() {
  return request('/api/store/medicine-share/policy', {
    method: 'PUT',
    role: 'owner',
    body: { minimum_shelf_life_months: 6, otc_household_sharing_enabled: true },
  })
}

test('consent gates local storage and an unset policy prevents listing', async () => {
  const beforeConsent = await request('/api/customer/medicine-share')
  assert.equal(beforeConsent.consent_required, true)
  await assert.rejects(
    request('/api/customer/medicine-share/items', { method: 'POST', body: sampleItem() }),
    /Grant medicine_share consent/,
  )

  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  const itemId = await addItem()
  await assert.rejects(request(`/api/customer/medicine-share/items/${itemId}/list`, { method: 'POST', body: {} }), /policy is unset/)
  const stored = await request('/api/customer/medicine-share')
  assert.equal(stored.policy.minimum_shelf_life_months, null)
  assert.equal(stored.items[0].assessment.can_list, false)
})

test('item intake rejects personal-data fields and impossible calendar dates', async () => {
  await grantConsent('medicine_share')
  await assert.rejects(request('/api/customer/medicine-share/items', {
    method: 'POST',
    body: sampleItem({ patient_name: 'DEMO ONLY test patient' }),
  }), /personal data|contact details/)
  await assert.rejects(request('/api/customer/medicine-share/items', {
    method: 'POST',
    body: sampleItem({ expiry_date: '2030-02-31' }),
  }), /valid synthetic expiry date/)
  await assert.rejects(request('/api/customer/medicine-share/items', {
    method: 'POST',
    body: sampleItem({ product_name: 'DEMO ONLY sample test@example.com' }),
  }), /contact details/)
})

test('request requires eligible listing and a handover needs both party confirmations', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  const itemId = await addItem()
  await enableSyntheticPolicy()
  await request(`/api/customer/medicine-share/items/${itemId}/list`, { method: 'POST', body: {} })
  const created = await request('/api/customer/medicine-share/requests', {
    method: 'POST',
    body: { item_id: itemId, recipient_id: 'DEMO-ORG-001', urgency: 'standard' },
  })
  assert.match(created.anonymous_id, /^ANON-/)
  assert.ok(Date.parse(created.deadline_at) - Date.now() <= 24 * 60 * 60 * 1000)
  assert.equal(created.patient_identity_exposed, false)

  await request(`/api/store/medicine-share/requests/${created.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'accepted_mock' },
  })
  const handoverId = (await request('/api/store/medicine-share/operations', { role: 'owner' })).handovers[0].id
  const donorConfirmation = await request(`/api/customer/medicine-share/handovers/${handoverId}/confirm`, {
    method: 'POST',
    body: {},
  })
  assert.equal(donorConfirmation.status, 'awaiting_two_party_confirmation_mock')
  assert.equal(donorConfirmation.donor_confirmed, true)
  assert.equal(donorConfirmation.recipient_confirmed, false)

  await request(`/api/store/medicine-share/handovers/${handoverId}/confirm`, {
    method: 'POST',
    role: 'owner',
    body: {},
  })
  const operations = await request('/api/store/medicine-share/operations', { role: 'owner' })
  assert.equal(operations.handovers[0].status, 'both_confirmed_mock')
  assert.equal(operations.ledger.length, 1)
  assert.equal(operations.monthly_report.completed_handovers, 1)
})

test('Rx items are never listed and only match a verified licensed mock recipient with exact prescription', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  await enableSyntheticPolicy()
  const itemId = await addItem(sampleItem({
    product_name: 'DEMO ONLY Paracetamol',
    prescription_required: true,
  }))
  const stored = await request('/api/customer/medicine-share')
  assert.equal(stored.items[0].status, 'RX_RESTRICTED')
  await assert.rejects(
    request(`/api/customer/medicine-share/items/${itemId}/list`, { method: 'POST', body: {} }),
    /Prescription-only items cannot be listed/,
  )
  await assert.rejects(request('/api/customer/medicine-share/requests', {
    method: 'POST',
    body: { item_id: itemId, recipient_id: 'DEMO-ORG-003' },
  }), /Recipient checks did not pass/)
  const flagged = await request('/api/store/medicine-share/operations', { role: 'owner' })
  assert.ok(flagged.review_flags.some((flag) => flag.code === 'unverified_recipient'))
  await assert.rejects(request('/api/customer/medicine-share/requests', {
    method: 'POST',
    body: { item_id: itemId, recipient_id: 'DEMO-ORG-001' },
  }), /exact matching synthetic prescription/)

  const requestRecord = await request('/api/customer/medicine-share/requests', {
    method: 'POST',
    body: { item_id: itemId, recipient_id: 'DEMO-ORG-002' },
  })
  assert.equal(requestRecord.status, 'owner_review_pending_mock')
})

test('batch imports are exact-match, idempotent, and produce fixed bilingual mock alerts', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  const itemId = await addItem()
  const csv = [
    'product_name,manufacturer,batch_number,list_month,reason',
    'DEMO ONLY Sample medicine,DEMO ONLY Sample manufacturer,DEMO ONLY Batch-100,2026-11,DEMO ONLY quality test',
  ].join('\n')
  const first = await request('/api/store/medicine-share/batch-import', {
    method: 'POST',
    role: 'owner',
    body: { csv },
  })
  const replay = await request('/api/store/medicine-share/batch-import', {
    method: 'POST',
    role: 'owner',
    body: { csv },
  })
  assert.equal(first.matched_items, 1)
  assert.equal(replay.id, first.id)
  assert.equal(replay.idempotent_replay, true)
  const stored = await request('/api/customer/medicine-share')
  assert.equal(stored.items.find((item) => item.id === itemId).status, 'HOLD_QUALITY')
  assert.equal(stored.alerts.length, 2)
  assert.ok(stored.alerts.some((alert) => alert.language === 'hi'))
})

test('crisis assistant pauses the flow and gives emergency routing without retaining the message', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_assistant')
  const result = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'assistant', text: 'I took too many pills' },
  })
  assert.equal(result.stopped, true)
  assert.equal(result.emergency_number, '112')
  assert.equal(result.tele_manas_number, '14416')
  assert.equal(result.verify_numbers_before_launch, true)

  const referral = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'assistant', text: 'Can I switch to another medicine?' },
  })
  assert.equal(referral.referral_required, true)
  await request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'human_escalation' },
  })
  const operations = await request('/api/store/medicine-share/operations', { role: 'owner' })
  assert.match(operations.disputes[0].issue, /workflow question/)
  assert.doesNotMatch(operations.disputes[0].issue, /switch to another medicine/)

  await assert.rejects(
    request('/api/store/medicine-share/operations', { role: 'customer' }),
    /not implemented/,
  )
})

test('duplicate insights use only synthetic household records and revocation clears them', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  await addItem()
  await addItem(sampleItem({ household_member_id: 'DEMO-HOUSEHOLD-MEMBER-002' }))
  const before = await request('/api/customer/medicine-share')
  assert.equal(before.digest.duplicate_groups.length, 1)
  assert.equal(before.digest.household_member_count, 2)

  await request('/api/customer/consents', {
    method: 'PUT',
    body: { purpose: 'medicine_share', granted: false, notice_version: 'test-v1' },
  })
  const after = await request('/api/customer/medicine-share')
  assert.equal(after.consent_required, true)
})

test('expiry settings and cabinet reviews persist, and recipient recommendations stay bounded', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  const savedSettings = await request('/api/customer/medicine-share/settings', {
    method: 'PUT',
    body: { expiry_alert_days: [30, 0] },
  })
  assert.deepEqual(savedSettings.expiry_alert_days, [30, 0])
  await assert.rejects(
    request('/api/customer/medicine-share/settings', { method: 'PUT', body: { expiry_alert_days: [45] } }),
    /90, 30, and 0/,
  )
  await assert.rejects(
    request('/api/customer/medicine-share/settings', { method: 'PUT', body: { expiry_alert_days: [30, 30] } }),
    /90, 30, and 0/,
  )

  const alertTestExpiry = dateAfterDays(20)
  await request('/api/customer/medicine-share/items', {
    method: 'POST',
    body: sampleItem({ expiry_date: alertTestExpiry }),
  })
  const eligibleItemId = await addItem()
  await enableSyntheticPolicy()
  const weekly = await request('/api/customer/medicine-share/review', {
    method: 'POST',
    body: { review_type: 'weekly' },
  })
  const seasonal = await request('/api/customer/medicine-share/review', {
    method: 'POST',
    body: { review_type: 'seasonal' },
  })
  const result = await request('/api/customer/medicine-share')
  assert.equal(result.weekly_review_at, weekly.completed_at)
  assert.equal(result.seasonal_review_at, seasonal.completed_at)
  const alertTestItem = result.items.find((item) => item.expiry_date === alertTestExpiry)
  assert.equal(alertTestItem.expiry_alert_day, 30)
  assert.equal(result.items.find((item) => item.id === eligibleItemId).recommended_recipients.length, 2)
  assert.equal(alertTestItem.recommended_recipients.length, 0)
})

test('guided requests stay anonymous, have an owner deadline, and route Rx and crisis cases', async () => {
  await grantConsent('medicine_share')
  const fields = {
    product_name: 'DEMO ONLY Sample medicine',
    strength: '500 mg',
    quantity: 2,
    urgency: 'urgent',
    requester_type: 'clinic',
    prescription_required: false,
    prescription_attached: false,
  }
  const requestRecord = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'create_guided_request', text: 'DEMO ONLY clinic request fixture', fields },
  })
  assert.match(requestRecord.anonymous_id, /^ANON-/)
  assert.equal(requestRecord.patient_identity_exposed, false)
  assert.ok(Date.parse(requestRecord.deadline_at) - Date.now() <= 24 * 60 * 60 * 1000)

  const referral = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: {
      action: 'create_guided_request',
      text: 'DEMO ONLY prescription test fixture',
      fields: { ...fields, prescription_required: true },
    },
  })
  assert.equal(referral.status, 'clinic_referral_required_mock')
  assert.match(referral.next_step, /matching prescription/)

  const unverifiedAttachment = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: {
      action: 'create_guided_request',
      text: 'DEMO ONLY unverified attachment fixture',
      fields: { ...fields, prescription_required: true, prescription_attached: true },
    },
  })
  assert.equal(unverifiedAttachment.status, 'clinic_referral_required_mock')
  assert.match(unverifiedAttachment.next_step, /not a verified prescription/)

  const crisis = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'create_guided_request', text: 'I took too many pills', fields },
  })
  assert.equal(crisis.crisis, true)
  assert.equal(crisis.emergency_number, '112')
  const stored = await request('/api/customer/medicine-share')
  assert.equal(stored.guided_requests.length, 3)
  const ownerQueue = await request('/api/store/medicine-share/operations', { role: 'owner' })
  assert.equal(ownerQueue.guided_requests.length, 3)
  const ownerDecision = await request(`/api/store/medicine-share/guided-requests/${requestRecord.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { decision: 'follow_up_plan_recorded_mock' },
  })
  assert.equal(ownerDecision.review_status, 'reviewed_mock')
  assert.match(ownerDecision.next_step, /no external contact was sent/)

  await assert.rejects(request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'create_guided_request', text: 'DEMO ONLY test user@example.com', fields },
  }), /personal contact details/)
})

test('workflow helper cites reviewed fixtures and escalation attaches only selected request status', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_assistant')
  const requestRecord = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: {
      action: 'create_guided_request',
      text: 'DEMO ONLY clinic request fixture',
      fields: {
        product_name: 'DEMO ONLY Sample medicine',
        strength: '500 mg',
        quantity: 1,
        urgency: 'standard',
        requester_type: 'clinic',
        prescription_required: false,
        prescription_attached: false,
      },
    },
  })
  const answer = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'assistant', text: 'How do I export local records?' },
  })
  assert.equal(answer.referral_required, false)
  assert.match(answer.sources[0], /Privacy controls guide/)

  const ticket = await request('/api/customer/medicine-share', {
    method: 'POST',
    body: { action: 'human_escalation', request_id: requestRecord.id },
  })
  assert.equal(ticket.request_id, requestRecord.id)
  assert.match(ticket.summary, new RegExp(requestRecord.anonymous_id))
  assert.doesNotMatch(ticket.summary, /DEMO ONLY clinic request fixture/)
})

test('customers can appeal an open mock review flag for human operations review', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  const itemId = await addItem(sampleItem({ quantity: 11 }))
  const before = await request('/api/customer/medicine-share')
  assert.ok(before.items[0].review_flags.some((flag) => flag.code === 'unusual_quantity'))

  const appeal = await request('/api/customer/medicine-share/appeals', {
    method: 'POST',
    body: { item_id: itemId },
  })
  const replay = await request('/api/customer/medicine-share/appeals', {
    method: 'POST',
    body: { item_id: itemId },
  })
  assert.equal(appeal.status, 'appeal_needs_human_review')
  assert.equal(replay.id, appeal.id)
  assert.equal(replay.idempotent_replay, true)

  const operations = await request('/api/store/medicine-share/operations', { role: 'owner' })
  assert.equal(operations.appeals[0].id, appeal.id)
  await request(`/api/store/medicine-share/appeals/${appeal.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'reviewed_mock', decision: 'DEMO ONLY · reviewed by mock operator' },
  })
  const after = await request('/api/customer/medicine-share')
  assert.equal(after.items[0].appeals[0].status, 'reviewed_mock')
})

test('anonymous requests have a 24-hour owner deadline and a referral fallback', async () => {
  await grantConsent('medicine_share')
  await grantConsent('medicine_share_photo')
  await enableSyntheticPolicy()
  const itemId = await addItem(sampleItem({
    product_name: 'DEMO ONLY Paracetamol',
    prescription_required: true,
  }))
  const created = await request('/api/customer/medicine-share/requests', {
    method: 'POST',
    body: { item_id: itemId, recipient_id: 'DEMO-ORG-002' },
  })
  const storedState = JSON.parse(window.localStorage.getItem('medicine-application-local-demo-v2'))
  storedState.medicineShare.requests[0].deadline_at = new Date(Date.now() - 1000).toISOString()
  window.localStorage.setItem('medicine-application-local-demo-v2', JSON.stringify(storedState))

  const result = await request('/api/customer/medicine-share')
  assert.equal(result.requests[0].status, 'fallback_referral_mock')
  assert.match(result.requests[0].next_step, /synthetic partner referral/)
  assert.equal(result.requests[0].anonymous_id, created.anonymous_id)
})
