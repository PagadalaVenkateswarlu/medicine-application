import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { handleLocalDemoRequest } from './localDemoApi.js'
import { demoConditionCategories, demoImagingCategories } from './demoDiagnosticCategories.js'
import { demoDiagnosticListings } from './demoDiagnosticListings.js'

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
    indexedDB: undefined,
  }
})

afterEach(() => {
  delete globalThis.window
})

test('exposes enabled synthetic features without contacting providers', async () => {
  const response = await handleLocalDemoRequest('/api/features', { role: null })

  assert.equal(response.offline_demo, true)
  assert.equal(response.synthetic_test_mode, true)
  assert.equal(response.features.medicine_cabinet, true)
  assert.equal(response.features.medication_reminders, true)
  assert.equal(response.features.teleconsultation, true)
  assert.equal(response.features.lab_requests, true)
  assert.equal(response.features.payments, true)
  assert.equal(response.features.subscriptions, true)
  assert.equal(response.mock_providers, true)
})

test('routes local demo emergencies to emergency services, not pharmacy chat', async () => {
  const response = await handleLocalDemoRequest('/api/rag/answers', {
    method: 'POST',
    body: { query: 'I may have taken an overdose' },
    role: 'customer',
  })

  assert.equal(response.handoff, true)
  assert.equal(response.handoff_reason, 'emergency')
  assert.match(response.answer, /Do not wait/)
})

test('filters mock public catalog results by listed product category', async () => {
  const categories = await handleLocalDemoRequest('/api/public/catalog/categories', {
    method: 'POST',
    body: { region: 'Hyderabad' },
  })
  assert.ok(categories.length > 0)

  const catalog = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { region: 'Hyderabad', category: categories[0] },
  })

  assert.ok(catalog.length > 0)
  assert.ok(catalog.every((store) =>
    store.medicines.length > 0
    && store.medicines.every((medicine) => medicine.category.toLocaleLowerCase() === categories[0].toLocaleLowerCase())
  ))
})

test('limits mock pharmacy catalog results to the selected region', async () => {
  const hyderabadCatalog = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { region: 'Hyderabad, Telangana, India' },
  })
  assert.ok(hyderabadCatalog.length > 0)
  assert.ok(hyderabadCatalog.every((store) => store.region === 'Hyderabad'))

  const secunderabadCatalog = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { region: 'Secunderabad' },
  })
  assert.ok(secunderabadCatalog.length > 0)
  assert.ok(secunderabadCatalog.every((store) => store.region === 'Secunderabad'))

  const categories = await handleLocalDemoRequest('/api/public/catalog/categories', {
    method: 'POST',
    body: { region: 'No Pharmacy Town' },
  })
  assert.deepEqual(categories, [])

  const emptyCatalog = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { region: 'No Pharmacy Town' },
  })
  assert.deepEqual(emptyCatalog, [])
})

test('shows opt-in simulated catalog matches from public listings in the selected region', async () => {
  const response = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: {
      query: 'paracetmol 500 mg',
      region: 'Hyderabad',
      ai_assist: true,
    },
  })

  const matches = response.flatMap((store) =>
    store.medicines.map((medicine) => ({ store, medicine }))
  )
  assert.equal(matches.length, 1)
  assert.equal(matches[0].medicine.id, 1)
  assert.equal(matches[0].medicine.ai_assisted, true)
  assert.equal(matches[0].medicine.ai_match_rank, 1)
  assert.equal(matches[0].store.region, 'Hyderabad')
  assert.match(matches[0].medicine.ai_match_reason, /public demo listing/)
})

test('mock catalog suggestions require opt-in and do not handle medical-advice queries', async () => {
  const withoutOptIn = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { query: 'paracetmol 500 mg', region: 'Hyderabad' },
  })
  assert.deepEqual(withoutOptIn, [])

  const medicalQuery = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { query: 'what should I take for headache', region: 'Hyderabad', ai_assist: true },
  })
  assert.ok(medicalQuery.every((store) =>
    store.medicines.every((medicine) => medicine.ai_assisted !== true)
  ))
})

