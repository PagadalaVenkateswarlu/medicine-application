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

async function createConfirmedMockOrder(quantity = 1) {
  const created = await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      customer_name: 'DEMO Customer',
      customer_phone: '0000000000',
      delivery_address: 'Synthetic test address',
      privacy_notice_accepted: true,
      items: [{ medicine_id: 1, quantity }],
    },
  })
  const [requestedOrder] = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
  await handleLocalDemoRequest(`/api/orders/${created.order_id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'reviewing' },
  })
  const confirmedOrder = await handleLocalDemoRequest(`/api/orders/${created.order_id}`, {
    method: 'PATCH',
    role: 'owner',
    body: {
      status: 'confirmed',
      bill_lines: [{ name: requestedOrder.items[0].name, quantity: requestedOrder.items[0].quantity, unit_price: 125 }],
      delivery_fee: 25,
      tax_amount: 0,
      payment_details: 'DEMO ONLY · sample payment instructions',
    },
  })
  return confirmedOrder
}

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

test('reports mock order notification channels as simulated, not sent', async () => {
  const response = await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      customer_name: 'DEMO Customer',
      customer_phone: '0000000000',
      delivery_address: 'Synthetic test address',
      privacy_notice_accepted: true,
      items: [{ medicine_id: 1, quantity: 1 }],
    },
  })

  assert.match(response.notification_status, /no email, SMS, or push message was sent/)
  assert.match(response.whatsapp_notification_status, /no WhatsApp message was sent/)
})

test('stores counter pickup without a delivery address and prevents delivery fees', async () => {
  const created = await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      privacy_notice_accepted: true,
      fulfillment_preference: 'store_pickup',
      requested_fulfillment_window: '15-minute preparation requested',
      items: [{ medicine_id: 1, quantity: 1 }],
    },
  })
  const [requestedOrder] = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })

  assert.equal(requestedOrder.delivery_address, null)
  assert.equal(requestedOrder.fulfillment_preference, 'store_pickup')
  assert.equal(requestedOrder.requested_fulfillment_window, '15-minute preparation requested')

  await handleLocalDemoRequest(`/api/orders/${created.order_id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'reviewing' },
  })
  const bill = {
    status: 'confirmed',
    bill_lines: [{ name: requestedOrder.items[0].name, quantity: 1, unit_price: 125 }],
    tax_amount: 0,
    payment_details: 'DEMO ONLY · sample payment instructions',
  }
  await assert.rejects(
    handleLocalDemoRequest(`/api/orders/${created.order_id}`, {
      method: 'PATCH',
      role: 'owner',
      body: { ...bill, delivery_fee: 1 },
    }),
    /cannot include a delivery fee/,
  )

  const confirmed = await handleLocalDemoRequest(`/api/orders/${created.order_id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { ...bill, delivery_fee: 0 },
  })
  assert.equal(confirmed.bill.delivery_fee, '0.00')
})

test('rechecks live synthetic stock for completed orders without creating a new request', async () => {
  const confirmedOrder = await createConfirmedMockOrder()
  await handleLocalDemoRequest(`/api/orders/${confirmedOrder.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'completed' },
  })

  const result = await handleLocalDemoRequest(`/api/customer/orders/${confirmedOrder.id}/reorder-check`, {
    method: 'POST',
    role: 'customer',
    body: {},
  })
  const orders = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })

  assert.equal(result.mock_only, true)
  assert.equal(result.items[0].available, true)
  assert.equal(result.items[0].quantity, 1)
  assert.equal(orders.length, 1)
})

test('does not offer a reorder when current stock is below the previous quantity', async () => {
  const confirmedOrder = await createConfirmedMockOrder(5)
  await handleLocalDemoRequest(`/api/orders/${confirmedOrder.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'completed' },
  })
  await handleLocalDemoRequest('/api/medicines/1', {
    method: 'PUT',
    role: 'owner',
    body: { stock: 2 },
  })

  const result = await handleLocalDemoRequest(`/api/customer/orders/${confirmedOrder.id}/reorder-check`, {
    method: 'POST',
    role: 'customer',
    body: {},
  })

  assert.equal(result.items[0].available, false)
  assert.equal(result.items[0].reason, 'Current stock is below the previous quantity.')
})

test('lists and creates customer-scoped synthetic family profiles', async () => {
  const seeded = await handleLocalDemoRequest('/api/family-profiles', { role: 'customer' })
  assert.equal(seeded.length, 2)
  assert.ok(seeded.every((profile) => profile.mock_only === true))

  const created = await handleLocalDemoRequest('/api/family-profiles', {
    method: 'POST',
    role: 'customer',
    body: {
      name: 'DEMO ONLY - Test profile',
      relationship: 'child',
      allergies: ['Sample compound'],
    },
  })
  assert.equal(created.subject_uid, 'local-demo-customer')
  assert.deepEqual(created.allergies, ['Sample compound'])
  assert.equal(created.mock_only, true)
  assert.equal((await handleLocalDemoRequest('/api/family-profiles', { role: 'customer' })).length, 3)

  await assert.rejects(
    handleLocalDemoRequest('/api/family-profiles', { role: 'owner' }),
    /not implemented in the local mock demo/,
  )
  await assert.rejects(
    handleLocalDemoRequest('/api/family-profiles', {
      method: 'POST',
      role: 'customer',
      body: { name: 'Invalid', relationship: 'self', allergies: [], age_years: 9 },
    }),
    /accepts only a name, relationship, and allergy test terms/,
  )
})

test('blocks a mock order when its selected profile has a matching allergy term', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/public/orders', {
      method: 'POST',
      role: 'customer',
      body: {
        store_id: 'demo-pharmacy-1',
        customer_name: 'DEMO Customer',
        customer_phone: '0000000000',
        delivery_address: 'Synthetic test address',
        privacy_notice_accepted: true,
        family_profile_id: 2,
        items: [{ medicine_id: 1, quantity: 1 }],
      },
    }),
    /allergy term matches a listed item/,
  )
})

test('accepts a mock order for a profile without a matching allergy and rejects unknown profiles', async () => {
  const created = await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      customer_name: 'DEMO Customer',
      customer_phone: '0000000000',
      delivery_address: 'Synthetic test address',
      privacy_notice_accepted: true,
      family_profile_id: 1,
      items: [{ medicine_id: 1, quantity: 1 }],
    },
  })
  const [order] = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
  assert.equal(order.id, created.order_id)
  assert.equal(order.family_profile_id, 1)

  await assert.rejects(
    handleLocalDemoRequest('/api/public/orders', {
      method: 'POST',
      role: 'customer',
      body: {
        store_id: 'demo-pharmacy-1',
        customer_name: 'DEMO Customer',
        customer_phone: '0000000000',
        delivery_address: 'Synthetic test address',
        privacy_notice_accepted: true,
        family_profile_id: 9999,
        items: [{ medicine_id: 1, quantity: 1 }],
      },
    }),
    /selected synthetic family profile was not found/,
  )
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

test('returns exact product identity fields for local pharmacy price comparison', async () => {
  const catalog = await handleLocalDemoRequest('/api/public/catalog', {
    method: 'POST',
    body: { region: 'Hyderabad', query: 'Paracetamol 500 mg' },
  })

  const listings = catalog.flatMap((store) =>
    store.medicines.map((medicine) => ({ store, medicine }))
  )

  assert.equal(listings.length, 2)
  assert.ok(listings.every(({ medicine }) =>
    medicine.name === 'DEMO ONLY - Paracetamol 500 mg'
    && medicine.strength === '500 mg'
    && medicine.dosage_form === 'tablet'
    && medicine.route === 'oral'
  ))
  assert.deepEqual(listings.map(({ medicine }) => medicine.price).sort(), ['2.50', '3.10'])
})

test('local label lookup returns synthetic listing identity without invented label or price data', async () => {
  const result = await handleLocalDemoRequest('/api/catalog/generic-alternatives?q=DEMO%20ONLY')

  assert.match(result.source_medicine.name, /DEMO ONLY/)
  assert.equal(result.source_medicine.label_information, null)
  assert.deepEqual(result.alternatives, [])
  assert.deepEqual(result.jan_aushadhi, [])
  assert.equal(result.offline_demo, true)
  assert.match(result.message, /no pharmacist-reviewed label/)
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
  assert.equal(matches.length, 2)
  assert.deepEqual(matches.map(({ medicine }) => medicine.id).sort(), [1, 4])
  assert.ok(matches.every(({ medicine, store }) =>
    medicine.ai_assisted === true
    && store.region === 'Hyderabad'
  ))
  assert.deepEqual(matches.map(({ medicine }) => medicine.ai_match_rank).sort(), [1, 2])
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
  assert.match(response.notification_status, /no email, SMS, or push message was sent/)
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
      delivery_address: 'Synthetic test delivery address',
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

test('links a mock payment and refund to the confirmed customer order bill', async () => {
  const order = await createConfirmedMockOrder()
  const paymentPath = `/api/customer/orders/${order.id}/mock-payment`

  await assert.rejects(
    handleLocalDemoRequest(paymentPath, {
      method: 'POST',
      role: 'customer',
      body: { outcome: 'success' },
    }),
    /Accept payments consent/,
  )

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'payments', granted: true, notice_version: 'mock-order-payment-v1' },
  })
  await assert.rejects(
    handleLocalDemoRequest(paymentPath, {
      method: 'POST',
      role: 'customer',
      body: { outcome: 'success', amount_inr: 1 },
    }),
    /accepts only a simulated success or failure/,
  )
  await assert.rejects(
    handleLocalDemoRequest(paymentPath, {
      method: 'POST',
      role: 'owner',
      body: { outcome: 'success' },
    }),
    /Only the mock customer/,
  )

  const payment = await handleLocalDemoRequest(paymentPath, {
    method: 'POST',
    role: 'customer',
    body: { outcome: 'success' },
  })
  assert.equal(payment.status, 'checkout_created_mock')
  assert.equal(payment.payload.order_id, order.id)
  assert.equal(payment.payload.amount_inr, 150)
  assert.equal(payment.payload.test_mode, true)
  assert.equal(payment.mock_only, true)

  const [pendingOrder] = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
  assert.equal(pendingOrder.payment_status, 'PENDING_MOCK')
  const [storePayment] = (await handleLocalDemoRequest('/api/store/provider-workflows', { role: 'owner' }))
    .filter((workflow) => workflow.id === payment.id)
  assert.equal(storePayment.reference, `DEMO-ORDER-${order.id}`)

  await handleLocalDemoRequest(`/api/store/provider-workflows/${payment.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'payment_succeeded_mock' },
  })
  const [paidOrder] = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
  assert.equal(paidOrder.payment_status, 'PAID_MOCK')

  await handleLocalDemoRequest(`/api/store/provider-workflows/${payment.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'refund_issued_mock' },
  })
  const [refundedOrder] = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
  assert.equal(refundedOrder.payment_status, 'REFUNDED_MOCK')
  await assert.rejects(
    handleLocalDemoRequest(paymentPath, {
      method: 'POST',
      role: 'customer',
      body: { outcome: 'success' },
    }),
    /already has an active or completed payment workflow/,
  )
})

test('blocks mock payment until a confirmed bill exists and records failed attempts', async () => {
  const created = await handleLocalDemoRequest('/api/public/orders', {
    method: 'POST',
    role: 'customer',
    body: {
      store_id: 'demo-pharmacy-1',
      delivery_address: 'Synthetic test delivery address',
      privacy_notice_accepted: true,
      items: [{ medicine_id: 1, quantity: 1 }],
    },
  })
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'payments', granted: true, notice_version: 'mock-order-payment-v1' },
  })
  const paymentPath = `/api/customer/orders/${created.order_id}/mock-payment`
  await assert.rejects(
    handleLocalDemoRequest(paymentPath, {
      method: 'POST',
      role: 'customer',
      body: { outcome: 'failure' },
    }),
    /only after the pharmacy confirms/,
  )

  const order = await createConfirmedMockOrder()
  const payment = await handleLocalDemoRequest(`/api/customer/orders/${order.id}/mock-payment`, {
    method: 'POST',
    role: 'customer',
    body: { outcome: 'failure' },
  })
  await handleLocalDemoRequest(`/api/store/provider-workflows/${payment.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'payment_failed_mock' },
  })
  const customerOrders = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
  assert.equal(customerOrders.find((item) => item.id === order.id).payment_status, 'FAILED_MOCK')
  await assert.rejects(
    handleLocalDemoRequest(`/api/store/provider-workflows/${payment.id}`, {
      method: 'PATCH',
      role: 'owner',
      body: { status: 'payment_succeeded_mock' },
    }),
    /exactly one valid step/,
  )
})