test('provides illustrated sample products for every customer demo category', async () => {
  const samples = [
    ['Allergy', 'allergy'],
    ['Baby care', 'baby-care'],
    ['Cold and cough', 'cold-and-cough'],
    ['Digestive care', 'digestive-care'],
    ['Eye care', 'eye-care'],
    ['First aid and wound care', 'first-aid'],
    ['Health devices', 'health-devices'],
    ['Nutrition', 'nutrition'],
    ['Other', 'other'],
    ['Pain relief', 'pain-relief'],
    ['Personal care', 'personal-care'],
    ['Skin care', 'skin-care'],
    ['Vitamin', 'vitamins'],
  ]

  for (const [category, illustration] of samples) {
    const catalog = await handleLocalDemoRequest('/api/public/catalog', {
      method: 'POST',
      body: { category },
    })
    const sampleStore = catalog.find((store) => store.id === 'demo-category-samples')
    assert.ok(sampleStore, `expected a demo sample store for ${category}`)
    assert.equal(sampleStore.medicines.length, 2)
    assert.ok(sampleStore.medicines.every((medicine) =>
      medicine.category === category
      && medicine.name.startsWith('DEMO ONLY -')
      && medicine.image_url === `demo-category:${illustration}`
    ))
  }
})

test('provides clearly synthetic diagnostic options for every demo category', () => {
  const categories = [...demoImagingCategories, ...demoConditionCategories]
  assert.deepEqual(
    Object.keys(demoDiagnosticListings).sort(),
    categories.map(({ id }) => id).sort(),
  )

  for (const category of categories) {
    const options = demoDiagnosticListings[category.id]
    assert.ok(options.length >= 3, `expected multiple sample options for ${category.name}`)
    assert.ok(options.every((option) =>
      option.name.includes('(sample)')
      && option.mockPrice > 0
      && option.mockReferencePrice > 0
      && option.sampleCollection.includes('mock option')
    ))
  }
})

test('persists customer orders for the owner and labels all delivery as simulated', async () => {
  const response = await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      customer_name: 'DEMO Customer',
      customer_phone: '0000000000',
      delivery_address: 'Synthetic test address',
      privacy_notice_accepted: true,
      items: [{ medicine_id: 1, quantity: 2 }],
    },
  })
  const ownerOrders = await handleLocalDemoRequest('/api/orders', { role: 'owner' })
  const customerOrders = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })

  assert.equal(ownerOrders.length, 1)
  assert.equal(customerOrders[0].id, ownerOrders[0].id)
  assert.equal(ownerOrders[0].mock_delivery_events.find((event) => event.channel === 'sms').status, 'simulated')
  assert.match(response.notification_status, /were not sent/)
})

test('requires photo consent and returns explicitly simulated OCR text', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/medicine-cabinet/ocr', { method: 'POST', role: 'customer', body: {} }),
    /consent/,
  )

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'medicine_cabinet_photo', granted: true },
  })
  const response = await handleLocalDemoRequest('/api/medicine-cabinet/ocr', {
    method: 'POST',
    role: 'customer',
    body: { image_data: 'not processed' },
  })

  assert.equal(response.mock_only, true)
  assert.equal(response.provider, 'local_demo_simulation')
  assert.match(response.text, /image was not processed/)
})