test('links local mock delivery milestones to the confirmed order and customer timeline', async () => {
    const order = await createConfirmedMockOrder()
    const createDelivery = () => handleLocalDemoRequest('/api/store/provider-workflows', {
      method: 'POST',
      role: 'owner',
      body: {
        kind: 'delivery_tracking',
        provider: 'DEMO ONLY · Sample Courier Sandbox',
        reference: 'IGNORED-UNLINKED-REFERENCE',
        payload: { order_id: order.id, fulfillment: 'simulation_only' },
      },
    })

    const workflow = await createDelivery()
    assert.equal(workflow.reference, `DEMO-ORDER-${order.id}`)
    assert.equal(workflow.status, 'request_queued_mock')
    assert.deepEqual(workflow.payload, { order_id: order.id, fulfillment: 'simulation_only' })
    assert.equal((await createDelivery()).id, workflow.id)

    const stages = [
      'courier_assigned_mock',
      'picked_up_mock',
      'out_for_delivery_mock',
      'delivered_mock',
    ]
    for (const status of stages) {
      await handleLocalDemoRequest(`/api/store/provider-workflows/${workflow.id}`, {
        method: 'PATCH',
        role: 'owner',
        body: { status },
      })
    }

    const customerOrders = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
    const customerOrder = customerOrders.find((item) => item.id === order.id)
    assert.equal(customerOrder.mock_delivery.workflow_id, workflow.id)
    assert.equal(customerOrder.mock_delivery.status, 'delivered_mock')
    assert.equal(customerOrder.mock_delivery.mock_only, true)
    assert.equal(customerOrder.mock_delivery.events.length, 5)
    assert.match(customerOrder.mock_delivery.status_label, /completed/i)
    const customerDeliveries = await handleLocalDemoRequest('/api/customer/provider-workflows?kind=delivery_tracking', { role: 'customer' })
    assert.deepEqual(customerDeliveries.map((item) => item.id), [workflow.id])
    await assert.rejects(
      handleLocalDemoRequest(`/api/store/provider-workflows/${workflow.id}`, {
        method: 'PATCH',
        role: 'owner',
        body: { status: 'courier_assigned_mock' },
      }),
      /exactly one valid step/,
    )
  })