test('stores mock product photos locally and exposes them only for listed products', async () => {
  window.indexedDB = createMemoryIndexedDB()
  const photo = new Blob(['synthetic product photo'], { type: 'image/png' })
  await handleLocalDemoRequest('/api/medicines/1/image', {
    method: 'PUT',
    role: 'owner',
    body: photo,
  })

  const catalog = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { query: 'Paracetamol' },
  })
  assert.equal(catalog[0].medicines[0].image_available, true)
  const storedPhoto = await handleLocalDemoRequest('/api/medicines/1/image', {
    role: null,
    responseType: 'blob',
  })
  assert.equal(storedPhoto.size, photo.size)

  await assert.rejects(
    handleLocalDemoRequest('/api/medicines/1/image', {
      method: 'PUT',
      role: 'staff',
      body: photo,
    }),
    /Only the mock store owner/,
  )
  await assert.rejects(
    handleLocalDemoRequest('/api/medicines/1/image', {
      method: 'PUT',
      role: 'owner',
      body: new Blob(['not an image'], { type: 'text/plain' }),
    }),
    /Choose a JPEG, PNG, or WebP/,
  )
  await handleLocalDemoRequest('/api/medicines/1/image', {
    method: 'DELETE',
    role: 'owner',
  })
  const afterRemoval = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { query: 'Paracetamol' },
  })
  assert.equal(afterRemoval[0].medicines[0].image_available, false)

  await handleLocalDemoRequest('/api/medicines/1/image', {
    method: 'PUT',
    role: 'owner',
    body: photo,
  })
  await handleLocalDemoRequest('/api/medicines/1', {
    method: 'PUT',
    role: 'owner',
    body: { public_listed: false },
  })
  await assert.rejects(
    handleLocalDemoRequest('/api/medicines/1/image', { role: null, responseType: 'blob' }),
    /not publicly listed/,
  )
})

test('reset removes locally stored product photos', async () => {
  window.indexedDB = createMemoryIndexedDB()
  await handleLocalDemoRequest('/api/medicines/1/image', {
    method: 'PUT',
    role: 'owner',
    body: new Blob(['synthetic product photo'], { type: 'image/png' }),
  })
  await handleLocalDemoRequest('/api/demo/reset', { method: 'POST', body: {} })

  await assert.rejects(
    handleLocalDemoRequest('/api/medicines/1/image', { role: null, responseType: 'blob' }),
    /No mock product photo is saved/,
  )
})

test('reset clears persisted mock records', async () => {
  await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      privacy_notice_accepted: true,
      items: [{ medicine_id: 1, quantity: 1 }],
    },
  })
  await handleLocalDemoRequest('/api/demo/reset', { method: 'POST', body: {} })

  assert.deepEqual(await handleLocalDemoRequest('/api/orders', { role: 'owner' }), [])
})

test('requires reminder consent and persists local reminder status', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/customer/reminders', {
      method: 'POST',
      role: 'customer',
      body: { medicine_name: 'DEMO medicine' },
    }),
    /consent/,
  )

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'medication_reminders', granted: true },
  })
  const reminder = await handleLocalDemoRequest('/api/customer/reminders', {
    method: 'POST',
    role: 'customer',
    body: { medicine_name: 'DEMO medicine', reminder_time: '09:00' },
  })
  const updated = await handleLocalDemoRequest(`/api/customer/reminders/${reminder.id}/taken`, {
    method: 'POST',
    role: 'customer',
    body: { taken: true },
  })

  assert.equal(updated.taken, true)
  assert.equal(updated.mock_only, true)
})

test('requires synthetic care consent before saving a consultation preference', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/customer/consultations', {
      method: 'POST',
      role: 'customer',
      body: { mode: 'chat', reason: 'General question', preferred_time: '2026-12-10T10:00' },
    }),
    /Accept synthetic care-access consent/,
  )

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'care_access', granted: true, notice_version: 'demo-v1' },
  })
  const request = await handleLocalDemoRequest('/api/customer/consultations', {
    method: 'POST',
    role: 'customer',
    body: { mode: 'chat', reason: 'General question', preferred_time: '2026-12-10T10:00' },
  })

  assert.equal(request.status, 'awaiting_provider')
  assert.equal(request.mock_only, true)
  assert.equal((await handleLocalDemoRequest('/api/customer/consultations', {
    method: 'GET',
    role: 'customer',
  })).length, 1)
})