test('rejects unconfirmed, cross-store, customer-created, and unlinked mock delivery', async () => {
    const requested = await handleLocalDemoRequest('/api/public/orders', {
      method: 'POST',
      role: 'customer',
      body: {
        store_id: 'demo-pharmacy-1',
        customer_name: 'DEMO Customer',
        customer_phone: '0000000000',
        delivery_address: 'Synthetic test address',
        privacy_notice_accepted: true,
        items: [{ medicine_id: 1, quantity: 1 }],
      },
    })
    const createBody = (orderId) => ({
      kind: 'delivery_tracking',
      provider: 'DEMO ONLY · Sample Courier Sandbox',
      payload: { order_id: orderId, fulfillment: 'simulation_only' },
    })
    await assert.rejects(
      handleLocalDemoRequest('/api/store/provider-workflows', {
        method: 'POST',
        role: 'owner',
        body: createBody(requested.order_id),
      }),
      /only after this pharmacy confirms the order and issues a bill/,
    )

    const secondStore = await handleLocalDemoRequest('/api/public/orders', {
      method: 'POST',
      role: 'customer',
      body: {
        store_id: 'demo-pharmacy-2',
        customer_name: 'DEMO Customer',
        customer_phone: '0000000000',
        delivery_address: 'Synthetic test address',
        privacy_notice_accepted: true,
        items: [{ medicine_id: 3, quantity: 1 }],
      },
    })
    const [storeTwoOrder] = (await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' }))
      .filter((item) => item.id === secondStore.order_id)
    await handleLocalDemoRequest(`/api/orders/${storeTwoOrder.id}`, {
      method: 'PATCH',
      role: 'owner',
      body: { status: 'reviewing' },
    })
    await handleLocalDemoRequest(`/api/orders/${storeTwoOrder.id}`, {
      method: 'PATCH',
      role: 'owner',
      body: {
        status: 'confirmed',
        bill_lines: [{ name: storeTwoOrder.items[0].name, quantity: 1, unit_price: 10 }],
        delivery_fee: 0,
        tax_amount: 0,
        payment_details: 'DEMO ONLY · sample payment instructions',
      },
    })
    await assert.rejects(
      handleLocalDemoRequest('/api/store/provider-workflows', {
        method: 'POST',
        role: 'owner',
        body: createBody(storeTwoOrder.id),
      }),
      /belongs to a different mock pharmacy/,
    )
    await assert.rejects(
      handleLocalDemoRequest('/api/store/provider-workflows', {
        method: 'POST',
        role: 'customer',
        body: createBody(requested.order_id),
      }),
      /not implemented in the local mock demo/,
    )
    await assert.rejects(
      handleLocalDemoRequest('/api/customer/provider-workflows', {
        method: 'POST',
        role: 'customer',
        body: {
          kind: 'delivery_tracking',
          provider: 'DEMO ONLY · Sample Courier Sandbox',
          payload: { order_reference: 'DEMO-ORDER-1001', fulfillment: 'simulation_only' },
        },
      }),
      /only from a confirmed order in the pharmacy inbox/,
    )
  })

test('cancels a pending mock payment when the pharmacy closes the order', async () => {
  const order = await createConfirmedMockOrder()
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'payments', granted: true, notice_version: 'mock-order-payment-v1' },
  })
  const payment = await handleLocalDemoRequest(`/api/customer/orders/${order.id}/mock-payment`, {
    method: 'POST',
    role: 'customer',
    body: { outcome: 'success' },
  })

  await handleLocalDemoRequest(`/api/orders/${order.id}`, {
    method: 'PATCH',
    role: 'owner',
    body: { status: 'declined' },
  })
  const [closedOrder] = await handleLocalDemoRequest('/api/customer/orders', { role: 'customer' })
  assert.equal(closedOrder.payment_status, 'CANCELLED_MOCK')
  const workflows = await handleLocalDemoRequest('/api/store/provider-workflows', { role: 'owner' })
  assert.equal(workflows.find((workflow) => workflow.id === payment.id).status, 'payment_cancelled_mock')
  await assert.rejects(
    handleLocalDemoRequest(`/api/store/provider-workflows/${payment.id}`, {
      method: 'PATCH',
      role: 'owner',
      body: { status: 'payment_succeeded_mock' },
    }),
    /exactly one valid step/,
  )
})