test('exposes interactive P1-P3 synthetic rule endpoints', async () => {
  const p1 = await handleLocalDemoRequest('/api/synthetic/p1/evaluate', {
    method: 'POST',
    role: 'customer',
    body: { rule: 'schedule', payload: { schedule: 'X' } },
  })
  const p2 = await handleLocalDemoRequest('/api/synthetic/p2/evaluate', {
    method: 'POST',
    role: 'customer',
    body: { rule: 'urgent_order', payload: { pharmacist_available: false } },
  })
  const p3 = await handleLocalDemoRequest('/api/synthetic/p3/evaluate', {
    method: 'POST',
    role: 'customer',
    body: { rule: 'abha_consent', payload: { purpose_consent: true, abha_sandbox: true } },
  })
  assert.equal(p1.outcome, 'BLOCK')
  assert.equal(p2.outcome, 'REQUIRE')
  assert.equal(p3.outcome, 'ALLOW')
  assert.equal(p1.mock_only, true)
})

test('captures provider workflows without accepting payment credentials', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/customer/provider-workflows', {
      method: 'POST',
      role: 'customer',
      body: {
        kind: 'lab_request',
        provider: 'DEMO ONLY · Sample Diagnostics Network',
        payload: { service: 'Sample wellness panel' },
      },
    }),
    /Accept lab_requests consent/,
  )
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'lab_requests', granted: true, notice_version: 'provider-mock-v1' },
  })
  await assert.rejects(
    handleLocalDemoRequest('/api/customer/provider-workflows', {
      method: 'POST',
      role: 'customer',
      body: { kind: 'payment_request', provider: 'DEMO ONLY · Razorpay Test Simulation', payload: { upi_pin: 'secret' } },
    }),
    /Payment credentials and secrets/,
  )

  const request = await handleLocalDemoRequest('/api/customer/provider-workflows', {
    method: 'POST',
    role: 'customer',
    body: {
      kind: 'lab_request',
      provider: 'DEMO ONLY · Sample Diagnostics Network',
      reference: 'DEMO-LAB-001',
      payload: { test: 'Synthetic lab request' },
    },
  })

  assert.equal(request.kind, 'lab_request')
  assert.equal(request.status, 'request_pending_mock')
  assert.equal(request.mock_only, true)
  const labRequests = await handleLocalDemoRequest('/api/customer/provider-workflows?kind=lab_request', {
    method: 'GET',
    role: 'customer',
  })
  assert.ok(labRequests.some((item) => item.id === request.id))

  const queue = await handleLocalDemoRequest('/api/store/provider-workflows', {
    method: 'GET',
    role: 'owner',
  })
  assert.ok(queue.some((item) => item.id === request.id))
  const advanced = await handleLocalDemoRequest(`/api/store/provider-workflows/${request.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'collection_scheduled_mock' },
  })
  assert.equal(advanced.status, 'collection_scheduled_mock')
  const audit = await handleLocalDemoRequest('/api/store/provider-workflow-audit', { role: 'owner' })
  assert.ok(audit.some((event) => event.workflow_id === request.id && event.status === 'collection_scheduled_mock'))
  await assert.rejects(
    handleLocalDemoRequest(`/api/store/provider-workflows/${request.id}`, {
      method: 'PATCH',
      role: 'owner',
      body: { status: 'report_ready_mock' },
    }),
    /exactly one valid step/,
  )
  await assert.rejects(
    handleLocalDemoRequest('/api/store/provider-workflows', { role: 'customer' }),
    /not implemented in the local mock demo/,
  )
})

test('simulates payment success, failure, and refund transitions without collecting money', async () => {
  const provider = 'DEMO ONLY · Razorpay Test Simulation'
  const success = await handleLocalDemoRequest('/api/store/provider-workflows', {
    method: 'POST',
    role: 'owner',
    body: {
      kind: 'payment_request',
      provider,
      reference: 'DEMO-PAYMENT-SUCCESS',
      payload: { amount_inr: 499, purpose: 'sample_order', test_mode: true, outcome: 'success' },
    },
  })
  assert.equal(success.status, 'checkout_created_mock')

  const paid = await handleLocalDemoRequest(`/api/store/provider-workflows/${success.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'payment_succeeded_mock' },
  })
  assert.equal(paid.status, 'payment_succeeded_mock')

  const refunded = await handleLocalDemoRequest(`/api/store/provider-workflows/${success.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'refund_issued_mock' },
  })
  assert.equal(refunded.status, 'refund_issued_mock')

  const failure = await handleLocalDemoRequest('/api/store/provider-workflows', {
    method: 'POST',
    role: 'owner',
    body: {
      kind: 'payment_request',
      provider,
      reference: 'DEMO-PAYMENT-FAILURE',
      payload: { amount_inr: 99, purpose: 'sample_order', test_mode: true, outcome: 'failure' },
    },
  })
  const failed = await handleLocalDemoRequest(`/api/store/provider-workflows/${failure.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'payment_failed_mock' },
  })
  assert.equal(failed.status, 'payment_failed_mock')
  await assert.rejects(
    handleLocalDemoRequest(`/api/store/provider-workflows/${failure.id}`, {
      method: 'PATCH',
      role: 'owner',
      body: { status: 'payment_succeeded_mock' },
    }),
    /exactly one valid step/,
  )
  await assert.rejects(
    handleLocalDemoRequest('/api/store/provider-workflows', {
      method: 'POST',
      role: 'owner',
      body: {
        kind: 'payment_request',
        provider,
        payload: { amount_inr: 99, purpose: 'sample_order', test_mode: true, outcome: 'success', customer_email: 'real@example.com' },
      },
    }),
    /only an amount, sample purpose, test flag, and mock outcome/,
  )
})