test('exposes seeded synthetic provider records to customer and store demo roles', async () => {
  const customerRecords = await handleLocalDemoRequest('/api/customer/provider-workflows', { role: 'customer' })
  const storeRecords = await handleLocalDemoRequest('/api/store/provider-workflows', { role: 'owner' })

  assert.deepEqual(
    [...new Set(customerRecords.map((record) => record.kind))].sort(),
    ['compliance', 'health_record', 'lab_request', 'payment_request', 'subscription', 'teleconsultation'],
  )
  assert.equal(storeRecords.length, customerRecords.length)
  assert.ok(customerRecords.every((record) => record.mock_only === true))
})

test('stores readiness lab marks locally for store owners only', async () => {
  const initial = await handleLocalDemoRequest('/api/store/readiness-lab', { role: 'owner' })
  assert.deepEqual(initial, { checks: {}, mock_only: true, offline_demo: true })
})

test('runs the synthetic caregiver invitation, consent, alert, and revoke lifecycle', async () => {
  const invite = await handleLocalDemoRequest('/api/caregiver/invitations', {
    method: 'POST',
    role: 'customer',
    body: { caregiver_uid: 'DEMO-CAREGIVER-001' },
  })
  assert.equal(invite.status, 'invited')
  assert.equal(invite.mock_only, true)

  const pendingDashboard = await handleLocalDemoRequest('/api/caregiver/dashboard', { role: 'customer' })
  assert.deepEqual(pendingDashboard.items, [])
  assert.equal(pendingDashboard.weekly_digest, null)

  const accepted = await handleLocalDemoRequest('/api/caregiver/links', {
    method: 'POST',
    role: 'customer',
    body: { patient_uid: 'local-demo-customer', relationship_label: 'Family' },
  })
  assert.equal(accepted.consent_status, 'ACTIVE')

  let dashboard = await handleLocalDemoRequest('/api/caregiver/dashboard', { role: 'customer' })
  assert.equal(dashboard.items[0].adherencePct, null)
  assert.equal(dashboard.items[0].cabinetItemCount, null)
  assert.equal(dashboard.weekly_digest, null)

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'caregiver_alerts', granted: true, notice_version: 'caregiver-alerts-demo-v1' },
  })
  await assert.rejects(
    handleLocalDemoRequest(`/api/caregiver/links/${accepted.id}/alerts`, {
      method: 'POST',
      role: 'customer',
      body: { kind: 'check_in' },
    }),
    /activate the reminder summary share/,
  )

  await handleLocalDemoRequest(`/api/caregiver/links/${accepted.id}/consent`, {
    method: 'PUT',
    role: 'customer',
    body: { scopes: ['reminder_summary', 'cabinet_summary'] },
  })
  dashboard = await handleLocalDemoRequest('/api/caregiver/dashboard', { role: 'customer' })
  assert.equal(dashboard.items[0].adherencePct, 82)
  assert.equal(dashboard.items[0].cabinetItemCount, 1)
  assert.equal(dashboard.weekly_digest.link_id, accepted.id)

  const alert = await handleLocalDemoRequest(`/api/caregiver/links/${accepted.id}/alerts`, {
    method: 'POST',
    role: 'customer',
    body: { kind: 'check_in' },
  })
  assert.equal(alert.channel, 'in_app')
  assert.equal(alert.status, 'simulated_not_sent')
  assert.equal(alert.mock_only, true)

  await handleLocalDemoRequest(`/api/caregiver/invitations/${invite.id}/revoke`, {
    method: 'PATCH',
    role: 'customer',
    body: {},
  })
  dashboard = await handleLocalDemoRequest('/api/caregiver/dashboard', { role: 'customer' })
  assert.deepEqual(dashboard.items, [])
  assert.equal(dashboard.weekly_digest, null)
  assert.deepEqual(dashboard.alerts, [])
})

test('rejects non-synthetic caregiver identities and invalid sharing scopes', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/caregiver/invitations', {
      method: 'POST',
      role: 'customer',
      body: { caregiver_uid: 'some-real-account' },
    }),
    /synthetic caregiver account/,
  )
  const invite = await handleLocalDemoRequest('/api/caregiver/invitations', {
    method: 'POST',
    role: 'customer',
    body: { caregiver_uid: 'DEMO-CAREGIVER-001' },
  })
  const accepted = await handleLocalDemoRequest('/api/caregiver/links', {
    method: 'POST',
    role: 'customer',
    body: { patient_uid: 'local-demo-customer', relationship_label: 'Family' },
  })
  await assert.rejects(
    handleLocalDemoRequest(`/api/caregiver/links/${accepted.id}/consent`, {
      method: 'PUT',
      role: 'customer',
      body: { scopes: ['medical_record_export'] },
    }),
    /optional reminder summary or medicine cabinet summary/,
  )
  await assert.rejects(
    handleLocalDemoRequest('/api/caregiver/invitations', {
      method: 'POST',
      role: 'owner',
      body: { caregiver_uid: 'DEMO-CAREGIVER-001' },
    }),
    /not implemented in the local mock demo/,
  )
  assert.equal(invite.status, 'invited')
})