test('exposes seeded synthetic provider records to customer and store demo roles', async () => {
  const customerRecords = await handleLocalDemoRequest('/api/customer/provider-workflows', { role: 'customer' })
  const storeRecords = await handleLocalDemoRequest('/api/store/provider-workflows', { role: 'owner' })

  assert.deepEqual(
    [...new Set(customerRecords.map((record) => record.kind))].sort(),
    ['compliance', 'delivery_tracking', 'health_record', 'lab_request', 'payment_request', 'subscription', 'teleconsultation'],
  )
  assert.equal(storeRecords.length, customerRecords.length)
  assert.ok(customerRecords.every((record) => record.mock_only === true))
})

test('stores readiness lab marks locally for store owners only', async () => {
  const initial = await handleLocalDemoRequest('/api/store/readiness-lab', { role: 'owner' })
  assert.deepEqual(initial, { checks: {}, mock_only: true, offline_demo: true })

  await assert.rejects(
    handleLocalDemoRequest('/api/store/readiness-lab', { role: 'customer' }),
    /requires the mock store-owner role/,
  )

  const saved = await handleLocalDemoRequest('/api/store/readiness-lab', {
    method: 'PUT',
    role: 'owner',
    body: { check_id: 'payment_checkout', status: 'mock_complete' },
  })
  assert.equal(saved.checks.payment_checkout, 'mock_complete')
  assert.equal(saved.mock_only, true)

  const restored = await handleLocalDemoRequest('/api/store/readiness-lab', { role: 'owner' })
  assert.equal(restored.checks.payment_checkout, 'mock_complete')

  await assert.rejects(
    handleLocalDemoRequest('/api/store/readiness-lab', {
      method: 'PUT',
      role: 'owner',
      body: { check_id: 'payment_checkout', status: 'mock_complete', card_number: '4111111111111111' },
    }),
    /Only a readiness check ID and mock status may be saved/,
  )
  await assert.rejects(
    handleLocalDemoRequest('/api/store/readiness-lab', {
      method: 'PUT',
      role: 'owner',
      body: { check_id: 'unknown_check', status: 'mock_complete' },
    }),
    /supported local readiness check/,
  )

  const cleared = await handleLocalDemoRequest('/api/store/readiness-lab', {
    method: 'PUT',
    role: 'owner',
    body: { check_id: 'payment_checkout', status: 'not_tested' },
  })
  assert.equal(Object.hasOwn(cleared.checks, 'payment_checkout'), false)
})