test('enforces mock readiness-lab ownership and field validation', async () => {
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

test('stores synthetic home readings only with consent and deletes them when consent is withdrawn', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/health/vitals-history', { role: 'customer' }),
    /Grant health_tracker consent/,
  )
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'health_tracker', granted: true, notice_version: 'health-tracker-demo-v1' },
  })

  const initial = await handleLocalDemoRequest('/api/health/vitals-history', { role: 'customer' })
  assert.equal(initial.mock_only, true)
  assert.equal(initial.items[0].source, 'synthetic_ocr')
  assert.equal(initial.items[0].mock_only, true)

  const saved = await handleLocalDemoRequest('/api/health/log-device-reading', {
    method: 'POST',
    role: 'customer',
    body: {
      device_type: 'bp_monitor',
      source: 'manual',
      systolic_mmhg: 125,
      diastolic_mmhg: 80,
      pulse_bpm: 70,
    },
  })
  assert.equal(saved.source, 'manual_mock')
  assert.equal(saved.readings.systolic_mmhg, 125)
  assert.equal(saved.mock_only, true)

  await assert.rejects(
    handleLocalDemoRequest('/api/health/log-device-reading', {
      method: 'POST',
      role: 'customer',
      body: {
        device_type: 'bp_monitor',
        source: 'manual',
        systolic_mmhg: 301,
        diastolic_mmhg: 80,
        pulse_bpm: 70,
      },
    }),
    /valid systolic mmhg/,
  )
  await assert.rejects(
    handleLocalDemoRequest('/api/health/log-device-reading', {
      method: 'POST',
      role: 'customer',
      body: {
        device_type: 'bp_monitor',
        source: 'manual',
        systolic_mmhg: 125,
        diastolic_mmhg: 80,
        pulse_bpm: 70,
        patient_name: 'not allowed',
      },
    }),
    /supported synthetic health reading fields/,
  )

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'health_tracker', granted: false, notice_version: 'health-tracker-demo-v1' },
  })
  await assert.rejects(
    handleLocalDemoRequest('/api/health/vitals-history', { role: 'customer' }),
    /Grant health_tracker consent/,
  )
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'health_tracker', granted: true, notice_version: 'health-tracker-demo-v1' },
  })
  const afterWithdrawal = await handleLocalDemoRequest('/api/health/vitals-history', { role: 'customer' })
  assert.deepEqual(afterWithdrawal.items, [])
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
      delivery_address: 'Synthetic test delivery address',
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

test('interaction workflow requires consent and accepts only synthetic item IDs', async () => {
  const path = '/api/interaction-check'
  await assert.rejects(
    handleLocalDemoRequest(path, {
      method: 'POST',
      role: 'customer',
      body: { item_ids: ['DEMO-ITEM-A', 'DEMO-ITEM-B'] },
    }),
    /Grant interaction_checker consent/,
  )

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'interaction_checker', granted: true, notice_version: 'synthetic-interaction-workflow-v1' },
  })

  const result = await handleLocalDemoRequest(path, {
    method: 'POST',
    role: 'customer',
    body: { item_ids: ['DEMO-ITEM-A', 'DEMO-ITEM-B'] },
  })
  assert.equal(result.mock_only, true)
  assert.equal(result.outcome, 'synthetic_review_fixture')
  assert.equal(result.clinical_assessment, 'not_performed')
  assert.match(result.message, /not a real interaction result/)

  await assert.rejects(
    handleLocalDemoRequest(path, {
      method: 'POST',
      role: 'customer',
      body: { item_ids: ['paracetamol', 'DEMO-ITEM-B'] },
    }),
    /Only two distinct synthetic item IDs/,
  )
  await assert.rejects(
    handleLocalDemoRequest(path, {
      method: 'POST',
      role: 'customer',
      body: { item_ids: ['DEMO-ITEM-A', 'DEMO-ITEM-A'] },
    }),
    /Only two distinct synthetic item IDs/,
  )
  await assert.rejects(
    handleLocalDemoRequest(path, {
      method: 'POST',
      role: 'customer',
      body: { item_ids: ['DEMO-ITEM-A', 'DEMO-ITEM-B'], patient_name: 'not accepted' },
    }),
    /Only two distinct synthetic item IDs/,
  )
})

test('health-record mock sharing enforces consent, synthetic fixtures, handoff state, and deletion', async () => {
  const path = '/api/customer/health-record-share-previews'
  await assert.rejects(
    handleLocalDemoRequest(path, { method: 'POST', role: 'customer', body: { record_types: ['synthetic_vitals'] } }),
    /Grant health_records consent/,
  )

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'health_records', granted: true, notice_version: 'synthetic-health-record-share-v1' },
  })
  await assert.rejects(
    handleLocalDemoRequest(path, {
      method: 'POST',
      role: 'customer',
      body: { record_types: ['synthetic_vitals'], patient_name: 'not accepted' },
    }),
    /allowlisted synthetic record types only/,
  )

  const preview = await handleLocalDemoRequest(path, {
    method: 'POST',
    role: 'customer',
    body: { record_types: ['synthetic_vitals', 'synthetic_report'] },
  })
  assert.equal(preview.mock_only, true)
  assert.equal(preview.status, 'preview_created_mock')
  assert.equal(preview.package.records.length, 2)
  assert.equal(preview.package.records[0].clinical_interpretation, null)
  assert.equal(preview.package.records[1].fixture_id, 'DEMO-REPORT-SAMPLE-001')
  assert.equal('patient_name' in preview.package, false)

  const stored = await handleLocalDemoRequest(path, { role: 'customer' })
  assert.equal(stored.length, 1)
  const handoff = await handleLocalDemoRequest(`${path}/${encodeURIComponent(preview.id)}/handoff`, {
    method: 'POST',
    role: 'customer',
    body: {},
  })
  assert.equal(handoff.status, 'simulated_not_sent')
  await assert.rejects(
    handleLocalDemoRequest(`${path}/${encodeURIComponent(preview.id)}/handoff`, { method: 'POST', role: 'customer', body: {} }),
    /already been completed/,
  )

  const deleted = await handleLocalDemoRequest(`${path}/${encodeURIComponent(preview.id)}`, {
    method: 'DELETE',
    role: 'customer',
  })
  assert.equal(deleted.deleted, true)
  assert.deepEqual(await handleLocalDemoRequest(path, { role: 'customer' }), [])

  await handleLocalDemoRequest(path, {
    method: 'POST',
    role: 'customer',
    body: { record_types: ['synthetic_vitals'] },
  })
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'health_records', granted: false, notice_version: 'synthetic-health-record-share-v1' },
  })
  await assert.rejects(handleLocalDemoRequest(path, { role: 'customer' }), /Grant health_records consent/)
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'health_records', granted: true, notice_version: 'synthetic-health-record-share-v1' },
  })
  assert.deepEqual(await handleLocalDemoRequest(path, { role: 'customer' }), [])
})

test('medical report consent revocation deletes local mock reports and gates listing', async () => {
  await assert.rejects(
    handleLocalDemoRequest('/api/medical-reports', { role: 'customer' }),
    /Grant medical_reports consent/,
  )
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'medical_reports', granted: true, notice_version: 'demo-v1' },
  })
  const captured = await handleLocalDemoRequest('/api/medical-reports/capture', {
    method: 'POST',
    role: 'customer',
    body: { file_data: 'local synthetic fixture only' },
  })
  const reportBody = {
    patient_name: 'DEMO patient',
    report_date: captured.report_date,
    lab_name: 'DEMO laboratory',
    report_type: 'Synthetic sample',
    file_data: 'must not persist',
    consent_confirmed: true,
    tests: [{
      section_name: 'Synthetic panel',
      name: 'Sample field',
      value: 'Fixture only',
      unit: '',
      reference_range: 'Not a clinical range',
      confidence: 1,
    }],
  }
  await assert.rejects(
    handleLocalDemoRequest('/api/medical-reports/confirm', {
      method: 'POST',
      role: 'customer',
      body: { ...reportBody, patient_name: 'Actual person' },
    }),
    /fixed synthetic report fixture/,
  )
  const saved = await handleLocalDemoRequest('/api/medical-reports/confirm', {
    method: 'POST',
    role: 'customer',
    body: reportBody,
  })
  assert.equal(saved.mock_only, true)
  const savedReports = await handleLocalDemoRequest('/api/medical-reports', { role: 'customer' })
  assert.equal(savedReports.length, 2)
  assert.equal(savedReports[0].patient_name, 'DEMO patient')
  assert.equal('file_data' in savedReports[0], false)

  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'medical_reports', granted: false, notice_version: 'demo-v1' },
  })
  await assert.rejects(
    handleLocalDemoRequest('/api/medical-reports', { role: 'customer' }),
    /Grant medical_reports consent/,
  )
  await handleLocalDemoRequest('/api/customer/consents', {
    method: 'PUT',
    role: 'customer',
    body: { purpose: 'medical_reports', granted: true, notice_version: 'demo-v1' },
  })
  assert.deepEqual(await handleLocalDemoRequest('/api/medical-reports', { role: 'customer' }), [])
})