test('allows bodyless local deletes but rejects unsupported mock routes', async () => {
  const response = await handleLocalDemoRequest('/api/customer/prescription-scans/DEMO-SCAN-1', {
    method: 'DELETE',
    role: 'customer',
  })

  assert.equal(response.deleted, true)
  await assert.rejects(
    handleLocalDemoRequest('/api/unsupported-demo-route', { role: 'customer' }),
    /not implemented in the local mock demo/,
  )
})

test('requires a valid mock bill before confirmation and returns the customer bill shape', async () => {
  const created = await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      privacy_notice_accepted: true,
      items: [{ medicine_id: 1, quantity: 2 }],
    },
  })
  const orderId = created.order_id
  await handleLocalDemoRequest(`/api/orders/${orderId}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'reviewing' },
  })

  await assert.rejects(
    handleLocalDemoRequest(`/api/orders/${orderId}`, {
      method: 'PATCH',
      role: 'owner',
      body: { status: 'confirmed' },
    }),
    /matching final bill lines/,
  )

  const updated = await handleLocalDemoRequest(`/api/orders/${orderId}`, {
    method: 'PATCH',
    role: 'owner',
    body: {
      status: 'confirmed',
      bill_lines: [{ name: 'DEMO ONLY - Paracetamol 500 mg', quantity: 2, unit_price: '3.25' }],
      delivery_fee: '10',
      tax_amount: '0',
      payment_details: 'Demo instruction only',
    },
  })

  assert.equal(updated.bill.total, '16.50')
  assert.equal(updated.bill.items[0].amount, '6.50')
  assert.match(updated.bill.payment_note, /Mock only/)
})

test('stores staff invitations and permission changes locally without sending email', async () => {
  const invitation = await handleLocalDemoRequest('/api/team/invitations', {
    method: 'POST',
    role: 'owner',
    body: { email: 'demo-staff@local.test', permissions: ['inventory'] },
  })

  assert.equal(invitation.mock_only, true)
  assert.equal(invitation.status, 'pending')
  assert.deepEqual(await handleLocalDemoRequest('/api/team/invitations', { role: 'owner' }), [invitation])

  const permissions = await handleLocalDemoRequest(`/api/team/invitations/${invitation.id}/permissions`, {
    method: 'PUT',
    role: 'owner',
    body: { permissions: ['inventory', 'sales'] },
  })
  assert.deepEqual(permissions.permissions, ['inventory', 'sales'])

  await handleLocalDemoRequest(`/api/team/invitations/${invitation.id}`, {
    method: 'DELETE',
    role: 'owner',
  })
  assert.deepEqual(await handleLocalDemoRequest('/api/team/invitations', { role: 'owner' }), [])
})

test('keeps clinic verification submissions and review audit local and explicitly mocked', async () => {
  const submitted = await handleLocalDemoRequest('/api/storefront/verification', {
    method: 'POST',
    role: 'owner',
    body: { legal_name: 'DEMO clinic', registration_number: 'DEMO-REG-1' },
  })
  const application = submitted.application
  assert.equal(application.is_mock, true)
  assert.equal(application.status, 'submitted')

  const review = await handleLocalDemoRequest(`/api/admin/clinic-verifications/${application.store_id}`, {
    method: 'PUT',
    role: 'platform_admin',
    body: { status: 'approved', review_note: 'Synthetic interface test only.' },
  })
  const audit = await handleLocalDemoRequest('/api/admin/clinic-verification-audit?limit=100', {
    role: 'platform_admin',
  })

  assert.equal(review.application.status, 'mock_approved')
  assert.equal(audit.items.length, 1)
  assert.equal(audit.items[0].action, 'mock_approved')
})
