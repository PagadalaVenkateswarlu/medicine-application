import {
  localDemoFeatures,
  localDemoFamilyProfiles,
  localDemoKnowledgeSources,
  localDemoMedicineCabinet,
  localDemoMedicalReports,
  localDemoPrivacy,
  localDemoPrescriptionScans,
  localDemoPublicCatalog,
  localDemoProviderWorkflows,
  localDemoProviderNames,
  localDemoReadinessChecks,
  localDemoDisposalPoints,
  localDemoShareRecipients,
  localDemoStorefrontSettings,
  localDemoWorkspace,
} from './localDemoData.js'
import {
  buildApprovedKnowledgeAnswer,
  buildBatchAlert,
  buildCabinetDigest,
  buildDisposalGuidance,
  classifyMedicineItem,
  detectMockAbuse,
  findCrisisSignal,
  parseBatchCsv,
  rankMockRecipients,
} from './medicineShareRules.js'

const storageKey = 'medicine-application-local-demo-v2'
const mockPatientUid = 'local-demo-customer'
const mockCaregiverUid = 'DEMO-CAREGIVER-001'
const photoDatabase = 'medicine-application-local-demo-photos'
const photoStore = 'photos'
const medicineImageStore = 'medicine-images'
const maximumPhotoBytes = 5 * 1024 * 1024
const mockDeliveryStages = [
  { status: 'request_queued_mock', label: 'Mock dispatch queued' },
  { status: 'courier_assigned_mock', label: 'Synthetic courier assigned' },
  { status: 'picked_up_mock', label: 'Mock pickup recorded' },
  { status: 'out_for_delivery_mock', label: 'Mock delivery in progress' },
  { status: 'delivered_mock', label: 'Mock delivery completed' },
]
const syntheticHealthRecordFixtures = {
  synthetic_vitals: {
    record_type: 'synthetic_vitals',
    fixture_id: 'DEMO-VITAL-SAMPLE-001',
    recorded_at: 'Synthetic example',
    readings: { systolic_mmhg: 118, diastolic_mmhg: 76, pulse_bpm: 72 },
    clinical_interpretation: null,
  },
  synthetic_report: {
    record_type: 'synthetic_report',
    fixture_id: 'DEMO-REPORT-SAMPLE-001',
    lab_name: 'DEMO laboratory',
    tests: [{ name: 'Sample field', value: 'Fixture only', unit: '' }],
    clinical_interpretation: null,
  },
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function createShareRecipients() {
  const verifiedAt = new Date()
  const reverifyDue = new Date(verifiedAt)
  reverifyDue.setUTCFullYear(reverifyDue.getUTCFullYear() + 1)
  return localDemoShareRecipients.map((recipient) => recipient.status === 'mock_verified'
    ? { ...clone(recipient), verified_at: verifiedAt.toISOString(), reverify_due_at: reverifyDue.toISOString() }
    : clone(recipient))
}

function createInitialState() {
  const state = {
    workspace: clone(localDemoWorkspace),
    privacy: clone(localDemoPrivacy),
    settings: clone(localDemoStorefrontSettings),
    features: clone(localDemoFeatures),
    familyProfiles: clone(localDemoFamilyProfiles),
    caregiverInvites: [],
    caregiverLinks: [],
    caregiverAlerts: [],
    vitals: [{
      id: 'DEMO-VITAL-SAMPLE-001',
      device_type: 'bp_monitor',
      source: 'synthetic_ocr',
      recorded_at: 'Synthetic example',
      readings: { systolic_mmhg: 118, diastolic_mmhg: 76, pulse_bpm: 72 },
      mock_only: true,
    }],
    cabinet: clone(localDemoMedicineCabinet),
    consents: [
      { purpose: 'medicine_cabinet', granted: true, notice_version: 'demo-v1' },
      { purpose: 'medicine_cabinet_photo', granted: false, notice_version: 'demo-v1' },
      { purpose: 'medication_reminders', granted: false, notice_version: 'demo-v1' },
      { purpose: 'ai_chat', granted: false, notice_version: 'demo-v1' },
      { purpose: 'prescription_scan', granted: false, notice_version: 'demo-v1' },
      { purpose: 'medical_reports', granted: false, notice_version: 'demo-v1' },
      { purpose: 'health_tracker', granted: false, notice_version: 'health-tracker-demo-v1' },
      { purpose: 'interaction_checker', granted: false, notice_version: 'demo-v1' },
      { purpose: 'teleconsultation', granted: false, notice_version: 'demo-v1' },
      { purpose: 'lab_requests', granted: false, notice_version: 'demo-v1' },
      { purpose: 'health_records', granted: false, notice_version: 'demo-v1' },
      { purpose: 'payments', granted: false, notice_version: 'demo-v1' },
      { purpose: 'subscriptions', granted: false, notice_version: 'demo-v1' },
      { purpose: 'delivery_tracking', granted: false, notice_version: 'demo-v1' },
      { purpose: 'compliance_workflows', granted: false, notice_version: 'demo-v1' },
      { purpose: 'medicine_share', granted: false, notice_version: 'medicine-share-demo-v1' },
      { purpose: 'medicine_share_photo', granted: false, notice_version: 'medicine-share-photo-demo-v1' },
      { purpose: 'caregiver_alerts', granted: false, notice_version: 'caregiver-alerts-demo-v1' },
      { purpose: 'medicine_share_assistant', granted: false, notice_version: 'medicine-share-assistant-demo-v1' },
    ],
    orders: [],
    reminders: [],
    refills: [],
    reports: clone(localDemoMedicalReports),
    healthRecordSharePreviews: [],
    consultations: [],
    providerWorkflows: clone(localDemoProviderWorkflows),
    providerWorkflowsSeeded: true,
    providerWorkflowAudit: [],
    readinessChecks: {},
    prescriptionScans: clone(localDemoPrescriptionScans),
    chats: [],
    verification: null,
    recalls: [
      {
        id: 'DEMO-RECALL-001',
        country_code: 'IN',
        medicine_name: 'DEMO ONLY - Sample recall item',
        batch_number: 'DEMO-BATCH-01',
        recall_reason: 'Synthetic record for interface testing only.',
        source_url: 'https://example.invalid/demo-source',
        is_active: true,
        created_at: '2026-12-07T10:00:00+05:30',
      },
    ],
    recallAudit: [],
    clinicApplications: [],
    clinicAudit: [],
    invitations: [],
    medicineShare: {
      policy: { minimum_shelf_life_months: null, otc_household_sharing_enabled: false },
      expiryAlertDays: [90, 30, 0],
      weeklyReviewAt: null,
      seasonalReviewAt: null,
      items: [],
      guidedRequests: [],
      appeals: [],
      householdMembers: [
        { id: 'DEMO-HOUSEHOLD-MEMBER-001', label: 'DEMO ONLY · Me', role: 'owner', mock_only: true },
        { id: 'DEMO-HOUSEHOLD-MEMBER-002', label: 'DEMO ONLY · Caregiver-managed member', role: 'caregiver', mock_only: true },
      ],
      recipients: createShareRecipients(),
      requests: [],
      handovers: [],
      disputes: [],
      batchImports: [],
      batchRecords: [],
      alerts: [],
      caregiverAlerts: [],
      audit: [],
      ledger: [],
      reviewFlags: [],
    },
    nextId: 100,
  }
  const sampleCabinetItem = state.cabinet[0]
  if (sampleCabinetItem) {
    const date = new Date()
    date.setDate(date.getDate() + 20)
    sampleCabinetItem.expiry_date = date.toISOString().slice(0, 10)
    sampleCabinetItem.expiry_month = `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`
    sampleCabinetItem.status = 'Expiring soon'
    sampleCabinetItem.expiry_reminder = { window_days: 30, days_remaining: 20 }
    sampleCabinetItem.photo_available = false
    sampleCabinetItem.mock_only = true
  }
  return state
}

function readState() {
  const raw = window.localStorage.getItem(storageKey)
  if (!raw) {
    const state = createInitialState()
    writeState(state)
    return state
  }
  let state
  try {
    state = JSON.parse(raw)
  } catch {
    throw new Error('Local demo data is invalid. Use Reset mock data to start a fresh test.')
  }
  if (!state || typeof state !== 'object' || !Array.isArray(state.orders) || !Array.isArray(state.cabinet)) {
    throw new Error('Local demo data has an unsupported format. Use Reset mock data to start a fresh test.')
  }
  state.features = { ...clone(localDemoFeatures), ...(state.features || {}) }
  if (!Array.isArray(state.familyProfiles)) state.familyProfiles = clone(localDemoFamilyProfiles)
  if (!Array.isArray(state.caregiverInvites)) state.caregiverInvites = []
  if (!Array.isArray(state.caregiverLinks)) state.caregiverLinks = []
  if (!Array.isArray(state.caregiverAlerts)) state.caregiverAlerts = []
  if (!Array.isArray(state.vitals)) state.vitals = []
  if (!Array.isArray(state.providerWorkflows)) {
    state.providerWorkflows = clone(localDemoProviderWorkflows)
    state.providerWorkflowsSeeded = true
  } else if (state.providerWorkflows.length === 0 && state.providerWorkflowsSeeded !== true) {
    state.providerWorkflows = clone(localDemoProviderWorkflows)
    state.providerWorkflowsSeeded = true
  }
  state.providerWorkflows = state.providerWorkflows.filter((workflow) =>
    workflow.kind !== 'delivery_tracking' || Number.isSafeInteger(workflow.payload?.order_id))
  if (!Array.isArray(state.providerWorkflowAudit)) state.providerWorkflowAudit = []
  if (!state.readinessChecks || typeof state.readinessChecks !== 'object' || Array.isArray(state.readinessChecks)) {
    state.readinessChecks = {}
  }
  if (!Array.isArray(state.consents)) state.consents = []
  if (!state.medicineShare || typeof state.medicineShare !== 'object') {
    state.medicineShare = {
      policy: { minimum_shelf_life_months: null, otc_household_sharing_enabled: false },
      expiryAlertDays: [90, 30, 0],
      weeklyReviewAt: null,
      seasonalReviewAt: null,
      items: [],
      guidedRequests: [],
      appeals: [],
      householdMembers: [
        { id: 'DEMO-HOUSEHOLD-MEMBER-001', label: 'DEMO ONLY · Me', role: 'owner', mock_only: true },
        { id: 'DEMO-HOUSEHOLD-MEMBER-002', label: 'DEMO ONLY · Caregiver-managed member', role: 'caregiver', mock_only: true },
      ],
      recipients: createShareRecipients(),
      requests: [],
      handovers: [],
      disputes: [],
      batchImports: [],
      batchRecords: [],
      alerts: [],
      caregiverAlerts: [],
      audit: [],
      ledger: [],
      reviewFlags: [],
    }
  }
  for (const [key, fallback] of Object.entries({
    expiryAlertDays: [90, 30, 0],
    items: [],
    guidedRequests: [],
    appeals: [],
    householdMembers: [
      { id: 'DEMO-HOUSEHOLD-MEMBER-001', label: 'DEMO ONLY · Me', role: 'owner', mock_only: true },
      { id: 'DEMO-HOUSEHOLD-MEMBER-002', label: 'DEMO ONLY · Caregiver-managed member', role: 'caregiver', mock_only: true },
    ],
    recipients: createShareRecipients(),
    requests: [],
    handovers: [],
    disputes: [],
    batchImports: [],
    batchRecords: [],
    alerts: [],
    caregiverAlerts: [],
    audit: [],
    ledger: [],
    reviewFlags: [],
  })) {
    if (!Array.isArray(state.medicineShare[key])) state.medicineShare[key] = fallback
  }
  if (state.medicineShare.expiryAlertDays.some((day) => ![0, 30, 90].includes(day))
    || new Set(state.medicineShare.expiryAlertDays).size !== state.medicineShare.expiryAlertDays.length) {
    state.medicineShare.expiryAlertDays = [90, 30, 0]
  }
  state.medicineShare.expiryAlertDays.sort((left, right) => right - left)
  for (const key of ['weeklyReviewAt', 'seasonalReviewAt']) {
    if (typeof state.medicineShare[key] !== 'string' || Number.isNaN(Date.parse(state.medicineShare[key]))) {
      state.medicineShare[key] = null
    }
  }
  if (!Object.hasOwn(state.medicineShare, 'weeklyReviewAt')) state.medicineShare.weeklyReviewAt = null
  if (!Object.hasOwn(state.medicineShare, 'seasonalReviewAt')) state.medicineShare.seasonalReviewAt = null
  if (!state.medicineShare.policy || typeof state.medicineShare.policy !== 'object') {
    state.medicineShare.policy = { minimum_shelf_life_months: null, otc_household_sharing_enabled: false }
  }
  for (const purpose of ['teleconsultation', 'lab_requests', 'health_records', 'health_tracker', 'payments', 'subscriptions', 'delivery_tracking', 'compliance_workflows']) {
    if (!state.consents.some((item) => item.purpose === purpose)) {
      state.consents.push({ purpose, granted: false, notice_version: 'provider-mock-v1' })
    }
  }
  for (const purpose of ['medicine_share', 'medicine_share_photo', 'caregiver_alerts', 'medicine_share_assistant']) {
    if (!state.consents.some((item) => item.purpose === purpose)) {
      state.consents.push({ purpose, granted: false, notice_version: 'medicine-share-demo-v1' })
    }
  }
  return state
}

function requireShareConsent(state, purpose = 'medicine_share') {
  requireDemoConsent(state, purpose)
}

function appendShareAudit(share, action, details = {}) {
  share.audit.unshift({
    id: `DEMO-SHARE-AUDIT-${Date.now()}-${share.audit.length + 1}`,
    action,
    details: clone(details),
    created_at: new Date().toISOString(),
    mock_only: true,
  })
}

function evaluateShareItem(share, item) {
  const result = classifyMedicineItem({
    ...item,
    product_name: item.product_name,
  }, {
    today: new Date().toISOString().slice(0, 10),
    minimumShelfLifeMonths: share.policy.minimum_shelf_life_months,
    otcSharingEnabled: share.policy.otc_household_sharing_enabled,
    batchRecords: share.batchRecords,
    coldChainPickupAvailable: share.recipients.some((recipient) =>
      recipient.status === 'mock_verified' && recipient.cold_chain_pickup === true
    ),
  })
  item.assessment = result
  item.status = result.status
  item.updated_at = new Date().toISOString()
  return result
}

function findShareItem(share, itemId) {
  const item = share.items.find((entry) => entry.id === itemId)
  if (!item) throw new Error('The local mock medicine-share item was not found.')
  return item
}

function applyShareDeadlines(state) {
  const now = Date.now()
  let changed = false
  for (const request of [...state.medicineShare.requests, ...state.medicineShare.guidedRequests]) {
    if (request.status !== 'owner_review_pending_mock' || Date.parse(request.deadline_at) > now) continue
    request.status = 'fallback_referral_mock'
    request.next_step = 'The 24-hour mock deadline passed; route to the synthetic partner referral and human support path.'
    request.timeline.unshift({ event: 'deadline_fallback_referral_mock', created_at: new Date().toISOString() })
    appendShareAudit(state.medicineShare, 'request_deadline_fallback_mock', { request_id: request.id })
    changed = true
  }
  if (changed) writeState(state)
}

function writeState(state) {
  window.localStorage.setItem(storageKey, JSON.stringify(state))
}

function nextId(state) {
  state.nextId += 1
  return state.nextId
}

function mockCaregiverDigest(links) {
  const link = links.find((item) => item.consent_scopes.includes('reminder_summary'))
  return link ? {
    link_id: link.id,
    priority: 'REVIEW',
    reason: 'THREE_CONSECUTIVE_EVENING_REMINDER_GAPS',
    consecutive_evening_gaps: 3,
    percentage_point_drop: null,
    disclaimer: 'Synthetic example only. No real caregiver link or adherence records were read.',
    mock_only: true,
  } : null
}

function listCatalog(state, query = '', category = '', region = '') {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const normalizedCategory = category.trim().toLocaleLowerCase()
  const normalizedRegions = region.split(',').map((part) => part.trim().toLocaleLowerCase()).filter(Boolean)
  const stores = clone(localDemoPublicCatalog).map((store) => ({
    ...store,
    medicines: store.medicines.map((medicine) => ({
      ...medicine,
      image_available: Boolean(medicine.image_available),
    })),
  }))
  const ownerStore = stores.find((store) => store.id === 'demo-pharmacy-1')
  if (ownerStore) {
    ownerStore.medicines = (state.workspace.data.medicines || [])
      .filter((medicine) => medicine.public_listed)
      .map((medicine) => ({
        id: medicine.id,
        name: medicine.name,
        generic: medicine.generic || '',
        brand: medicine.brand || '',
        strength: medicine.strength || '',
        dosage_form: medicine.dosage_form || '',
        route: medicine.route || '',
        storage_type: medicine.storage_type || null,
        company: medicine.company || '',
        category: medicine.category || 'Other',
        price: Number(medicine.price || 0).toFixed(2),
        available: Number(medicine.stock || 0) > 0,
        prescription_required: Boolean(medicine.prescription_required),
        ai_assisted: false,
        image_available: Boolean(medicine.image_available),
        image_url: null,
        label_information: medicine.label_information || null,
      }))
  }
  return stores.filter((store) =>
    !normalizedRegions.length || normalizedRegions.includes(store.region?.trim().toLocaleLowerCase())
  ).map((store) => ({
    ...store,
    medicines: store.medicines.filter((medicine) =>
      (!normalizedQuery || `${medicine.name} ${medicine.generic} ${medicine.brand}`.toLocaleLowerCase().includes(normalizedQuery))
      && (!normalizedCategory || medicine.category?.toLocaleLowerCase() === normalizedCategory)
    ),
  })).filter((store) => (!normalizedQuery && !normalizedCategory) || store.medicines.length > 0)
}

function catalogTokens(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token && !['demo', 'only', 'sample'].includes(token))
}

function transpositionDistance(left, right) {
  if (left === right) return 0
  const matrix = Array.from({ length: left.length + 1 }, () => [])
  for (let row = 0; row <= left.length; row += 1) matrix[row][0] = row
  for (let column = 0; column <= right.length; column += 1) matrix[0][column] = column
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + cost,
      )
      if (
        row > 1
        && column > 1
        && left[row - 1] === right[column - 2]
        && left[row - 2] === right[column - 1]
      ) {
        matrix[row][column] = Math.min(matrix[row][column], matrix[row - 2][column - 2] + cost)
      }
    }
  }
  return matrix[left.length][right.length]
}

function localDemoCatalogMatchScore(query, medicine) {
  const queryTokens = catalogTokens(query)
  const identityTokens = catalogTokens(`${medicine.name} ${medicine.generic} ${medicine.brand}`)
  const productTokens = queryTokens.filter((token) => !/^\d+(?:\.\d+)?$/.test(token) && !['mg', 'mcg', 'g', 'ml', 'iu'].includes(token))
  if (!productTokens.length || !identityTokens.length) return null

  let score = 0
  let matchedProductToken = false
  for (const token of queryTokens) {
    const isStrength = /^\d+(?:\.\d+)?$/.test(token) || ['mg', 'mcg', 'g', 'ml', 'iu'].includes(token)
    const exactMatch = identityTokens.includes(token)
    if (exactMatch) {
      score += 2
      if (!isStrength) matchedProductToken = true
      continue
    }
    if (isStrength || token.length < 5) return null
    const nearMatch = identityTokens.some((candidate) =>
      Math.abs(candidate.length - token.length) <= 1
      && transpositionDistance(token, candidate) <= 1
    )
    if (!nearMatch) return null
    score += 1
    matchedProductToken = true
  }
  if (!matchedProductToken) return null
  const normalizedQuery = queryTokens.join(' ')
  const normalizedIdentity = identityTokens.join(' ')
  if (normalizedIdentity.includes(normalizedQuery)) score += 4
  return score + (medicine.available ? 0.1 : 0)
}

function addLocalDemoCatalogMatches(state, query, category, region, exactStores) {
  const search = String(query || '').trim()
  if (
    !search
    || findCrisisSignal(search)
    || /\b(symptom\w*|diagnos\w*|treat\w*|dosage\w*|dose\w*|side effects?|pregnan\w*|interact\w*|safe to take|can i take|should i take|what should i|how much should|medical advice|overdose\w*|allergic reactions?|headache\w*|fever\w*|pain\w*|cough\w*|rash\w*|nausea\w*|vomit\w*|diarrh\w*|breath\w*|chest pain|bleed\w*|swelling|dizz\w*|blood pressure|blood sugar|pregnant|my child)\b/i.test(search)
  ) return exactStores

  const candidates = listCatalog(state, '', category, region)
    .flatMap((store) => store.medicines.map((medicine) => ({
      store,
      medicine,
      score: localDemoCatalogMatchScore(search, medicine),
    })))
    .filter((candidate) => candidate.score !== null)
    .sort((left, right) =>
      right.score - left.score
      || left.medicine.name.localeCompare(right.medicine.name)
      || left.store.name.localeCompare(right.store.name)
    )
    .slice(0, 3)

  const stores = new Map(exactStores.map((store) => [
    store.id,
    { ...store, medicines: store.medicines.map((medicine) => ({ ...medicine })) },
  ]))
  candidates.forEach(({ store, medicine }, index) => {
    const target = stores.get(store.id) || { ...store, medicines: [] }
    const existingIndex = target.medicines.findIndex((item) => item.id === medicine.id)
    const match = {
      ...(existingIndex >= 0 ? target.medicines[existingIndex] : medicine),
      ai_assisted: true,
      ai_match_rank: index + 1,
      ai_match_reason: 'Product name and requested strength matched this public demo listing.',
    }
    if (existingIndex >= 0) target.medicines[existingIndex] = match
    else target.medicines.push(match)
    stores.set(store.id, target)
  })
  return [...stores.values()].filter((store) => store.medicines.length > 0)
}

function requireDemoConsent(state, purpose) {
  if (!state.consents.some((item) => item.purpose === purpose && item.granted)) {
    throw new Error(`Grant ${purpose} consent in the mock demo before continuing.`)
  }
}

function photoRequestDatabase() {
  if (!window.indexedDB) throw new Error('This browser does not support local mock photo storage.')
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(photoDatabase, 2)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(photoStore)) request.result.createObjectStore(photoStore)
      if (!request.result.objectStoreNames.contains(medicineImageStore)) {
        request.result.createObjectStore(medicineImageStore)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not open local mock photo storage.'))
  })
}

async function writePhoto(itemId, file) {
  if (!(file instanceof Blob) || file.size < 1 || file.size > maximumPhotoBytes) {
    throw new Error('Mock pack photos must be non-empty and no larger than 5 MB.')
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP mock pack photo.')
  }
  const database = await photoRequestDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(photoStore, 'readwrite')
    transaction.objectStore(photoStore).put(file, String(itemId))
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(new Error('Could not save this mock photo locally.'))
  })
  database.close()
}

async function readPhoto(itemId) {
  const database = await photoRequestDatabase()
  const result = await new Promise((resolve, reject) => {
    const request = database.transaction(photoStore, 'readonly').objectStore(photoStore).get(String(itemId))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not read this mock photo locally.'))
  })
  database.close()
  if (!(result instanceof Blob)) throw new Error('No mock photo is saved for this cabinet item.')
  return result
}

async function deletePhoto(itemId) {
  const database = await photoRequestDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(photoStore, 'readwrite')
    transaction.objectStore(photoStore).delete(String(itemId))
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(new Error('Could not delete this mock photo.'))
  })
  database.close()
}

async function clearPhotos() {
  if (!window.indexedDB) return
  const database = await photoRequestDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(photoStore, 'readwrite')
    transaction.objectStore(photoStore).clear()
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(new Error('Could not reset local mock photos.'))
  })
  database.close()
}

async function writeMedicineImage(medicineId, file) {
  if (!(file instanceof Blob) || file.size < 1 || file.size > maximumPhotoBytes) {
    throw new Error('Mock product photos must be non-empty and no larger than 5 MB.')
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP mock product photo.')
  }
  const database = await photoRequestDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(medicineImageStore, 'readwrite')
    transaction.objectStore(medicineImageStore).put(file, String(medicineId))
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(new Error('Could not save this mock product photo locally.'))
  })
  database.close()
}

async function readMedicineImage(medicineId) {
  const database = await photoRequestDatabase()
  const result = await new Promise((resolve, reject) => {
    const request = database.transaction(medicineImageStore, 'readonly')
      .objectStore(medicineImageStore)
      .get(String(medicineId))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not read this mock product photo locally.'))
  })
  database.close()
  if (!(result instanceof Blob)) throw new Error('No mock product photo is saved for this medicine.')
  return result
}

async function deleteMedicineImage(medicineId) {
  const database = await photoRequestDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(medicineImageStore, 'readwrite')
    transaction.objectStore(medicineImageStore).delete(String(medicineId))
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(new Error('Could not delete this mock product photo.'))
  })
  database.close()
}

async function clearMedicineImages() {
  if (!window.indexedDB) return
  const database = await photoRequestDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(medicineImageStore, 'readwrite')
    transaction.objectStore(medicineImageStore).clear()
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(new Error('Could not reset local mock product photos.'))
  })
  database.close()
}

function createOrder(state, body, kind = 'order') {
  if (!body || body.privacy_notice_accepted !== true) {
    throw new Error('Accept the synthetic demo privacy notice before submitting a request.')
  }
  const store = localDemoPublicCatalog.find((item) => item.id === body.store_id)
  if (!store) throw new Error('Choose a pharmacy from the local demo catalog.')
  const fulfillmentPreference = body.fulfillment_preference || 'home_delivery'
  if (!['home_delivery', 'store_pickup'].includes(fulfillmentPreference)) {
    throw new Error('Choose home delivery or counter pickup.')
  }
  if (fulfillmentPreference === 'home_delivery' && String(body.delivery_address || '').trim().length < 8) {
    throw new Error('A delivery address is required for home delivery.')
  }
  if (fulfillmentPreference === 'store_pickup' && body.delivery_address) {
    throw new Error('A delivery address is not needed for counter pickup.')
  }
  let familyProfile = null
  if (body.family_profile_id !== undefined && body.family_profile_id !== null) {
    familyProfile = state.familyProfiles.find((profile) =>
      profile.id === Number(body.family_profile_id)
      && profile.subject_uid === 'local-demo-customer'
      && profile.mock_only === true
    )
    if (!familyProfile) throw new Error('The selected synthetic family profile was not found.')
  }
  if (kind === 'order' && (!Array.isArray(body.items) || body.items.length === 0)) {
    throw new Error('Add at least one listed demo medicine before submitting a request.')
  }
  if (kind === 'sourcing' && !String(body.medicine_name || '').trim()) {
    throw new Error('Enter the synthetic medicine name for this sourcing request.')
  }
  const sourcingQuantity = kind === 'sourcing' ? Number(body.quantity) : null
  if (kind === 'sourcing' && (!Number.isInteger(sourcingQuantity) || sourcingQuantity < 1 || sourcingQuantity > 100)) {
    throw new Error('Enter a sourcing quantity from 1 to 100.')
  }
  const items = (body.items || []).map((item) => {
    const quantity = Number(item.quantity)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new Error('Enter a quantity from 1 to 100 for each demo medicine.')
    }
    const medicine = store.medicines.find((entry) => entry.id === Number(item.medicine_id))
    if (!medicine) throw new Error('The selected demo medicine is no longer listed.')
    if (familyProfile) {
      const allergyTerms = familyProfile.allergies
        .map((allergy) => String(allergy).trim().toLocaleLowerCase())
        .filter(Boolean)
      const searchable = `${medicine.name} ${medicine.generic || ''} ${medicine.brand || ''}`.toLocaleLowerCase()
      if (allergyTerms.some((term) => searchable.includes(term))) {
        throw new Error('This mock request was blocked because an allergy term matches a listed item. Confirm the exact product and allergy history with a licensed pharmacist. This is not a medical assessment.')
      }
    }
    if (item.requested_days_supply !== undefined && item.requested_days_supply !== 90) {
      throw new Error('Only a 90-day supply review request is supported.')
    }
    if (item.refill_reminder_days_before !== undefined && (item.refill_reminder_days_before !== 5 || item.requested_days_supply !== 90)) {
      throw new Error('A five-day reminder preference requires a 90-day supply review request.')
    }
    if (medicine.storage_type === 'COLD_CHAIN' && body.cold_chain_handling_acknowledged !== true) {
      throw new Error('Acknowledge the cold-chain handling requirement before submitting this mock request.')
    }
    return {
      medicine_id: medicine.id,
      name: medicine.name,
      quantity,
      unit_price: Number(medicine.price),
      storage_type: medicine.storage_type || null,
      requested_days_supply: item.requested_days_supply || null,
      refill_reminder_days_before: item.refill_reminder_days_before || null,
    }
  })
  const orderId = nextId(state)
  const createdAt = new Date().toISOString()
  const order = {
    id: orderId,
    customer_name: body.customer_name || 'DEMO Customer',
    customer_phone: body.customer_phone || '0000000000',
    delivery_address: fulfillmentPreference === 'store_pickup' ? null : body.delivery_address,
    fulfillment_preference: fulfillmentPreference,
    requested_fulfillment_window: body.requested_fulfillment_window || null,
    customer_uid: 'local-demo-customer',
    store_id: store.id,
    family_profile_id: familyProfile?.id ?? null,
    store_name: store.name,
    region: store.region,
    items,
    sourcing_medicine_name: kind === 'sourcing' ? body.medicine_name : null,
    sourcing_quantity: sourcingQuantity,
    status: 'requested',
    payment_status: 'UNPAID',
    created_at: createdAt,
    bill: null,
    mock_only: true,
    mock_delivery_events: [
      { channel: 'in_app', status: 'simulated', detail: 'Mock request recorded in this browser only.' },
      { channel: 'sms', status: 'simulated', detail: 'No SMS was sent.' },
      { channel: 'push', status: 'simulated', detail: 'No remote or device push was sent.' },
    ],
  }
  state.orders.unshift(order)
  state.workspace.data.online_orders = clone(state.orders)
  state.workspace.data.notifications.unshift({
    id: `DEMO-ORDER-${orderId}`,
    kind: 'order',
    title: `DEMO: New request #${orderId}`,
    detail: 'Synthetic order only. SMS and push delivery were simulated and not sent.',
    page: 'Online orders',
    time: 'DEMO · now',
    read: false,
    _demo_fixture: 'local',
  })
  return order
}

async function responseFor(method, url, body, state, role) {
  const path = url.pathname
  const query = url.searchParams
  if (path === '/api/demo/reset' && method === 'POST') return { reset: true }
  if (path === '/api/features' && method === 'GET') return { features: clone(state.features), synthetic_test_mode: true, offline_demo: true, mock_providers: true }
  if (path === '/api/family-profiles' && role === 'customer') {
    if (method === 'GET') {
      return clone(state.familyProfiles.filter((profile) => profile.subject_uid === 'local-demo-customer'))
    }
    if (method === 'POST') {
      const allowedKeys = new Set(['name', 'relationship', 'allergies'])
      if (!body || Object.keys(body).some((key) => !allowedKeys.has(key))) {
        throw new Error('A synthetic profile accepts only a name, relationship, and allergy test terms.')
      }
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      const relationships = ['self', 'parent', 'spouse', 'child', 'other']
      if (!name || name.length > 100) throw new Error('Enter a synthetic profile name up to 100 characters.')
      if (!relationships.includes(body.relationship)) throw new Error('Choose a supported profile relationship.')
      if (!Array.isArray(body.allergies) || body.allergies.length > 50) {
        throw new Error('Enter up to 50 synthetic allergy test terms.')
      }
      const allergies = body.allergies.map((allergy) => {
        if (typeof allergy !== 'string' || !allergy.trim() || allergy.trim().length > 100) {
          throw new Error('Each synthetic allergy test term must be 1 to 100 characters.')
        }
        return allergy.trim()
      })
      const profile = {
        id: nextId(state),
        subject_uid: 'local-demo-customer',
        name,
        relationship: body.relationship,
        allergies,
        mock_only: true,
      }
      state.familyProfiles.push(profile)
      return clone(profile)
    }
  }
  if (path === '/api/catalog/generic-alternatives' && method === 'GET') {
    const medicineId = query.get('medicine_id')
    const search = query.get('q') || ''
    const source = listCatalog(state, search)
      .flatMap((store) => store.medicines)
      .find((medicine) => medicineId ? String(medicine.id) === medicineId : true)
    if (!source) throw new Error('No matching synthetic public listing was found.')
    return {
      source_medicine: {
        name: source.name,
        strength: source.strength || '',
        dosage_form: source.dosage_form || '',
        label_information: null,
      },
      alternatives: [],
      jan_aushadhi: [],
      source: 'Synthetic local demo listing',
      message: 'The local demo has no pharmacist-reviewed label or live price-parity data.',
      offline_demo: true,
    }
  }
  if (path === '/api/public/catalog' && method === 'POST') {
    const queryText = body?.query || ''
    const category = body?.category || ''
    const region = body?.region || ''
    const results = listCatalog(state, queryText, category, region)
    return body?.ai_assist === true
      ? addLocalDemoCatalogMatches(state, queryText, category, region, results)
      : results
  }
  if (path === '/api/public/catalog/nearby' && method === 'POST') {
    const queryText = body?.query || ''
    const category = body?.category || ''
    const results = listCatalog(state, queryText, category)
    return body?.ai_assist === true
      ? addLocalDemoCatalogMatches(state, queryText, category, '', results)
      : results
  }
  if (path === '/api/public/catalog/categories' && method === 'POST') {
    return [...new Set(listCatalog(state, '', '', body?.region || '').flatMap((store) =>
      store.medicines.map((medicine) => medicine.category).filter(Boolean)
    ))].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }))
  }
  if (path === '/api/public/catalog/suggestions' && method === 'POST') {
    const queryText = typeof body?.query === 'string' ? body.query.trim() : ''
    const suggestions = [...new Set(listCatalog(state, '', '', body?.region || '').flatMap((store) => store.medicines.map((item) => item.name)))]
      .filter((name) => !queryText || name.toLocaleLowerCase().includes(queryText.toLocaleLowerCase()))
      .slice(0, 8)
    return { suggestions, correction: null, offline_demo: true }
  }
  if (path === '/api/workspace' && method === 'GET' && ['owner', 'staff'].includes(role)) return clone(state.workspace)
  if (path === '/api/privacy' && method === 'GET' && role === 'owner') return clone(state.privacy)
  if (path === '/api/privacy' && method === 'PUT' && role === 'owner') {
    state.privacy.settings = { ...state.privacy.settings, ...clone(body) }
    return { saved: true, offline_demo: true }
  }
  if (path === '/api/privacy/export' && method === 'GET' && role === 'owner') return { ...clone(state.workspace), privacy: clone(state.privacy), exported_at: new Date().toISOString(), mock_only: true }
  if (path === '/api/privacy/customer-export' && method === 'POST' && role === 'owner') {
    const name = String(body.name || '').trim().toLocaleLowerCase()
    const phone = String(body.phone || '').trim()
    return clone(state.workspace.data.sales.filter((item) =>
      (!name || String(item.customer || '').toLocaleLowerCase().includes(name))
      && (!phone || String(item.phone || '').includes(phone))))
  }
  if (path === '/api/privacy/customer-erasure' && method === 'POST' && role === 'owner') {
    const name = String(body.name || '').trim().toLocaleLowerCase()
    const phone = String(body.phone || '').trim()
    let recordsAnonymized = 0
    state.workspace.data.sales = state.workspace.data.sales.map((item) => {
      const matches = (!name || String(item.customer || '').toLocaleLowerCase().includes(name))
        && (!phone || String(item.phone || '').includes(phone))
      if (!matches || (!item.customer && !item.phone)) return item
      recordsAnonymized += 1
      return { ...item, customer: null, phone: null }
    })
    return { records_anonymized: recordsAnonymized, mock_only: true }
  }
  const collectionMatch = path.match(/^\/api\/workspace\/([a-z_]+)$/)
  if (collectionMatch && method === 'PUT' && role === 'owner') {
    const collection = collectionMatch[1]
    if (!['medicines', 'sales', 'purchases', 'notes', 'notifications', 'online_orders'].includes(collection) || !Array.isArray(body?.payload)) {
      throw new Error('This workspace collection is not available in the local mock.')
    }
    state.workspace.data[collection] = clone(body.payload)
    if (collection === 'online_orders') state.orders = clone(body.payload)
    return { saved: true, offline_demo: true }
  }
  if (path === '/api/medicines' && method === 'POST' && role === 'owner') {
    if (body.storage_type != null && !['AMBIENT', 'COLD_CHAIN'].includes(body.storage_type)) {
      throw new Error('Choose a supported product storage requirement.')
    }
    const medicine = { ...clone(body), id: nextId(state), mock_only: true }
    state.workspace.data.medicines.unshift(medicine)
    return clone(medicine)
  }
  const medicineImageMatch = path.match(/^\/api\/medicines\/(\d+)\/image$/)
  if (medicineImageMatch) {
    const medicineId = Number(medicineImageMatch[1])
    const medicine = (state.workspace.data.medicines || []).find((item) => item.id === medicineId)
    if (!medicine) throw new Error('The mock inventory item was not found.')
    if (method === 'PUT') {
      if (role !== 'owner') throw new Error('Only the mock store owner can upload product photos.')
      if (!medicine.public_listed) throw new Error('List this medicine before adding its product photo.')
      await writeMedicineImage(medicineId, body)
      medicine.image_available = true
      return clone(medicine)
    }
    if (method === 'GET') {
      if (!medicine.public_listed) throw new Error('This mock product photo is not publicly listed.')
      return readMedicineImage(medicineId)
    }
    if (method === 'DELETE') {
      if (role !== 'owner') throw new Error('Only the mock store owner can remove product photos.')
      await deleteMedicineImage(medicineId)
      medicine.image_available = false
      return clone(medicine)
    }
  }
  const medicineMatch = path.match(/^\/api\/medicines\/(\d+)$/)
  if (medicineMatch && role === 'owner') {
    const medicineId = Number(medicineMatch[1])
    const index = state.workspace.data.medicines.findIndex((item) => item.id === medicineId)
    if (index < 0) throw new Error('The mock inventory item was not found.')
    if (method === 'PUT') {
      const current = state.workspace.data.medicines[index]
      if (body.storage_type != null && !['AMBIENT', 'COLD_CHAIN'].includes(body.storage_type)) {
        throw new Error('Choose a supported product storage requirement.')
      }
      if (role !== 'owner' && (
        Boolean(body.public_listed) !== Boolean(current.public_listed)
        || Boolean(body.prescription_required) !== Boolean(current.prescription_required)
      )) {
        throw new Error('Only the mock store owner can change public listings or prescription requirements.')
      }
      state.workspace.data.medicines[index] = { ...current, ...clone(body) }
      if (!state.workspace.data.medicines[index].public_listed && current.image_available) {
        await deleteMedicineImage(medicineId)
        state.workspace.data.medicines[index].image_available = false
      }
      return clone(state.workspace.data.medicines[index])
    }
    if (method === 'DELETE') {
      if (role !== 'owner') throw new Error('Only the mock store owner can remove medicines.')
      if (state.workspace.data.medicines[index].image_available) await deleteMedicineImage(medicineId)
      state.workspace.data.medicines.splice(index, 1)
      return { deleted: true, offline_demo: true }
    }
  }
  if (path === '/api/transactions' && method === 'POST' && ['owner', 'staff'].includes(role)) {
    const medicine = state.workspace.data.medicines.find((item) => item.id === Number(body.medicineId))
    if (!medicine) throw new Error('The mock inventory item was not found.')
    const quantity = Number(body.quantity)
    const unitPrice = Number(body.unitPrice)
    const transaction = {
      id: nextId(state),
      reference: `DEMO-${String(body.type).toUpperCase()}-${nextId(state)}`,
      medicineId: medicine.id,
      medicine: medicine.name,
      company: medicine.company || 'DEMO Supplier',
      quantity,
      unitPrice,
      amount: quantity * unitPrice,
      gst_slab: body.type === 'sale' ? Number(body.gst_slab) || null : null,
      date: new Date().toLocaleString('en-IN'),
      createdAt: new Date().toISOString(),
      payment: 'Mock transaction · no payment collected',
      status: 'Completed',
      mock_only: true,
    }
    const collection = body.type === 'purchase' ? 'purchases' : 'sales'
    state.workspace.data[collection].unshift(transaction)
    medicine.stock = Math.max(0, Number(medicine.stock) + (body.type === 'purchase' ? quantity : -quantity))
    if (body.type === 'sale') medicine.sales = Number(medicine.sales || 0) + quantity
    return { transaction: clone(transaction), medicine: clone(medicine) }
  }
  if (path === '/api/storefront/settings' && method === 'GET' && role === 'owner') return clone(state.settings)
  if (path === '/api/storefront/settings' && method === 'PUT' && role === 'owner') {
    state.settings = { ...state.settings, ...clone(body) }
    return clone(state.settings)
  }
  if (path === '/api/customer/consultations' && method === 'GET' && role === 'customer') {
    return clone(state.consultations)
  }
  if (path === '/api/customer/consultations' && method === 'POST' && role === 'customer') {
    if (!String(body?.mode || '').trim()) throw new Error('Choose a consultation mode.')
    if (!String(body?.reason || '').trim()) throw new Error('Add a short reason for the request.')
    if (!String(body?.preferred_time || '').trim()) throw new Error('Choose a preferred consultation time.')
    const consent = state.consents.find((item) => item.purpose === 'care_access')
    if (!consent?.granted) throw new Error('Accept synthetic care-access consent before creating a mock request.')
    const request = {
      id: `DEMO-CONSULT-${nextId(state)}`,
      mode: body.mode,
      reason: body.reason.trim().slice(0, 300),
      preferred_time: body.preferred_time,
      status: 'awaiting_provider',
      mock_only: true,
      created_at: new Date().toISOString(),
    }
    state.consultations.unshift(request)
    return clone(request)
  }
  if (path === '/api/store/readiness-lab' && method === 'GET') {
    if (role !== 'owner') throw new Error('The local readiness lab requires the mock store-owner role.')
    return { checks: clone(state.readinessChecks), mock_only: true, offline_demo: true }
  }
  if (path === '/api/store/readiness-lab' && method === 'PUT') {
    if (role !== 'owner') throw new Error('The local readiness lab requires the mock store-owner role.')
    if (Object.keys(body).some((key) => !['check_id', 'status'].includes(key))) {
      throw new Error('Only a readiness check ID and mock status may be saved.')
    }
    const checkIds = new Set(localDemoReadinessChecks.map((item) => item.id))
    if (!checkIds.has(body.check_id)) throw new Error('Choose a supported local readiness check.')
    if (!['mock_complete', 'follow_up_needed', 'not_tested'].includes(body.status)) {
      throw new Error('Choose a supported mock readiness status.')
    }
    if (body.status === 'not_tested') delete state.readinessChecks[body.check_id]
    else state.readinessChecks[body.check_id] = body.status
    return { checks: clone(state.readinessChecks), mock_only: true, offline_demo: true }
  }
  const workflowKinds = new Set(['teleconsultation', 'lab_request', 'health_record', 'payment_request', 'subscription', 'delivery_tracking', 'compliance'])
  const workflowConsents = {
    teleconsultation: 'teleconsultation',
    lab_request: 'lab_requests',
    health_record: 'health_records',
    payment_request: 'payments',
    delivery_tracking: 'delivery_tracking',
  }
  const providerNames = localDemoProviderNames
  const workflowSequences = {
    teleconsultation: ['request_pending_mock', 'time_confirmed_mock', 'session_complete_mock'],
    lab_request: ['request_pending_mock', 'collection_scheduled_mock', 'sample_received_mock', 'report_ready_mock'],
    health_record: ['record_pending_mock', 'record_saved_mock'],
    payment_request: ['checkout_created_mock', 'payment_succeeded_mock', 'refund_issued_mock'],
    subscription: ['plan_selected_mock', 'trial_active_mock', 'subscription_cancelled_mock'],
    delivery_tracking: mockDeliveryStages.map((stage) => stage.status),
    compliance: ['checklist_open_mock', 'review_started_mock', 'follow_up_mock', 'checklist_complete_mock'],
  }
  const collectForbiddenKeys = (value) => {
    if (!value || typeof value !== 'object') return []
    return Object.entries(value).flatMap(([key, item]) => [
      ...(['upi_pin', 'otp', 'card_number', 'cvv', 'password', 'secret', 'client_secret', 'private_key'].includes(key.toLocaleLowerCase()) ? [key] : []),
      ...collectForbiddenKeys(item),
    ])
  }
  const validatePaymentPayload = (payload) => {
    const allowedKeys = new Set(['amount_inr', 'purpose', 'test_mode', 'outcome'])
    if (!payload || Object.keys(payload).some((key) => !allowedKeys.has(key))) {
      throw new Error('Payment simulations accept only an amount, sample purpose, test flag, and mock outcome.')
    }
    if (![99, 499, 999].includes(payload.amount_inr)
      || payload.purpose !== 'sample_order'
      || payload.test_mode !== true
      || !['success', 'failure'].includes(payload.outcome)) {
      throw new Error('Choose a supported synthetic payment scenario.')
    }
  }
  if (path === '/api/customer/provider-workflows' && method === 'GET' && role === 'customer') {
    const kind = url.searchParams.get('kind')
    if (kind && !workflowKinds.has(kind)) throw new Error('Unsupported provider workflow.')
    const customerWorkflows = state.providerWorkflows.filter((item) =>
      item.kind !== 'delivery_tracking'
      || state.orders.some((order) => order.id === item.payload?.order_id && order.customer_uid === 'local-demo-customer'))
    return clone(kind ? customerWorkflows.filter((item) => item.kind === kind) : customerWorkflows)
  }
  if (path === '/api/store/provider-workflows' && method === 'GET' && role === 'owner') {
    return clone(state.providerWorkflows)
  }
  if (path === '/api/store/provider-workflow-audit' && method === 'GET' && role === 'owner') {
    return clone(state.providerWorkflowAudit || [])
  }
  if (path === '/api/customer/provider-workflows' && method === 'POST' && role === 'customer') {
    if (!workflowKinds.has(body?.kind) || ['subscription', 'compliance'].includes(body.kind)) {
      throw new Error('Choose a supported customer workflow.')
    }
    if (body.kind === 'delivery_tracking') {
      throw new Error('Create mock delivery only from a confirmed order in the pharmacy inbox.')
    }
    if (collectForbiddenKeys(body?.payload).length) {
      throw new Error('Payment credentials and secrets must not be submitted to this demo.')
    }
    if (body.kind === 'payment_request') validatePaymentPayload(body.payload)
    const consentPurpose = workflowConsents[body.kind]
    if (consentPurpose && !state.consents.some((item) => item.purpose === consentPurpose && item.granted === true)) {
      throw new Error(`Accept ${consentPurpose} consent before creating this mock request.`)
    }
    if (body.provider !== providerNames[body.kind]) throw new Error('Choose the configured synthetic provider for this workflow.')
    const request = {
      id: `DEMO-WORKFLOW-${nextId(state)}`,
      kind: body.kind,
      provider: providerNames[body.kind],
      reference: String(body.reference || '').trim().slice(0, 128),
      status: workflowSequences[body.kind][0],
      payload: clone(body.payload || {}),
      mock_only: true,
      created_at: new Date().toISOString(),
    }
    state.providerWorkflows.unshift(request)
    state.providerWorkflowAudit ||= []
    state.providerWorkflowAudit.unshift({
      id: `DEMO-AUDIT-${nextId(state)}`,
      workflow_id: request.id,
      kind: request.kind,
      action: 'mock_workflow_created',
      created_at: request.created_at,
    })
    return clone(request)
  }
  if (path === '/api/store/provider-workflows' && method === 'POST' && role === 'owner') {
    if (!['payment_request', 'subscription', 'compliance', 'delivery_tracking'].includes(body?.kind)) {
      throw new Error('Store owners can create only payment, subscription, compliance, or order-linked delivery mock workflows.')
    }
    if (collectForbiddenKeys(body?.payload).length) {
      throw new Error('Payment credentials and secrets must not be submitted to this demo.')
    }
    if (body.kind === 'payment_request') validatePaymentPayload(body.payload)
    if (body.provider !== providerNames[body.kind]) throw new Error('Choose the configured synthetic provider for this workflow.')
    let deliveryOrder = null
    if (body.kind === 'delivery_tracking') {
      const payload = body.payload
      if (!payload || Object.keys(payload).some((key) => !['order_id', 'fulfillment'].includes(key))
        || !Number.isSafeInteger(payload.order_id) || payload.fulfillment !== 'simulation_only') {
        throw new Error('Mock delivery requires only a confirmed local order ID and simulation flag.')
      }
      deliveryOrder = state.orders.find((item) => item.id === payload.order_id && item.mock_only === true)
      if (!deliveryOrder) throw new Error('The linked mock pharmacy order was not found.')
      if (deliveryOrder.store_id !== 'demo-pharmacy-1') {
        throw new Error('The linked order belongs to a different mock pharmacy.')
      }
      const existingDelivery = state.providerWorkflows.find((workflow) =>
        workflow.kind === 'delivery_tracking' && workflow.payload?.order_id === deliveryOrder.id)
      if (existingDelivery) return clone(existingDelivery)
      if (deliveryOrder.status !== 'confirmed' || !deliveryOrder.bill) {
        throw new Error('Mock delivery can start only after this pharmacy confirms the order and issues a bill.')
      }
    }
    const createdAt = new Date().toISOString()
    const request = {
      id: `DEMO-WORKFLOW-${nextId(state)}`,
      kind: body.kind,
      provider: providerNames[body.kind],
      reference: deliveryOrder ? `DEMO-ORDER-${deliveryOrder.id}` : String(body.reference || '').trim().slice(0, 128),
      status: workflowSequences[body.kind][0],
      payload: deliveryOrder
        ? { order_id: deliveryOrder.id, fulfillment: 'simulation_only' }
        : clone(body.payload || {}),
      mock_only: true,
      created_at: createdAt,
    }
    state.providerWorkflows.unshift(request)
    if (deliveryOrder) {
      const initialStage = mockDeliveryStages[0]
      deliveryOrder.mock_delivery = {
        workflow_id: request.id,
        status: initialStage.status,
        status_label: initialStage.label,
        provider: request.provider,
        mock_only: true,
        created_at: createdAt,
        updated_at: createdAt,
        events: [{ status: initialStage.status, label: initialStage.label, created_at: createdAt }],
      }
      state.workspace.data.online_orders = clone(state.orders)
    }
    state.providerWorkflowAudit ||= []
    state.providerWorkflowAudit.unshift({
      id: `DEMO-AUDIT-${nextId(state)}`,
      workflow_id: request.id,
      kind: request.kind,
      action: deliveryOrder ? 'mock_order_delivery_created' : 'mock_workflow_created',
      ...(deliveryOrder ? { order_id: deliveryOrder.id } : {}),
      created_at: createdAt,
    })
    return clone(request)
  }
  const workflowUpdateMatch = path.match(/^\/api\/store\/provider-workflows\/([^/]+)$/)
  if (workflowUpdateMatch && method === 'PATCH' && role === 'owner') {
    const workflow = state.providerWorkflows.find((item) => item.id === decodeURIComponent(workflowUpdateMatch[1]))
    if (!workflow) throw new Error('The mock provider workflow was not found.')
    const sequence = workflowSequences[workflow.kind] || []
    const currentIndex = sequence.indexOf(workflow.status)
    let expectedStatus = sequence[currentIndex + 1]
    if (workflow.kind === 'payment_request') {
      if (workflow.status === 'checkout_created_mock') {
        expectedStatus = workflow.payload?.outcome === 'failure' ? 'payment_failed_mock' : 'payment_succeeded_mock'
      } else if (['payment_failed_mock', 'payment_cancelled_mock'].includes(workflow.status)) {
        expectedStatus = undefined
      }
    }
    if (body?.status !== expectedStatus) {
      throw new Error('Mock workflow status must advance by exactly one valid step.')
    }
    const orderId = ['payment_request', 'delivery_tracking'].includes(workflow.kind)
      ? Number(workflow.payload?.order_id)
      : NaN
    const linkedOrder = Number.isSafeInteger(orderId)
      ? state.orders.find((item) => item.id === orderId && item.mock_only === true)
      : null
    if (Number.isSafeInteger(orderId) && !linkedOrder) {
      throw new Error('The linked mock pharmacy order was not found.')
    }
    if (workflow.kind === 'delivery_tracking' && linkedOrder) {
      if (linkedOrder.store_id !== 'demo-pharmacy-1') {
        throw new Error('The linked order belongs to a different mock pharmacy.')
      }
      if (linkedOrder.mock_delivery?.workflow_id !== workflow.id
        || linkedOrder.mock_delivery?.status !== workflow.status) {
        throw new Error('The linked mock delivery state is inconsistent with its order.')
      }
    }
    if (workflow.kind === 'payment_request' && linkedOrder) {
      const expectedAmount = Number(linkedOrder.bill?.total)
      if (!Number.isFinite(expectedAmount)
        || Math.round(expectedAmount * 100) !== Math.round(Number(workflow.payload.amount_inr) * 100)) {
        throw new Error('The linked mock payment does not match the confirmed bill.')
      }
      if (body.status === 'payment_succeeded_mock') {
        if (linkedOrder.status !== 'confirmed' || linkedOrder.payment_status !== 'PENDING_MOCK') {
          throw new Error('The confirmed mock order is no longer eligible for simulated payment.')
        }
        linkedOrder.payment_status = 'PAID_MOCK'
      } else if (body.status === 'payment_failed_mock') {
        if (linkedOrder.status !== 'confirmed' || linkedOrder.payment_status !== 'PENDING_MOCK') {
          throw new Error('The confirmed mock order is no longer eligible for a simulated payment result.')
        }
        linkedOrder.payment_status = 'FAILED_MOCK'
      } else if (body.status === 'refund_issued_mock') {
        if (linkedOrder.payment_status !== 'PAID_MOCK') {
          throw new Error('A mock refund can be recorded only after a mock payment succeeds.')
        }
        linkedOrder.payment_status = 'REFUNDED_MOCK'
      }
    }
    workflow.status = body.status
    workflow.updated_at = new Date().toISOString()
    if (workflow.kind === 'delivery_tracking' && linkedOrder) {
      const stage = mockDeliveryStages.find((item) => item.status === workflow.status)
      if (!stage) throw new Error('The requested mock delivery stage is unavailable.')
      linkedOrder.mock_delivery.status = stage.status
      linkedOrder.mock_delivery.status_label = stage.label
      linkedOrder.mock_delivery.updated_at = workflow.updated_at
      linkedOrder.mock_delivery.events.push({
        status: stage.status,
        label: stage.label,
        created_at: workflow.updated_at,
      })
      state.workspace.data.online_orders = clone(state.orders)
    }
    if (workflow.kind === 'payment_request' && linkedOrder) {
      state.workspace.data.online_orders = clone(state.orders)
    }
    state.providerWorkflowAudit ||= []
    state.providerWorkflowAudit.unshift({
      id: `DEMO-AUDIT-${nextId(state)}`,
      workflow_id: workflow.id,
      action: 'mock_status_advanced',
      status: workflow.status,
      ...(workflow.kind === 'delivery_tracking' ? { order_id: orderId } : {}),
      created_at: workflow.updated_at,
    })
    return clone(workflow)
  }
  if (path === '/api/customer/consents' && method === 'GET' && role === 'customer') return clone(state.consents)
  if (path === '/api/customer/consents' && method === 'PUT' && role === 'customer') {
    const existing = state.consents.find((item) => item.purpose === body?.purpose)
    if (existing) Object.assign(existing, clone(body))
    else state.consents.push(clone(body))
    if (body.purpose === 'medicine_cabinet' && body.granted === false) {
      state.cabinet = []
      state.consents = state.consents.map((item) => item.purpose === 'medicine_cabinet_photo' ? { ...item, granted: false } : item)
      await clearPhotos()
    }
    if (body.purpose === 'medicine_cabinet_photo' && body.granted === false) {
      state.cabinet = state.cabinet.map((item) => ({ ...item, photo_available: false }))
      await clearPhotos()
    }
    if (body.purpose === 'medicine_share_photo' && body.granted === false) {
      for (const item of state.medicineShare.items) {
        await deletePhoto(`share-${item.id}`)
        item.photo_available = false
        item.photo_confirmed = false
        evaluateShareItem(state.medicineShare, item)
      }
    }
    if (body.purpose === 'medicine_share' && body.granted === false) {
      for (const item of state.medicineShare.items) await deletePhoto(`share-${item.id}`)
      state.medicineShare = {
        policy: { minimum_shelf_life_months: null, otc_household_sharing_enabled: false },
        items: [],
        householdMembers: [
          { id: 'DEMO-HOUSEHOLD-MEMBER-001', label: 'DEMO ONLY · Me', role: 'owner', mock_only: true },
          { id: 'DEMO-HOUSEHOLD-MEMBER-002', label: 'DEMO ONLY · Caregiver-managed member', role: 'caregiver', mock_only: true },
        ],
        recipients: createShareRecipients(),
        requests: [],
        handovers: [],
        disputes: [],
        batchImports: [],
        batchRecords: [],
        alerts: [],
        caregiverAlerts: [],
        audit: [],
        ledger: [],
        reviewFlags: [],
      }
      state.consents = state.consents.map((item) =>
        ['medicine_share_photo', 'caregiver_alerts', 'medicine_share_assistant'].includes(item.purpose)
          ? { ...item, granted: false }
          : item
      )
    }
    if (body.purpose === 'health_tracker' && body.granted === false) state.vitals = []
    if (body.purpose === 'medical_reports' && body.granted === false) state.reports = []
    if (body.purpose === 'health_records' && body.granted === false) state.healthRecordSharePreviews = []
    return { purpose: body.purpose, granted: body.granted, offline_demo: true }
  }
  if (path === '/api/health/vitals-history' && method === 'GET' && role === 'customer') {
    requireDemoConsent(state, 'health_tracker')
    return { items: clone(state.vitals), mock_only: true }
  }
  if (path === '/api/health/log-device-reading' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'health_tracker')
    if (!body || Object.keys(body).some((key) => ![
      'device_type', 'source', 'blood_glucose_mg_dl', 'fasting_or_postprandial',
      'systolic_mmhg', 'diastolic_mmhg', 'pulse_bpm', 'spo2_pct',
    ].includes(key))) {
      throw new Error('Use only the supported synthetic health reading fields.')
    }
    const deviceTypes = ['glucometer', 'bp_monitor', 'pulse_oximeter']
    if (!deviceTypes.includes(body.device_type) || !['manual', 'synthetic_ocr'].includes(body.source)) {
      throw new Error('Choose a supported device type and local synthetic entry source.')
    }
    const fixtureByDevice = {
      glucometer: { blood_glucose_mg_dl: 96, fasting_or_postprandial: 'fasting' },
      bp_monitor: { systolic_mmhg: 118, diastolic_mmhg: 76, pulse_bpm: 72 },
      pulse_oximeter: { spo2_pct: 98 },
    }
    const fieldsByDevice = {
      glucometer: ['blood_glucose_mg_dl', 'fasting_or_postprandial'],
      bp_monitor: ['systolic_mmhg', 'diastolic_mmhg', 'pulse_bpm'],
      pulse_oximeter: ['spo2_pct'],
    }
    const allowedFields = new Set(['device_type', 'source', ...fieldsByDevice[body.device_type]])
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      throw new Error("Use only the selected device's supported reading fields.")
    }
    const readings = body.source === 'synthetic_ocr'
      ? fixtureByDevice[body.device_type]
      : Object.fromEntries(fieldsByDevice[body.device_type]
        .filter((field) => Object.hasOwn(body, field))
        .map((field) => [field, body[field]]))
    if (fieldsByDevice[body.device_type].some((field) => !Object.hasOwn(readings, field))) {
      throw new Error('Enter every required reading for the selected device.')
    }
    const ranges = {
      blood_glucose_mg_dl: [20, 1000],
      systolic_mmhg: [40, 300],
      diastolic_mmhg: [20, 200],
      pulse_bpm: [20, 250],
      spo2_pct: [0, 100],
    }
    for (const [field, value] of Object.entries(readings)) {
      if (field === 'fasting_or_postprandial') {
        if (!['fasting', 'postprandial'].includes(value)) throw new Error('Choose fasting or postprandial context.')
        continue
      }
      const [minimum, maximum] = ranges[field]
      if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
        throw new Error(`Enter a valid ${field.replaceAll('_', ' ')} value.`)
      }
    }
    const emergencyWarning = readings.systolic_mmhg >= 180
      || readings.diastolic_mmhg >= 120
      || readings.spo2_pct < 90
      || readings.blood_glucose_mg_dl < 55
    const record = {
      id: `DEMO-VITAL-${nextId(state)}`,
      device_type: body.device_type,
      source: body.source === 'synthetic_ocr' ? 'synthetic_ocr' : 'manual_mock',
      recorded_at: new Date().toISOString(),
      readings: clone(readings),
      emergency_warning: emergencyWarning,
      emergency_message: emergencyWarning
        ? 'Synthetic threshold example only. If a real reading concerns you, contact emergency services or a licensed clinician.'
        : null,
      disclaimer: body.source === 'synthetic_ocr'
        ? 'Synthetic device-screen fixture only. No image was read or stored.'
        : 'Mock-only manual entry stored in this browser; it is not medical advice.',
      mock_only: true,
    }
    state.vitals.unshift(record)
    return clone(record)
  }
  if (path === '/api/caregiver/invitations' && role === 'customer') {
    if (method === 'GET') return clone(state.caregiverInvites)
    if (method === 'POST') {
      if (Object.keys(body || {}).some((key) => key !== 'caregiver_uid')
        || body?.caregiver_uid !== mockCaregiverUid) {
        throw new Error('Choose the clearly labeled synthetic caregiver account DEMO-CAREGIVER-001.')
      }
      if (state.caregiverLinks.some((link) =>
        link.patient_uid === mockPatientUid
        && link.caregiver_uid === mockCaregiverUid
        && link.status !== 'revoked'
      )) {
        throw new Error('This synthetic caregiver is already linked or has a pending invitation.')
      }
      const invite = {
        id: `DEMO-INVITE-${nextId(state)}`,
        patient_uid: mockPatientUid,
        caregiver_uid: mockCaregiverUid,
        status: 'invited',
        created_at: new Date().toISOString(),
        mock_only: true,
      }
      state.caregiverInvites.unshift(invite)
      const link = {
        id: `DEMO-LINK-${nextId(state)}`,
        patient_uid: mockPatientUid,
        caregiver_uid: mockCaregiverUid,
        relationship_label: 'Family',
        status: 'pending_caregiver',
        consent_scopes: [],
        created_at: invite.created_at,
        mock_only: true,
      }
      state.caregiverLinks.unshift(link)
      return clone(invite)
    }
  }
  if (path === '/api/caregiver/links' && method === 'POST' && role === 'customer') {
    if (Object.keys(body || {}).some((key) => !['patient_uid', 'relationship_label'].includes(key))
      || body?.patient_uid !== mockPatientUid
      || typeof body?.relationship_label !== 'string'
      || !body.relationship_label.trim()
      || body.relationship_label.trim().length > 64) {
      throw new Error('Accept only the pending invitation for DEMO ONLY - local demo customer.')
    }
    const link = state.caregiverLinks.find((item) =>
      item.patient_uid === mockPatientUid
      && item.caregiver_uid === mockCaregiverUid
      && item.status === 'pending_caregiver'
    )
    const invite = state.caregiverInvites.find((item) =>
      item.patient_uid === mockPatientUid
      && item.caregiver_uid === mockCaregiverUid
      && item.status === 'invited'
    )
    if (!link || !invite) throw new Error('No active synthetic invitation is available to accept.')
    link.relationship_label = body.relationship_label.trim()
    link.status = 'active'
    link.accepted_at = new Date().toISOString()
    invite.status = 'accepted'
    invite.accepted_at = link.accepted_at
    return { id: link.id, consent_status: 'ACTIVE', relationship_label: link.relationship_label, mock_only: true }
  }
  const caregiverRevokeMatch = path.match(/^\/api\/caregiver\/invitations\/(DEMO-INVITE-\d+)\/revoke$/)
  if (caregiverRevokeMatch && method === 'PATCH' && role === 'customer') {
    const invite = state.caregiverInvites.find((item) => item.id === caregiverRevokeMatch[1])
    if (!invite || invite.patient_uid !== mockPatientUid) throw new Error('The synthetic invitation was not found.')
    invite.status = 'revoked'
    invite.revoked_at = new Date().toISOString()
    const link = state.caregiverLinks.find((item) => item.patient_uid === invite.patient_uid && item.caregiver_uid === invite.caregiver_uid)
    if (link) {
      link.status = 'revoked'
      link.consent_scopes = []
      link.revoked_at = invite.revoked_at
    }
    state.caregiverAlerts = state.caregiverAlerts.filter((alert) => alert.link_id !== link?.id)
    return { id: invite.id, status: invite.status, mock_only: true }
  }
  const caregiverLinkConsentMatch = path.match(/^\/api\/caregiver\/links\/(DEMO-LINK-\d+)\/consent$/)
  if (caregiverLinkConsentMatch && method === 'PUT' && role === 'customer') {
    const allowedScopes = new Set(['reminder_summary', 'cabinet_summary'])
    if (!Array.isArray(body?.scopes) || body.scopes.some((scope) => !allowedScopes.has(scope))
      || new Set(body.scopes).size !== body.scopes.length) {
      throw new Error('Choose only the optional reminder summary or medicine cabinet summary scopes.')
    }
    const link = state.caregiverLinks.find((item) =>
      item.id === caregiverLinkConsentMatch[1]
      && item.patient_uid === mockPatientUid
      && item.status === 'active'
    )
    if (!link) throw new Error('An active synthetic caregiver link is required to change sharing consent.')
    link.consent_scopes = [...body.scopes]
    link.consent_updated_at = new Date().toISOString()
    return { link_id: link.id, scopes: clone(link.consent_scopes), mock_only: true }
  }
  const caregiverAlertMatch = path.match(/^\/api\/caregiver\/links\/(DEMO-LINK-\d+)\/alerts$/)
  if (caregiverAlertMatch && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'caregiver_alerts')
    if (Object.keys(body || {}).some((key) => key !== 'kind')
      || !['reminder_summary', 'check_in'].includes(body?.kind)) {
      throw new Error('Choose a supported synthetic caregiver alert.')
    }
    const link = state.caregiverLinks.find((item) =>
      item.id === caregiverAlertMatch[1]
      && item.patient_uid === mockPatientUid
      && item.status === 'active'
      && item.consent_scopes.includes('reminder_summary')
    )
    if (!link) throw new Error('The patient must activate the reminder summary share before a caregiver alert can be simulated.')
    const alert = {
      id: `DEMO-CAREGIVER-ALERT-${nextId(state)}`,
      link_id: link.id,
      channel: 'in_app',
      kind: body.kind,
      status: 'simulated_not_sent',
      message: 'DEMO ONLY: a synthetic caregiver update was created in this browser; no message or notification was sent.',
      created_at: new Date().toISOString(),
      mock_only: true,
    }
    state.caregiverAlerts.unshift(alert)
    return clone(alert)
  }
  if (path === '/api/caregiver/dashboard' && method === 'GET' && role === 'customer') {
    const activeLinks = state.caregiverLinks.filter((link) =>
      link.caregiver_uid === mockCaregiverUid && link.status === 'active'
    )
    const items = activeLinks.map((link) => ({
      id: link.id,
      name: link.consent_scopes.length ? 'DEMO ONLY - Linked family member' : 'DEMO ONLY - Invitation accepted; no health summary shared',
      relationship: link.relationship_label,
      city: null,
      adherencePct: link.consent_scopes.includes('reminder_summary') ? 82 : null,
      daysOfStockLeft: null,
      nextRefillTotal: null,
      cabinetItemCount: link.consent_scopes.includes('cabinet_summary') ? 1 : null,
      remainingQuantity: null,
      consent_scopes: clone(link.consent_scopes),
      mock_only: true,
    }))
    const latestAlert = state.caregiverAlerts.find((alert) =>
      activeLinks.some((link) => link.id === alert.link_id)
    )
    return {
      items,
      weekly_digest: mockCaregiverDigest(activeLinks),
      invitations: clone(state.caregiverInvites),
      links: clone(state.caregiverLinks),
      alerts: clone(state.caregiverAlerts),
      last_alert: clone(latestAlert || null),
      mock_only: true,
    }
  }
  if (path === '/api/customer/medicine-share' && method === 'GET' && role === 'customer') {
    applyShareDeadlines(state)
    const share = state.medicineShare
    const consented = state.consents.some((item) => item.purpose === 'medicine_share' && item.granted === true)
    if (!consented) {
      return {
        consent_required: true,
        mock_only: true,
        notice: 'This local synthetic tracker is optional and stores its test records only in this browser.',
      }
    }
    const items = share.items.map((item) => {
      const assessment = evaluateShareItem(share, item)
      const clinicOnlyItemHasPassedOtherChecks = item.prescription_required === true
        && assessment.status === 'RX_RESTRICTED'
        && assessment.blockers.length === 1
        && assessment.blockers[0] === 'Prescription-only items cannot be listed person-to-person.'
      const recommendations = assessment.can_list || clinicOnlyItemHasPassedOtherChecks
        ? rankMockRecipients(item, share.recipients, {
          region: 'DEMO NORTH',
          urgency: 'standard',
        }).map(({ recipient, reasons }) => ({
          id: recipient.id,
          name: recipient.name,
          distance_km: recipient.distance_km,
          reasons,
        }))
        : []
      const alertDay = share.expiryAlertDays
        .filter((days) => assessment.days_to_expiry >= 0 && assessment.days_to_expiry <= days)
        .sort((left, right) => left - right)[0]
      return {
        ...clone(item),
        assessment: clone(assessment),
        recommended_recipients: recommendations,
        expiry_alert_day: alertDay ?? null,
        review_flags: clone(share.reviewFlags.filter((flag) => flag.item_id === item.id)),
        appeals: clone(share.appeals.filter((appeal) => appeal.item_id === item.id)),
      }
    })
    const digest = buildCabinetDigest(share.items, share.householdMembers, new Date().toISOString().slice(0, 10), 90)
    const alerts = share.alerts.filter((alert) => ['owner', 'owner_and_mock_recipient'].includes(alert.audience))
    return {
      consent_required: false,
      policy: clone(share.policy),
      items,
      expiry_alert_days: clone(share.expiryAlertDays),
      weekly_review_at: share.weeklyReviewAt,
      seasonal_review_at: share.seasonalReviewAt,
      household_members: clone(share.householdMembers),
      requests: clone(share.requests),
      guided_requests: clone(share.guidedRequests),
      handovers: clone(share.handovers),
      alerts: clone(alerts),
      recipients: clone(share.recipients),
      disposal_points: clone(localDemoDisposalPoints),
      digest,
      caregiver_alerts_enabled: state.consents.some((item) => item.purpose === 'caregiver_alerts' && item.granted === true),
      photo_consent_enabled: state.consents.some((item) => item.purpose === 'medicine_share_photo' && item.granted === true),
      assistant_consent_enabled: state.consents.some((item) => item.purpose === 'medicine_share_assistant' && item.granted === true),
      mock_only: true,
      offline_demo: true,
    }
  }
  if (path === '/api/customer/medicine-share/settings' && method === 'PUT' && role === 'customer') {
    requireShareConsent(state)
    if (Object.keys(body || {}).some((key) => key !== 'expiry_alert_days')
      || !Array.isArray(body?.expiry_alert_days)
      || body.expiry_alert_days.some((day) => ![0, 30, 90].includes(day))
      || new Set(body.expiry_alert_days).size !== body.expiry_alert_days.length) {
      throw new Error('Choose unique expiry alert days from the local demo options: 90, 30, and 0.')
    }
    state.medicineShare.expiryAlertDays = [...body.expiry_alert_days].sort((left, right) => right - left)
    appendShareAudit(state.medicineShare, 'expiry_alert_preferences_changed_mock', {
      days: state.medicineShare.expiryAlertDays,
    })
    return { expiry_alert_days: clone(state.medicineShare.expiryAlertDays), mock_only: true }
  }
  if (path === '/api/customer/medicine-share/review' && method === 'POST' && role === 'customer') {
    requireShareConsent(state)
    if (!['weekly', 'seasonal'].includes(body?.review_type)) {
      throw new Error('Choose a supported local review type.')
    }
    const completedAt = new Date().toISOString()
    const key = body.review_type === 'weekly' ? 'weeklyReviewAt' : 'seasonalReviewAt'
    state.medicineShare[key] = completedAt
    appendShareAudit(state.medicineShare, `${body.review_type}_cabinet_review_completed_mock`, {})
    return { review_type: body.review_type, completed_at: completedAt, mock_only: true }
  }
  if (path === '/api/customer/medicine-share/items' && method === 'POST' && role === 'customer') {
    requireShareConsent(state)
    const allowedKeys = new Set([
      'product_name', 'strength', 'form', 'pack_size', 'quantity', 'batch_number',
      'manufacturer', 'expiry_date', 'pack_condition', 'seal_intact',
      'prescription_required', 'storage_type', 'item_type', 'estimated_waste_value_inr', 'household_member_id',
    ])
    if (!body || Object.keys(body).some((key) => !allowedKeys.has(key))) {
      throw new Error('Only synthetic medicine label fields may be saved; do not enter names, contact details, addresses, diagnoses, or notes.')
    }
    for (const key of ['product_name', 'manufacturer', 'batch_number']) {
      if (!String(body[key] || '').toLocaleLowerCase().includes('demo')) {
        throw new Error(`Use DEMO ONLY synthetic text for ${key.replaceAll('_', ' ')}.`)
      }
    }
    const textFields = ['product_name', 'strength', 'form', 'pack_size', 'batch_number', 'manufacturer']
    if (textFields.some((key) => String(body[key] || '').length > 100
      || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(String(body[key] || ''))
      || /(?:\+?\d[\s().-]*){10,}/.test(String(body[key] || '')))) {
      throw new Error('Use short synthetic label text only; personal contact details are not accepted.')
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.expiry_date || ''))
      || Number.isNaN(new Date(`${body.expiry_date}T00:00:00Z`).getTime())
      || new Date(`${body.expiry_date}T00:00:00Z`).toISOString().slice(0, 10) !== body.expiry_date) {
      throw new Error('Enter a valid synthetic expiry date.')
    }
    if (!['sealed', 'opened', 'damaged'].includes(body.pack_condition)
      || !['ambient', 'cool', 'cold_chain'].includes(body.storage_type)
      || typeof body.seal_intact !== 'boolean'
      || typeof body.prescription_required !== 'boolean') {
      throw new Error('Choose a supported pack, storage, seal, and prescription test value.')
    }
    if (!state.medicineShare.householdMembers.some((member) => member.id === body.household_member_id)) {
      throw new Error('Choose one of the synthetic household members.')
    }
    const quantity = Number(body.quantity)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new Error('Enter a synthetic pack count from 1 to 100.')
    }
    const estimatedWasteValue = Number(body.estimated_waste_value_inr || 0)
    if (!Number.isFinite(estimatedWasteValue) || estimatedWasteValue < 0 || estimatedWasteValue > 100000) {
      throw new Error('Enter a non-negative synthetic value no greater than ₹100,000.')
    }
    const item = {
      ...clone(body),
      estimated_waste_value_inr: estimatedWasteValue,
      id: `DEMO-SHARE-${nextId(state)}`,
      owner_id: 'DEMO-CUSTOMER-001',
      household_member_id: body.household_member_id,
      source: 'manual_mock_entry',
      photo_confirmed: false,
      photo_available: false,
      listing_status: 'private',
      timeline: [{ event: 'item_logged_mock', created_at: new Date().toISOString() }],
      created_at: new Date().toISOString(),
      mock_only: true,
    }
    const assessment = evaluateShareItem(state.medicineShare, item)
    state.medicineShare.items.unshift(item)
    const flags = detectMockAbuse({ item, recentItems: state.medicineShare.items })
    for (const flag of flags) {
      state.medicineShare.reviewFlags.unshift({
        ...flag,
        id: `DEMO-REVIEW-${nextId(state)}`,
        item_id: item.id,
        status: 'needs_human_review',
        created_at: new Date().toISOString(),
        mock_only: true,
      })
    }
    appendShareAudit(state.medicineShare, 'item_logged_mock', { item_id: item.id, decision: assessment.status })
    return clone(item)
  }
  const shareItemMatch = path.match(/^\/api\/customer\/medicine-share\/items\/([^/]+)(?:\/(photo|list|disposal))?$/)
  if (shareItemMatch && role === 'customer') {
    requireShareConsent(state)
    const item = findShareItem(state.medicineShare, decodeURIComponent(shareItemMatch[1]))
    const action = shareItemMatch[2]
    if (action === 'photo' && method === 'PUT') {
      requireShareConsent(state, 'medicine_share_photo')
      await writePhoto(`share-${item.id}`, body)
      item.photo_confirmed = true
      item.photo_available = true
      item.timeline.unshift({ event: 'synthetic_pack_photo_added', created_at: new Date().toISOString() })
      evaluateShareItem(state.medicineShare, item)
      appendShareAudit(state.medicineShare, 'synthetic_pack_photo_added', { item_id: item.id })
      return { photo_available: true, assessment: clone(item.assessment), mock_only: true }
    }
    if (action === 'photo' && method === 'GET') {
      requireShareConsent(state, 'medicine_share_photo')
      return readPhoto(`share-${item.id}`)
    }
    if (action === 'photo' && method === 'DELETE') {
      await deletePhoto(`share-${item.id}`)
      item.photo_confirmed = false
      item.photo_available = false
      evaluateShareItem(state.medicineShare, item)
      return { deleted: true, mock_only: true }
    }
    if (action === 'list' && method === 'POST') {
      const assessment = evaluateShareItem(state.medicineShare, item)
      if (!assessment.can_list) {
        throw new Error(`This item cannot be listed in the mock workflow: ${assessment.blockers.join(' ')}`)
      }
      item.listing_status = 'listed_mock'
      item.timeline.unshift({ event: 'listed_mock', created_at: new Date().toISOString() })
      appendShareAudit(state.medicineShare, 'listing_created_mock', { item_id: item.id, status: assessment.status })
      return clone(item)
    }
    if (action === 'disposal' && method === 'GET') {
      return buildDisposalGuidance(item, localDemoDisposalPoints, 'DEMO NORTH')
    }
  }
  if (path === '/api/customer/medicine-share/requests' && method === 'POST' && role === 'customer') {
    requireShareConsent(state)
    const share = state.medicineShare
    const item = findShareItem(share, String(body?.item_id || ''))
    const recipient = share.recipients.find((entry) => entry.id === body?.recipient_id)
    if (!recipient) throw new Error('Choose a synthetic recipient fixture.')
    const assessment = evaluateShareItem(share, item)
    if (!item.prescription_required && (item.listing_status !== 'listed_mock' || !assessment.can_list)) {
      throw new Error('List an eligible synthetic OTC item before creating a request.')
    }
    if (item.prescription_required && item.listing_status === 'listed_mock') {
      throw new Error('Prescription-only items cannot be publicly listed.')
    }
    if (item.prescription_required) {
      const rxBlockers = assessment.blockers.filter((reason) =>
        !reason.startsWith('Prescription-only items cannot be listed person-to-person.')
        && !reason.startsWith('Household OTC sharing is disabled')
      )
      if (rxBlockers.length) {
        throw new Error(`This prescription-only request is blocked by quality checks: ${rxBlockers.join(' ')}`)
      }
    }
    const matches = rankMockRecipients(item, share.recipients, {
      region: recipient.region,
      radiusKm: 50,
    })
    if (!matches.some((match) => match.recipient.id === recipient.id)) {
      const flags = detectMockAbuse({ item, request: { recipient_id: recipient.id }, recipients: share.recipients })
      for (const flag of flags) {
        share.reviewFlags.unshift({
          ...flag,
          id: `DEMO-REVIEW-${nextId(state)}`,
          item_id: item.id,
          status: 'needs_human_review',
          created_at: new Date().toISOString(),
          mock_only: true,
        })
      }
      appendShareAudit(share, 'recipient_check_blocked', { item_id: item.id, recipient_id: recipient.id })
      writeState(state)
      throw new Error('Recipient checks did not pass. Prescription items require a verified licensed recipient and an exact matching synthetic prescription.')
    }
    const id = nextId(state)
    const request = {
      id: `DEMO-REQ-${id}`,
      anonymous_id: `ANON-${String(id).padStart(6, '0')}`,
      item_id: item.id,
      recipient_id: recipient.id,
      recipient_name: recipient.name,
      status: 'owner_review_pending_mock',
      assigned_owner: 'DEMO-OWNER-001',
      deadline_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      next_step: 'A mock store owner must review this request within 24 hours.',
      fallback: 'If no action is recorded by the deadline, route to a synthetic partner referral.',
      urgency: ['standard', 'urgent'].includes(body?.urgency) ? body.urgency : 'standard',
      patient_identity_exposed: false,
      timeline: [{ event: 'request_created_mock', created_at: new Date().toISOString() }],
      created_at: new Date().toISOString(),
      mock_only: true,
    }
    share.requests.unshift(request)
    item.timeline.unshift({ event: 'anonymous_request_created_mock', request_id: request.id, created_at: request.created_at })
    const flags = detectMockAbuse({
      item,
      request: { ...request, prescription_required: item.prescription_required },
      recipients: share.recipients,
      recentRequests: share.requests.slice(1),
    })
    for (const flag of flags) {
      share.reviewFlags.unshift({
        ...flag,
        id: `DEMO-REVIEW-${nextId(state)}`,
        request_id: request.id,
        status: 'needs_human_review',
        created_at: new Date().toISOString(),
        mock_only: true,
      })
    }
    appendShareAudit(share, 'request_created_mock', {
      request_id: request.id,
      anonymous_id: request.anonymous_id,
      item_id: item.id,
      recipient_id: recipient.id,
    })
    return clone(request)
  }
  if (path === '/api/customer/medicine-share' && method === 'POST' && role === 'customer') {
    if (body?.action === 'create_guided_request') {
      requireShareConsent(state)
      const requestText = String(body?.text || '').trim()
      if (findCrisisSignal(requestText)) {
        appendShareAudit(state.medicineShare, 'guided_request_crisis_routed_mock', { signal_detected: true })
        return {
          stopped: true,
          crisis: true,
          message: 'This request flow is paused. If there is immediate danger in India, call 112. For mental health support, call Tele-MANAS on 14416. Verify both numbers before launch.',
          emergency_number: '112',
          tele_manas_number: '14416',
          verify_numbers_before_launch: true,
          mock_only: true,
        }
      }
      if (!requestText.toLocaleLowerCase().includes('demo')
        || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(requestText)
        || /(?:\+?\d[\s().-]*){10,}/.test(requestText)) {
        throw new Error('Use synthetic DEMO ONLY request text; personal contact details are not accepted or stored.')
      }
      const fields = body?.fields
      if (!fields || !['patient', 'clinic'].includes(fields.requester_type)
        || typeof fields.prescription_required !== 'boolean'
        || typeof fields.prescription_attached !== 'boolean'
        || !['standard', 'urgent'].includes(fields.urgency)) {
        throw new Error('Choose the structured synthetic requester, prescription, and urgency fields.')
      }
      const quantity = Number(fields.quantity)
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new Error('Choose a synthetic requested quantity from 1 to 10.')
      }
      for (const key of ['product_name', 'strength']) {
        const value = String(fields[key] || '').trim()
        if ((key === 'product_name' && !value.toLocaleLowerCase().includes('demo'))
          || value.length > 100
          || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value)
          || /(?:\+?\d[\s().-]*){10,}/.test(value)) {
          throw new Error(`Use short DEMO ONLY text for the requested ${key.replaceAll('_', ' ')}.`)
        }
      }
      const id = nextId(state)
      const prescriptionReferral = fields.prescription_required
      const request = {
        id: `DEMO-GUIDED-REQ-${id}`,
        anonymous_id: `ANON-${String(id).padStart(6, '0')}`,
        product_name: String(fields.product_name).trim(),
        strength: String(fields.strength).trim(),
        quantity,
        urgency: fields.urgency,
        requester_type: fields.requester_type,
        prescription_required: fields.prescription_required,
        prescription_attached: fields.prescription_attached,
        status: prescriptionReferral ? 'clinic_referral_required_mock' : 'owner_review_pending_mock',
        assigned_owner: 'DEMO-OWNER-001',
        deadline_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        next_step: prescriptionReferral
          ? fields.prescription_attached
            ? 'The synthetic attachment marker is not a verified prescription. A licensed clinic must verify the prescription and recipient; use the referral path.'
            : 'A prescription-only request cannot proceed without a matching prescription; use the synthetic clinic-referral path.'
          : 'A mock human reviewer must check this structured request within 24 hours.',
        fallback: 'If no review is recorded by the deadline, use the synthetic partner referral and human-support path.',
        patient_identity_exposed: false,
        timeline: [{ event: 'guided_request_created_mock', created_at: new Date().toISOString() }],
        created_at: new Date().toISOString(),
        mock_only: true,
      }
      state.medicineShare.guidedRequests.unshift(request)
      appendShareAudit(state.medicineShare, 'guided_request_created_mock', {
        request_id: request.id,
        anonymous_id: request.anonymous_id,
        prescription_referral_required: prescriptionReferral,
      })
      return clone(request)
    }
    if (body?.action === 'human_escalation') {
      requireShareConsent(state)
      requireShareConsent(state, 'medicine_share_assistant')
      const requestRecord = body.request_id
        ? [...state.medicineShare.requests, ...state.medicineShare.guidedRequests].find((item) => item.id === body.request_id)
        : null
      if (body.request_id && !requestRecord) throw new Error('Choose a mock request from this household to attach a summary.')
      const summary = requestRecord
        ? `${requestRecord.anonymous_id}: ${requestRecord.status}. Next step: ${requestRecord.next_step}`
        : 'Workflow question escalated. The original question text was not retained.'
      const ticket = {
        id: `DEMO-SUPPORT-${nextId(state)}`,
        issue: 'DEMO ONLY · workflow question escalated to human review',
        request_id: requestRecord?.id || null,
        summary,
        status: 'human_follow_up_required',
        contact_path: 'Local demo human-review queue; no external message sent.',
        created_at: new Date().toISOString(),
        mock_only: true,
      }
      state.medicineShare.disputes.unshift(ticket)
      appendShareAudit(state.medicineShare, 'assistant_human_escalation_mock', { ticket_id: ticket.id })
      return clone(ticket)
    }
    if (body?.action === 'assistant') {
      requireShareConsent(state, 'medicine_share_assistant')
      const text = String(body?.text || '').trim()
      if (!text) throw new Error('Enter a synthetic test message.')
      if (findCrisisSignal(text)) {
        appendShareAudit(state.medicineShare, 'assistant_crisis_routed', { signal_detected: true })
        return {
          stopped: true,
          crisis: true,
          message: body.language === 'hi'
            ? 'यह अनुरोध रोक दिया गया है। भारत में तत्काल खतरे के लिए 112 पर कॉल करें। मानसिक स्वास्थ्य सहायता के लिए Tele-MANAS 14416 पर कॉल करें। लॉन्च से पहले दोनों नंबरों की पुष्टि करें।'
            : 'This request flow is paused. If there is immediate danger in India, call 112. For mental health support, call Tele-MANAS on 14416. Verify both numbers before launch.',
          emergency_number: '112',
          tele_manas_number: '14416',
          verify_numbers_before_launch: true,
          mock_only: true,
        }
      }
      const answer = buildApprovedKnowledgeAnswer(text, localDemoKnowledgeSources, body.language === 'hi' ? 'hi' : 'en')
      appendShareAudit(state.medicineShare, 'assistant_reply_mock', { referral_required: answer.referral_required })
      return { ...answer, human_help_available: true, mock_only: true }
    }
    if (body?.action === 'simulate_alert') {
      requireShareConsent(state, 'caregiver_alerts')
      if (!['sms', 'whatsapp', 'in_app'].includes(body.channel) || body.recipient_id !== 'DEMO-CAREGIVER-001') {
        throw new Error('Choose the opted-in synthetic caregiver and a supported simulation channel.')
      }
      const alert = {
        id: `DEMO-ALERT-${nextId(state)}`,
        recipient_id: 'DEMO-CAREGIVER-001',
        channel: body.channel,
        message: 'DEMO ONLY: Your household medicine tracker has an update. Reply STOP to opt out. No message was sent.',
        sent: false,
        simulated: true,
        created_at: new Date().toISOString(),
      }
      state.medicineShare.caregiverAlerts.unshift(alert)
      appendShareAudit(state.medicineShare, 'caregiver_alert_simulated', { channel: body.channel })
      return clone(alert)
    }
    throw new Error('Choose a supported local medicine-share action.')
  }
  if (path === '/api/store/medicine-share/operations' && method === 'GET' && role === 'owner') {
    applyShareDeadlines(state)
    const share = state.medicineShare
    const ledger = [...share.ledger].sort((left, right) =>
      left.expiry_date.localeCompare(right.expiry_date) || left.created_at.localeCompare(right.created_at)
    )
    return {
      policy: clone(share.policy),
      recipients: clone(share.recipients),
      requests: clone(share.requests),
      guided_requests: clone(share.guidedRequests),
      handovers: clone(share.handovers),
      disputes: clone(share.disputes),
      review_flags: clone(share.reviewFlags),
      appeals: clone(share.appeals),
      ledger,
      batch_imports: clone(share.batchImports),
      audit: clone(share.audit),
      monthly_report: {
        month: new Date().toISOString().slice(0, 7),
        completed_handovers: share.handovers.filter((item) => item.status === 'both_confirmed_mock').length,
        item_count: ledger.length,
        estimated_waste_value_inr: ledger.reduce((sum, item) => sum + Number(item.estimated_waste_value_inr || 0), 0),
        mock_only: true,
      },
      mock_only: true,
      offline_demo: true,
    }
  }
  const guidedRequestReviewMatch = path.match(/^\/api\/store\/medicine-share\/guided-requests\/([^/]+)$/)
  if (guidedRequestReviewMatch && method === 'PATCH' && role === 'owner') {
    const request = state.medicineShare.guidedRequests.find((entry) => entry.id === decodeURIComponent(guidedRequestReviewMatch[1]))
    if (!request) throw new Error('The local guided request was not found.')
    const decision = body?.decision
    if (!['referral_recorded_mock', 'follow_up_plan_recorded_mock'].includes(decision)) {
      throw new Error('Choose a supported local referral or follow-up decision.')
    }
    request.review_status = 'reviewed_mock'
    request.review_decision = decision
    request.reviewed_by = 'DEMO-OWNER-001'
    request.reviewed_at = new Date().toISOString()
    request.next_step = decision === 'referral_recorded_mock'
      ? 'A synthetic referral plan was recorded locally; no external referral was sent.'
      : 'A synthetic human follow-up plan was recorded locally; no external contact was sent.'
    request.timeline.unshift({ event: decision, created_at: request.reviewed_at })
    appendShareAudit(state.medicineShare, 'guided_request_reviewed_mock', {
      request_id: request.id,
      decision,
    })
    return clone(request)
  }
  if (path === '/api/store/medicine-share/policy' && method === 'PUT' && role === 'owner') {
    if (Object.keys(body || {}).some((key) => !['minimum_shelf_life_months', 'otc_household_sharing_enabled'].includes(key))) {
      throw new Error('Only local synthetic policy test values may be configured.')
    }
    const months = body.minimum_shelf_life_months
    if (months !== null && (!Number.isInteger(months) || months < 1 || months > 36)) {
      throw new Error('Choose no threshold or a synthetic test threshold from 1 to 36 months.')
    }
    if (typeof body.otc_household_sharing_enabled !== 'boolean') {
      throw new Error('Choose a boolean OTC test flag.')
    }
    state.medicineShare.policy = {
      minimum_shelf_life_months: months,
      otc_household_sharing_enabled: body.otc_household_sharing_enabled,
      mock_policy_only: true,
    }
    state.medicineShare.items.forEach((item) => evaluateShareItem(state.medicineShare, item))
    appendShareAudit(state.medicineShare, 'mock_policy_changed', { minimum_shelf_life_months: months, otc_household_sharing_enabled: body.otc_household_sharing_enabled })
    return clone(state.medicineShare.policy)
  }
  const recipientReviewMatch = path.match(/^\/api\/store\/medicine-share\/recipients\/([^/]+)$/)
  if (recipientReviewMatch && method === 'PATCH' && role === 'owner') {
    const recipient = state.medicineShare.recipients.find((entry) => entry.id === decodeURIComponent(recipientReviewMatch[1]))
    if (!recipient) throw new Error('The synthetic recipient fixture was not found.')
    if (Object.keys(body || {}).some((key) => !['status', 'registration_verified', 'license_verified'].includes(key))
      || !['mock_verified', 'pending_review'].includes(body?.status)) {
      throw new Error('Choose an explicit synthetic recipient review state.')
    }
    if (body.status === 'mock_verified'
      && (body.registration_verified !== true || (recipient.license_required && body.license_verified !== true))) {
      throw new Error('The synthetic review fixture must mark required registration and licence checks before approval.')
    }
    Object.assign(recipient, {
      status: body.status,
      registration_verified: body.registration_verified === true,
      license_verified: body.license_verified === true,
      reviewed_at: new Date().toISOString(),
      reviewed_by: 'DEMO-OWNER-001',
      verified_at: body.status === 'mock_verified' ? new Date().toISOString() : null,
      reverify_due_at: body.status === 'mock_verified'
        ? (() => {
          const due = new Date()
          due.setUTCFullYear(due.getUTCFullYear() + 1)
          return due.toISOString()
        })()
        : null,
    })
    appendShareAudit(state.medicineShare, 'recipient_reviewed_mock', { recipient_id: recipient.id, status: recipient.status })
    return clone(recipient)
  }
  const disputeReviewMatch = path.match(/^\/api\/store\/medicine-share\/disputes\/([^/]+)$/)
  if (disputeReviewMatch && method === 'PATCH' && role === 'owner') {
    const dispute = state.medicineShare.disputes.find((entry) => entry.id === decodeURIComponent(disputeReviewMatch[1]))
    if (!dispute) throw new Error('The local mock dispute was not found.')
    if (body?.status !== 'resolved_mock' || !String(body?.resolution || '').toLocaleLowerCase().includes('demo')) {
      throw new Error('Use an explicit synthetic resolution note; no real dispute may be resolved here.')
    }
    dispute.status = 'resolved_mock'
    dispute.resolution = String(body.resolution).slice(0, 160)
    dispute.reviewed_by = 'DEMO-OWNER-001'
    dispute.resolved_at = new Date().toISOString()
    appendShareAudit(state.medicineShare, 'dispute_reviewed_mock', { dispute_id: dispute.id })
    return clone(dispute)
  }
  const reviewFlagMatch = path.match(/^\/api\/store\/medicine-share\/review-flags\/([^/]+)$/)
  if (reviewFlagMatch && method === 'PATCH' && role === 'owner') {
    const flag = state.medicineShare.reviewFlags.find((entry) => entry.id === decodeURIComponent(reviewFlagMatch[1]))
    if (!flag) throw new Error('The local mock review flag was not found.')
    if (body?.status !== 'reviewed_mock' || !String(body?.decision || '').toLocaleLowerCase().includes('demo')) {
      throw new Error('Choose a human review action with a synthetic decision note.')
    }
    flag.status = 'reviewed_mock'
    flag.decision = String(body.decision).slice(0, 160)
    flag.reviewed_by = 'DEMO-OWNER-001'
    flag.reviewed_at = new Date().toISOString()
    appendShareAudit(state.medicineShare, 'abuse_flag_reviewed_mock', { flag_id: flag.id, code: flag.code })
    return clone(flag)
  }
  const appealReviewMatch = path.match(/^\/api\/store\/medicine-share\/appeals\/([^/]+)$/)
  if (appealReviewMatch && method === 'PATCH' && role === 'owner') {
    const appeal = state.medicineShare.appeals.find((entry) => entry.id === decodeURIComponent(appealReviewMatch[1]))
    if (!appeal) throw new Error('The local mock appeal was not found.')
    if (body?.status !== 'reviewed_mock' || !String(body?.decision || '').toLocaleLowerCase().includes('demo')) {
      throw new Error('Choose a human review action with a synthetic decision note.')
    }
    appeal.status = 'reviewed_mock'
    appeal.decision = String(body.decision).slice(0, 160)
    appeal.reviewed_by = 'DEMO-OWNER-001'
    appeal.reviewed_at = new Date().toISOString()
    appendShareAudit(state.medicineShare, 'appeal_reviewed_mock', { appeal_id: appeal.id, item_id: appeal.item_id })
    return clone(appeal)
  }
  if (path === '/api/customer/medicine-share/appeals' && method === 'POST' && role === 'customer') {
    requireShareConsent(state)
    if (Object.keys(body || {}).some((key) => key !== 'item_id') || typeof body?.item_id !== 'string') {
      throw new Error('Choose an item from this local tracker to appeal.')
    }
    const item = state.medicineShare.items.find((entry) => entry.id === body.item_id)
    if (!item || item.owner_id !== 'DEMO-CUSTOMER-001') throw new Error('The local mock item was not found.')
    const flag = state.medicineShare.reviewFlags.find((entry) =>
      entry.item_id === item.id && entry.status !== 'reviewed_mock'
    )
    if (!flag) throw new Error('There is no open mock review decision to appeal for this item.')
    const existing = state.medicineShare.appeals.find((entry) =>
      entry.flag_id === flag.id && entry.status !== 'reviewed_mock'
    )
    if (existing) return { ...clone(existing), idempotent_replay: true }
    const appeal = {
      id: `DEMO-APPEAL-${nextId(state)}`,
      item_id: item.id,
      flag_id: flag.id,
      reason: 'DEMO ONLY · customer requested human review of this item decision',
      status: 'appeal_needs_human_review',
      contact_path: 'Local demo human-review queue; no external message sent.',
      created_at: new Date().toISOString(),
      mock_only: true,
    }
    state.medicineShare.appeals.unshift(appeal)
    item.timeline.unshift({ event: 'human_review_appeal_submitted_mock', appeal_id: appeal.id, created_at: appeal.created_at })
    appendShareAudit(state.medicineShare, 'appeal_submitted_mock', { appeal_id: appeal.id, item_id: item.id, flag_id: flag.id })
    return clone(appeal)
  }
  const requestReportMatch = path.match(/^\/api\/customer\/medicine-share\/requests\/([^/]+)\/report$/)
  if (requestReportMatch && method === 'POST' && role === 'customer') {
    requireShareConsent(state)
    const request = [...state.medicineShare.requests, ...state.medicineShare.guidedRequests]
      .find((entry) => entry.id === decodeURIComponent(requestReportMatch[1]))
    if (!request) throw new Error('The local mock request was not found.')
    const dispute = {
      id: `DEMO-DISPUTE-${nextId(state)}`,
      request_id: request.id,
      issue: String(body?.issue || '').trim().slice(0, 160) || 'Synthetic issue reported',
      status: 'human_follow_up_required',
      contact_path: 'Local demo human-review queue; no external message sent.',
      created_at: new Date().toISOString(),
      mock_only: true,
    }
    state.medicineShare.disputes.unshift(dispute)
    request.timeline.unshift({ event: 'problem_reported_mock', dispute_id: dispute.id, created_at: dispute.created_at })
    appendShareAudit(state.medicineShare, 'request_problem_reported_mock', { request_id: request.id, dispute_id: dispute.id })
    return clone(dispute)
  }
  if (path === '/api/store/medicine-share/batch-import' && method === 'POST' && role === 'owner') {
    const records = parseBatchCsv(body?.csv)
    const importKey = JSON.stringify(records
      .map((record) => `${record.product_name}|${record.manufacturer}|${record.batch_number}|${record.list_month}|${record.reason}`)
      .sort())
    const existing = state.medicineShare.batchImports.find((entry) => entry.idempotency_key === importKey)
    if (existing) return { ...clone(existing), idempotent_replay: true, mock_only: true }
    const importRecord = {
      id: `DEMO-BATCH-IMPORT-${nextId(state)}`,
      idempotency_key: importKey,
      imported_count: records.length,
      list_months: [...new Set(records.map((record) => record.list_month))],
      imported_at: new Date().toISOString(),
      mock_only: true,
    }
    state.medicineShare.batchImports.unshift(importRecord)
    state.medicineShare.batchRecords.push(...records.map((record) => ({ ...record, import_id: importRecord.id })))
    let matchedCount = 0
    for (const item of state.medicineShare.items) {
      const assessment = evaluateShareItem(state.medicineShare, item)
      if (!assessment.matched_batch) continue
      matchedCount += 1
      item.timeline.unshift({ event: 'synthetic_batch_match', import_id: importRecord.id, created_at: importRecord.imported_at })
      for (const language of ['en', 'hi']) {
        state.medicineShare.alerts.unshift({
          id: `DEMO-BATCH-ALERT-${nextId(state)}`,
          item_id: item.id,
          import_id: importRecord.id,
          audience: 'owner_and_mock_recipient',
          language,
          message: buildBatchAlert(item, assessment.matched_batch, language),
          delivered: false,
          simulated: true,
          created_at: importRecord.imported_at,
          mock_only: true,
        })
      }
    }
    importRecord.matched_items = matchedCount
    appendShareAudit(state.medicineShare, 'synthetic_batch_list_imported', { import_id: importRecord.id, imported_count: records.length, matched_items: matchedCount })
    return clone(importRecord)
  }
  const requestActionMatch = path.match(/^\/api\/store\/medicine-share\/requests\/([^/]+)$/)
  if (requestActionMatch && method === 'PATCH' && role === 'owner') {
    const share = state.medicineShare
    const request = share.requests.find((entry) => entry.id === decodeURIComponent(requestActionMatch[1]))
    if (!request) throw new Error('The local mock request was not found.')
    if (!['accepted_mock', 'declined_mock', 'human_review_mock'].includes(body?.status)) {
      throw new Error('Choose an explicit human review action.')
    }
    if (request.status !== 'owner_review_pending_mock') throw new Error('This mock request was already reviewed.')
    request.status = body.status
    request.next_step = body.status === 'accepted_mock'
      ? 'Coordinate a synthetic handover; donor and recipient confirmations are both required.'
      : body.status === 'declined_mock' ? 'No handover will be created; refer to a human support path.' : 'A human reviewer must resolve this request.'
    request.timeline.unshift({ event: body.status, created_at: new Date().toISOString() })
    if (body.status === 'accepted_mock') {
      const item = findShareItem(share, request.item_id)
      const handover = {
        id: `DEMO-HANDOVER-${nextId(state)}`,
        request_id: request.id,
        item_id: item.id,
        donor_confirmed: false,
        recipient_confirmed: false,
        status: 'awaiting_two_party_confirmation_mock',
        timeline: [{ event: 'handover_created_mock', created_at: new Date().toISOString() }],
        mock_only: true,
      }
      share.handovers.unshift(handover)
      request.handover_id = handover.id
      item.timeline.unshift({ event: 'approved_mock', request_id: request.id, created_at: new Date().toISOString() })
    }
    appendShareAudit(share, 'request_human_reviewed_mock', { request_id: request.id, status: request.status })
    return clone(request)
  }
  const handoverMatch = path.match(/^\/api\/(?:customer|store)\/medicine-share\/handovers\/([^/]+)\/(confirm|report)$/)
  if (handoverMatch && method === 'POST') {
    const share = state.medicineShare
    const handover = share.handovers.find((entry) => entry.id === decodeURIComponent(handoverMatch[1]))
    if (!handover) throw new Error('The local mock handover was not found.')
    if (handoverMatch[2] === 'report') {
      if (!['customer', 'owner'].includes(role)) throw new Error('Sign in to report a mock handover problem.')
      const dispute = {
        id: `DEMO-DISPUTE-${nextId(state)}`,
        handover_id: handover.id,
        issue: String(body?.issue || '').trim().slice(0, 160) || 'Synthetic issue reported',
        status: 'human_follow_up_required',
        contact_path: 'Local demo human-review queue; no external message sent.',
        created_at: new Date().toISOString(),
        mock_only: true,
      }
      share.disputes.unshift(dispute)
      handover.timeline.unshift({ event: 'problem_reported_mock', dispute_id: dispute.id, created_at: dispute.created_at })
      appendShareAudit(share, 'handover_problem_reported_mock', { handover_id: handover.id, dispute_id: dispute.id })
      return clone(dispute)
    }
    if (!['customer', 'owner'].includes(role)) throw new Error('Sign in to confirm a mock handover.')
    if (handover.status === 'both_confirmed_mock') throw new Error('Both mock parties have already confirmed this handover.')
    const party = role === 'customer' ? 'donor' : 'recipient'
    handover[`${party}_confirmed`] = true
    handover[`${party}_confirmed_at`] = new Date().toISOString()
    handover.timeline.unshift({ event: `${party}_confirmed_mock`, created_at: new Date().toISOString() })
    if (handover.donor_confirmed && handover.recipient_confirmed) {
      handover.status = 'both_confirmed_mock'
      const item = findShareItem(share, handover.item_id)
      share.ledger.push({
        id: `DEMO-LEDGER-${nextId(state)}`,
        handover_id: handover.id,
        item_id: item.id,
        item_name: item.product_name,
        expiry_date: item.expiry_date,
        quantity: item.quantity,
        estimated_waste_value_inr: item.estimated_waste_value_inr || 0,
        created_at: new Date().toISOString(),
        staff_id: 'DEMO-STAFF-001',
        mock_only: true,
      })
      item.timeline.unshift({ event: 'received_and_confirmed_mock', handover_id: handover.id, created_at: new Date().toISOString() })
    }
    appendShareAudit(share, `${party}_handover_confirmation_mock`, { handover_id: handover.id })
    return clone(handover)
  }
  if (path === '/api/medicine-cabinet/capabilities' && method === 'GET' && role === 'customer') {
    const photoConsent = state.consents.some((item) => item.purpose === 'medicine_cabinet_photo' && item.granted)
    return {
      photo_storage_available: true,
      photo_consent_granted: photoConsent,
      photo_mode: 'local_mock',
      ocr_available: true,
      ocr_mode: 'mock_text',
      expiry_notifications: 'in_app_when_cabinet_is_opened',
      order_notifications: 'mock_simulated',
      sms_available: false,
      push_available: false,
      sms_mode: 'simulated_only',
      push_mode: 'simulated_only',
      offline_demo: true,
    }
  }
  if (path === '/api/medicine-cabinet' && method === 'GET' && role === 'customer') {
    requireDemoConsent(state, 'medicine_cabinet')
    return clone(state.cabinet)
  }
  if (path === '/api/medicine-cabinet' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'medicine_cabinet')
    const id = nextId(state)
    const expiry = new Date(`${body.expiry_date}T23:59:59`)
    const daysRemaining = Math.ceil((expiry.getTime() - Date.now()) / 86_400_000)
    const status = daysRemaining < 0 ? 'Expired' : daysRemaining <= 30 ? 'Expiring soon' : 'OK'
    const item = {
      ...clone(body),
      id,
      expiry_month: body.expiry_date.slice(5, 7) + '/' + body.expiry_date.slice(0, 4),
      status,
      expiry_reminder: daysRemaining >= 0 && daysRemaining <= 30 ? { window_days: 30, days_remaining: daysRemaining } : null,
      photo_available: false,
      safety_check: {
        can_list: false,
        blocking_reasons: [],
        notices: [{ code: 'mock_data', message: 'Synthetic demo record; not a safety assessment.' }],
        disclaimer: "Always follow your doctor's advice before use.",
      },
      mock_only: true,
    }
    state.cabinet.push(item)
    return clone(item)
  }
  const cabinetItemMatch = path.match(/^\/api\/medicine-cabinet\/(\d+)(?:\/(photo))?$/)
  if (cabinetItemMatch && role === 'customer') {
    const itemId = Number(cabinetItemMatch[1])
    const item = state.cabinet.find((entry) => entry.id === itemId)
    if (!item) throw new Error('The mock cabinet item was not found.')
    if (cabinetItemMatch[2] === 'photo') {
      requireDemoConsent(state, 'medicine_cabinet_photo')
      if (method === 'PUT') {
        await writePhoto(itemId, body)
        item.photo_available = true
        return { photo_available: true, offline_demo: true }
      }
      if (method === 'GET') return readPhoto(itemId)
      if (method === 'DELETE') {
        await deletePhoto(itemId)
        item.photo_available = false
        return { deleted: true, offline_demo: true }
      }
    }
    if (method === 'DELETE') {
      state.cabinet = state.cabinet.filter((entry) => entry.id !== itemId)
      await deletePhoto(itemId)
      return { deleted: true, offline_demo: true }
    }
  }
  if (path === '/api/medicine-cabinet/ocr' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'medicine_cabinet_photo')
    return {
      text: 'MOCK OCR SIMULATION — sample label text; the selected image was not processed. Enter and verify medicine details manually.',
      provider: 'local_demo_simulation',
      mock_only: true,
    }
  }
  if (path === '/api/public/orders' && method === 'POST' && role === 'customer') {
    const order = createOrder(state, body)
    return {
      order_id: order.id,
      message: `DEMO request #${order.id} recorded locally.`,
      notification_status: 'mock only; no email, SMS, or push message was sent',
      whatsapp_notification_status: 'mock only; no WhatsApp message was sent',
    }
  }
  if (path === '/api/public/sourcing-requests' && method === 'POST' && role === 'customer') {
    const order = createOrder(state, { ...body, privacy_notice_accepted: body?.privacy_notice_accepted ?? body?.privacy_notice }, 'sourcing')
    return {
      request_id: order.id,
      message: `DEMO sourcing request #${order.id} recorded locally.`,
      notification_status: 'mock only; no email, SMS, or push message was sent',
      whatsapp_notification_status: 'mock only; no WhatsApp message was sent',
    }
  }
  if (path === '/api/customer/orders' && method === 'GET' && role === 'customer') return clone(state.orders)
  const reorderCheckMatch = path.match(/^\/api\/customer\/orders\/(\d+)\/reorder-check$/)
  if (reorderCheckMatch && method === 'POST') {
    if (role !== 'customer') throw new Error('Only the mock customer can recheck a completed request.')
    const order = state.orders.find((item) =>
      item.id === Number(reorderCheckMatch[1])
      && item.customer_uid === 'local-demo-customer'
      && item.mock_only === true
    )
    if (!order) throw new Error('Completed mock customer request not found.')
    if (order.status !== 'completed') throw new Error('Only completed mock requests can be reordered.')

    const store = listCatalog(state, '', '', order.region).find((item) => item.id === order.store_id)
    if (!store) throw new Error('The pharmacy is no longer listed in the local demo catalog.')
    const items = (order.items || []).map((previous) => {
      const current = store.medicines.find((item) => item.id === Number(previous.medicine_id))
      if (!current) {
        return {
          medicine_id: previous.medicine_id,
          name: previous.name,
          quantity: previous.quantity,
          available: false,
          reason: 'No longer listed by this pharmacy.',
        }
      }
      const ownerInventoryItem = store.id === 'demo-pharmacy-1'
        ? state.workspace.data.medicines.find((medicine) => medicine.id === current.id)
        : null
      const enoughStock = ownerInventoryItem
        ? Number(ownerInventoryItem.stock || 0) >= Number(previous.quantity)
        : current.available === true
      const requiresReview = current.prescription_required === true
      return {
        ...current,
        medicine_id: current.id,
        quantity: previous.quantity,
        available: enoughStock && !requiresReview,
        reason: requiresReview
          ? 'A new pharmacist review is required for this prescription item.'
          : enoughStock ? null : 'Current stock is below the previous quantity.',
      }
    })
    return {
      store: {
        id: store.id,
        name: store.name,
        region: store.region || '',
        address: store.address || '',
        postal_code: store.postal_code || '',
        demo_only: store.demo_only === true,
      },
      items,
      stock_checked_at: new Date().toISOString(),
      mock_only: true,
    }
  }
  const mockOrderPaymentMatch = path.match(/^\/api\/customer\/orders\/(\d+)\/mock-payment$/)
  if (mockOrderPaymentMatch && method === 'POST') {
    if (role !== 'customer') throw new Error('Only the mock customer can start a mock order payment.')
    if (Object.keys(body || {}).some((key) => key !== 'outcome')) {
      throw new Error('A mock order payment accepts only a simulated success or failure outcome.')
    }
    if (!['success', 'failure'].includes(body?.outcome)) {
      throw new Error('Choose a supported mock payment outcome.')
    }
    if (!state.consents.some((item) => item.purpose === 'payments' && item.granted === true)) {
      throw new Error('Accept payments consent before creating a mock order payment.')
    }
    const order = state.orders.find((item) =>
      item.id === Number(mockOrderPaymentMatch[1])
      && item.customer_uid === 'local-demo-customer'
      && item.mock_only === true
    )
    if (!order) throw new Error('The mock customer order was not found.')
    if (order.status !== 'confirmed' || !order.bill) {
      throw new Error('A mock payment can start only after the pharmacy confirms the request and issues a bill.')
    }
    if (['PENDING_MOCK', 'PAID_MOCK', 'REFUNDED_MOCK'].includes(order.payment_status)) {
      throw new Error('This mock order already has an active or completed payment workflow.')
    }
    const amount = Number(order.bill.total)
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('The confirmed mock bill does not have a payable total.')
    }
    const createdAt = new Date().toISOString()
    const workflow = {
      id: `DEMO-WORKFLOW-${nextId(state)}`,
      kind: 'payment_request',
      provider: localDemoProviderNames.payment_request,
      reference: `DEMO-ORDER-${order.id}`,
      payload: {
        order_id: order.id,
        amount_inr: amount,
        purpose: 'pharmacy_order',
        test_mode: true,
        outcome: body.outcome,
      },
      status: 'checkout_created_mock',
      mock_only: true,
      created_at: createdAt,
    }
    order.payment_status = 'PENDING_MOCK'
    state.workspace.data.online_orders = clone(state.orders)
    state.providerWorkflows.unshift(workflow)
    state.providerWorkflowAudit ||= []
    state.providerWorkflowAudit.unshift({
      id: `DEMO-AUDIT-${nextId(state)}`,
      workflow_id: workflow.id,
      kind: workflow.kind,
      action: 'mock_order_payment_created',
      order_id: order.id,
      created_at: createdAt,
    })
    return clone(workflow)
  }
  if (path === '/api/customer/activate' && method === 'POST' && role === 'customer') return { active: true, mock_only: true }
  if (path === '/api/orders' && method === 'GET' && ['owner', 'staff'].includes(role)) return clone(state.orders)
  const orderMatch = path.match(/^\/api\/orders\/(\d+)$/)
  if (orderMatch && method === 'PATCH' && role === 'owner') {
    const order = state.orders.find((item) => item.id === Number(orderMatch[1]))
    if (!order) throw new Error('The mock request was not found.')
    const allowedTransitions = {
      requested: ['reviewing', 'declined'],
      reviewing: ['confirmed', 'declined'],
      confirmed: ['completed', 'declined'],
      declined: [],
      completed: [],
    }
    if (!allowedTransitions[order.status]?.includes(body.status)) {
      throw new Error('This mock request status transition is not allowed.')
    }
    if (body.status === 'confirmed') {
      const expectedLines = order.sourcing_medicine_name
        ? [{ name: order.sourcing_medicine_name, quantity: order.sourcing_quantity }]
        : order.items.map((item) => ({ name: item.name, quantity: item.quantity }))
      if (!Array.isArray(body.bill_lines) || body.bill_lines.length !== expectedLines.length
        || body.bill_lines.some((line, index) => line.name !== expectedLines[index].name
          || Number(line.quantity) !== Number(expectedLines[index].quantity))
        || !String(body.payment_details || '').trim()) {
        throw new Error('Add matching final bill lines and payment instructions before confirming the mock request.')
      }
      const lines = body.bill_lines.map((line) => {
        const unitPrice = Number(line.unit_price)
        const quantity = Number(line.quantity)
        if (!Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(quantity) || quantity <= 0) {
          throw new Error('Enter valid non-negative mock bill prices and quantities.')
        }
        return {
          name: line.name,
          quantity,
          unit_price: unitPrice.toFixed(2),
          amount: (unitPrice * quantity).toFixed(2),
        }
      })
      const subtotal = lines.reduce((sum, line) => sum + Number(line.amount), 0)
      const deliveryFee = Number(body.delivery_fee || 0)
      const taxAmount = Number(body.tax_amount || 0)
      if (!Number.isFinite(deliveryFee) || deliveryFee < 0 || !Number.isFinite(taxAmount) || taxAmount < 0) {
        throw new Error('Enter valid non-negative mock delivery and tax amounts.')
      }
      if (order.fulfillment_preference === 'store_pickup' && deliveryFee !== 0) {
        throw new Error('Counter pickup mock requests cannot include a delivery fee.')
      }
      const total = subtotal + deliveryFee + taxAmount
      if (total <= 0) throw new Error('The mock bill total must be greater than zero.')
      order.bill = {
        issued_at: new Date().toISOString(),
        store: {
          name: state.settings.store_name,
          address: state.settings.store_address || '',
          region: state.settings.region || '',
          postal_code: state.settings.postal_code || '',
          phone: state.settings.contact_phone || '',
          email: state.settings.contact_email || '',
        },
        items: lines,
        subtotal: subtotal.toFixed(2),
        delivery_fee: deliveryFee.toFixed(2),
        tax_amount: taxAmount.toFixed(2),
        total: total.toFixed(2),
        payment_details: String(body.payment_details).trim(),
        payment_note: 'Mock only. No online payment was collected.',
      }
    }
    if (['declined', 'completed'].includes(body.status) && order.payment_status === 'PENDING_MOCK') {
      const cancelledAt = new Date().toISOString()
      for (const workflow of state.providerWorkflows.filter((item) =>
        item.kind === 'payment_request'
        && item.payload?.order_id === order.id
        && item.status === 'checkout_created_mock'
      )) {
        workflow.status = 'payment_cancelled_mock'
        workflow.updated_at = cancelledAt
        state.providerWorkflowAudit ||= []
        state.providerWorkflowAudit.unshift({
          id: `DEMO-AUDIT-${nextId(state)}`,
          workflow_id: workflow.id,
          kind: workflow.kind,
          action: 'mock_payment_cancelled_with_order',
          order_id: order.id,
          created_at: cancelledAt,
        })
      }
      order.payment_status = 'CANCELLED_MOCK'
    }
    order.status = body.status
    state.workspace.data.online_orders = clone(state.orders)
    return { ...clone(order), notification_status: 'mock only; no message sent' }
  }
  const orderSupplementMatch = path.match(/^\/api\/orders\/(\d+)\/(screenshot|prescription|prescription-audit)$/)
  if (orderSupplementMatch && method === 'GET' && ['owner', 'staff'].includes(role)) {
    const order = state.orders.find((item) => item.id === Number(orderSupplementMatch[1]))
    if (!order) throw new Error('The mock request was not found.')
    if (orderSupplementMatch[2] === 'prescription-audit') return []
    return orderSupplementMatch[2] === 'screenshot'
      ? { screenshot_data: null, mock_only: true }
      : { image_data: null, mock_only: true }
  }
  const prescriptionItemsMatch = path.match(/^\/api\/orders\/(\d+)\/prescription-items$/)
  if (prescriptionItemsMatch && method === 'PUT' && role === 'owner') {
    const order = state.orders.find((item) => item.id === Number(prescriptionItemsMatch[1]))
    if (!order) throw new Error('The mock prescription request was not found.')
    order.items = clone(body.items || [])
    return { updated: true, mock_only: true }
  }
  if (path === '/api/customer/reminders' && method === 'GET' && role === 'customer') return { reminders: clone(state.reminders) }
  if (path === '/api/customer/refills' && method === 'GET' && role === 'customer') return { refills: clone(state.refills) }
  if (path === '/api/customer/reminders' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'medication_reminders')
    const reminder = { id: nextId(state), ...clone(body), created_at: new Date().toISOString(), taken: false, mock_only: true }
    state.reminders.unshift(reminder)
    return clone(reminder)
  }
  const reminderTakenMatch = path.match(/^\/api\/customer\/reminders\/(\d+)\/taken$/)
  if (reminderTakenMatch && method === 'POST' && role === 'customer') {
    const reminder = state.reminders.find((item) => item.id === Number(reminderTakenMatch[1]))
    if (!reminder) throw new Error('The mock reminder was not found.')
    reminder.taken = body.taken === true
    reminder.last_taken_at = new Date().toISOString()
    return clone(reminder)
  }
  if (path === '/api/medical-reports' && method === 'GET' && role === 'customer') {
    requireDemoConsent(state, 'medical_reports')
    return clone(state.reports)
  }
  if (path === '/api/medical-reports/capture' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'medical_reports')
    return {
      report_id: 'DEMO-REPORT-PREVIEW',
      mock_only: true,
      report_type: 'Synthetic sample',
      report_date: new Date().toISOString().slice(0, 10),
      lab_name: 'DEMO laboratory',
      patient_name: 'DEMO patient',
      sections: [{ name: 'Synthetic panel', tests: [{ name: 'Sample field', value: 'Fixture only', unit: '', reference_range: 'Not a clinical range', confidence: 1 }] }],
    }
  }
  if (path === '/api/medical-reports/confirm' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'medical_reports')
    const allowedKeys = new Set(['file_data', 'report_date', 'lab_name', 'report_type', 'patient_name', 'consent_confirmed', 'tests'])
    const expectedTests = [{
      section_name: 'Synthetic panel',
      name: 'Sample field',
      value: 'Fixture only',
      unit: '',
      reference_range: 'Not a clinical range',
      confidence: 1,
    }]
    if (!body || Object.keys(body).some((key) => !allowedKeys.has(key))
      || body.patient_name !== 'DEMO patient'
      || body.lab_name !== 'DEMO laboratory'
      || body.report_type !== 'Synthetic sample'
      || !/^\d{4}-\d{2}-\d{2}$/.test(body.report_date)
      || body.consent_confirmed !== true
      || JSON.stringify(body.tests) !== JSON.stringify(expectedTests)) {
      throw new Error('Only the fixed synthetic report fixture can be confirmed in this local demo.')
    }
    const id = `DEMO-REPORT-${nextId(state)}`
    const report = clone(body)
    delete report.file_data
    state.reports.unshift({ id, report_id: id, ...report, mock_only: true, saved_at: new Date().toISOString(), status: 'Mock only' })
    return { report_id: id, mock_only: true }
  }
  if (path === '/api/customer/health-record-share-previews' && method === 'GET' && role === 'customer') {
    requireDemoConsent(state, 'health_records')
    return clone(state.healthRecordSharePreviews || [])
  }
  if (path === '/api/customer/health-record-share-previews' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'health_records')
    const recordTypes = body?.record_types
    const allowedTypes = Object.keys(syntheticHealthRecordFixtures)
    if (!Array.isArray(recordTypes) || recordTypes.length < 1
      || recordTypes.length > allowedTypes.length
      || recordTypes.some((type) => !allowedTypes.includes(type))
      || new Set(recordTypes).size !== recordTypes.length
      || Object.keys(body).some((key) => key !== 'record_types')) {
      throw new Error('Select one or more allowlisted synthetic record types only.')
    }
    state.healthRecordSharePreviews ||= []
    const createdAt = new Date().toISOString()
    const preview = {
      id: `DEMO-HEALTH-SHARE-${nextId(state)}`,
      status: 'preview_created_mock',
      mock_only: true,
      created_at: createdAt,
      handoff_at: null,
      package: {
        schema: 'local-demo-health-record-package-v1',
        mock_only: true,
        created_at: createdAt,
        records: recordTypes.map((type) => clone(syntheticHealthRecordFixtures[type])),
      },
    }
    state.healthRecordSharePreviews.unshift(preview)
    return clone(preview)
  }
  const healthRecordHandoffMatch = path.match(/^\/api\/customer\/health-record-share-previews\/([^/]+)\/handoff$/)
  if (healthRecordHandoffMatch && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'health_records')
    const preview = (state.healthRecordSharePreviews || []).find((item) => item.id === decodeURIComponent(healthRecordHandoffMatch[1]))
    if (!preview) throw new Error('The local mock record package was not found.')
    if (preview.status !== 'preview_created_mock') throw new Error('This mock hand-off has already been completed.')
    preview.status = 'simulated_not_sent'
    preview.handoff_at = new Date().toISOString()
    return clone(preview)
  }
  const healthRecordPreviewMatch = path.match(/^\/api\/customer\/health-record-share-previews\/([^/]+)$/)
  if (healthRecordPreviewMatch && method === 'DELETE' && role === 'customer') {
    const previewId = decodeURIComponent(healthRecordPreviewMatch[1])
    const previews = state.healthRecordSharePreviews || []
    const index = previews.findIndex((item) => item.id === previewId)
    if (index < 0) throw new Error('The local mock record package was not found.')
    previews.splice(index, 1)
    return { deleted: true, mock_only: true }
  }
  if (path === '/api/symptom-check/config' && method === 'GET') {
    return {
      questions: [
        { id: 'demo-1', prompt: 'Mock question 1 of 5', options: ['Option A', 'Option B'] },
        { id: 'demo-2', prompt: 'Mock question 2 of 5', options: ['Option A', 'Option B'] },
        { id: 'demo-3', prompt: 'Mock question 3 of 5', options: ['Option A', 'Option B'] },
        { id: 'demo-4', prompt: 'Mock question 4 of 5', options: ['Option A', 'Option B'] },
        { id: 'demo-5', prompt: 'Mock question 5 of 5', options: ['Option A', 'Option B'] },
      ],
      mock_only: true,
    }
  }
  if (path === '/api/symptom-check' && method === 'POST') {
    return { outcome: 'mock_only', reply: 'This demo does not assess symptoms or provide medical advice. Contact a licensed healthcare professional.', emergency_stop: false, mock_only: true }
  }
  if (path === '/api/interaction-check' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'interaction_checker')
    const itemIds = body?.item_ids
    const allowedItemIds = new Set(['DEMO-ITEM-A', 'DEMO-ITEM-B', 'DEMO-ITEM-C'])
    if (
      !Array.isArray(itemIds)
      || itemIds.length !== 2
      || itemIds.some((itemId) => !allowedItemIds.has(itemId))
      || itemIds[0] === itemIds[1]
      || Object.keys(body).some((key) => key !== 'item_ids')
    ) {
      throw new Error('Only two distinct synthetic item IDs are accepted; real medication or health details are not allowed.')
    }

    const fixturePair = [...itemIds].sort().join(':')
    const hasReviewFixture = fixturePair === 'DEMO-ITEM-A:DEMO-ITEM-B'
    return {
      check_id: `DEMO-INTERACTION-${nextId(state)}`,
      item_ids: [...itemIds],
      dataset_version: 'synthetic-workflow-fixture-v1',
      outcome: hasReviewFixture ? 'synthetic_review_fixture' : 'no_matching_fixture',
      result_label: hasReviewFixture ? 'Synthetic review-state fixture' : 'No matching demo fixture',
      clinical_assessment: 'not_performed',
      message: hasReviewFixture
        ? 'A synthetic flag is shown only to test the review UI. It is not a real interaction result.'
        : 'No canned demo flag matched this pair. This is not a clinical negative result.',
      mock_only: true,
    }
  }
  if (path === '/api/customer/ai-history' && method === 'GET' && role === 'customer') return []
  if (path === '/api/ai/scan-prescription' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'prescription_scan')
    const scan = {
      scan_id: `DEMO-SCAN-${nextId(state)}`,
      order_id: 0,
      store_id: body.store_id,
      status: 'pending_review',
      extracted_medicines: [],
      stock_flags: [],
      allergy_flags: [],
      mock_only: true,
      image_stored: false,
      created_at: new Date().toISOString(),
    }
    state.prescriptionScans.unshift(scan)
    return clone(scan)
  }
  const customerScanMatch = path.match(/^\/api\/customer\/prescription-scans\/([^/]+)$/)
  if (customerScanMatch && method === 'DELETE' && role === 'customer') {
    state.prescriptionScans = state.prescriptionScans.filter((item) => item.scan_id !== decodeURIComponent(customerScanMatch[1]))
    return { deleted: true, mock_only: true }
  }
  if (path === '/api/ai/chat' && method === 'POST' && role === 'customer') {
    requireDemoConsent(state, 'ai_chat')
    return { reply: 'Mock mode: search the exact listed product and confirm details with the pharmacy. This is not medical advice.', why: 'No AI provider was contacted.', products: [], emergency_stop: false, mock_only: true }
  }
  if (path === '/api/rag/answers' && method === 'POST' && role === 'customer') {
    const queryText = String(body.query || '').toLowerCase()
    const guides = [
      { id: 'help-search-v1', section: 'Finding a medicine', terms: ['search', 'stock', 'available', 'medicine', 'strength', 'pharmacy'], text: 'Search by medicine name or strength, choose a city or nearby area, and compare listed pharmacies. Stock and prices can change; confirm the exact product, strength, price, and availability with the pharmacy. The app does not choose a substitute medicine.' },
      { id: 'help-requests-v1', section: 'Requests and order status', terms: ['request', 'order', 'confirmed', 'status', 'payment', 'delivery'], text: 'A request is not a confirmed purchase. The pharmacy must check stock and prescription requirements, then reply with its decision and any bill. The app does not collect payment or schedule delivery in this release. Open My requests to read the latest status.' },
      { id: 'help-contact-v1', section: 'Contacting a pharmacy', terms: ['message', 'contact', 'chat', 'pharmacy', 'question'], text: 'Open Message a pharmacy, choose a pharmacy, and send a question about listed availability or store details. It is not a medical consultation. Contact a licensed pharmacist or clinician for health advice.' },
      { id: 'help-account-v1', section: 'Account access', terms: ['login', 'sign', 'password', 'otp', 'phone', 'email'], text: 'Customers sign in with a mobile number and one-time code. Store accounts use a verified email address and password. Contact support if you cannot access your account.' },
      { id: 'help-privacy-v1', section: 'Privacy and shared information', terms: ['privacy', 'personal', 'address', 'share', 'data'], text: 'When you submit a request, the selected pharmacy receives the contact and delivery details needed to respond. Do not put symptoms, diagnoses, passwords, one-time codes, or payment card details in messages or screenshots.' },
    ]
    const ranked = guides.map((guide) => ({ ...guide, score: guide.terms.filter((term) => queryText.includes(term)).length })).filter((guide) => guide.score > 0).sort((a, b) => b.score - a.score).slice(0, 3)
    const emergency = /\b(chest pain|trouble breathing|can't breathe|cannot breathe|not breathing|sudden weakness|severe bleeding|overdose|poison(?:ed|ing)?|took too much (?:medicine|medication|drug)|unconscious|seizure|anaphylaxis|severe allergic reaction|heart attack|stroke)\b/i.test(queryText)
    const sensitive = /symptom|dosage|dose|side effect|diagnos|treatment|safe to take|can i take|should i take|interact|pregnan|overdose|allergic reaction|headache|fever|pain|cough|rash|nausea|vomit|diarrh|breath|chest pain|bleed|swelling|dizz|blood pressure|blood sugar|my child/i.test(queryText)
    const traceId = `DEMO-HELP-${nextId(state)}`
    if (emergency) return { answer: 'This may be an emergency. Call your local emergency service now. Do not wait for an app reply.', sources: [], citations: [], handoff: true, handoff_reason: 'emergency', trace_id: traceId, mock_only: true }
    if (sensitive) return { answer: 'I can help with app use, pharmacy availability, and request status, but I cannot answer health or medicine questions. Ask the pharmacy to connect you with a licensed pharmacist, or contact a clinician.', sources: [], citations: [], handoff: true, handoff_reason: 'clinical_question', trace_id: traceId, mock_only: true }
    return ranked.length
      ? { answer: `Most relevant app-help guidance: ${ranked.map((item) => item.text).slice(0, 2).join(' ')}`, sources: ranked.map((item) => ({ source_id: item.id, source: 'Customer help guide', section: item.section, date: '2026-12-08', version: '1.0', text: item.text, score: item.score })), citations: [], handoff: false, trace_id: traceId, processing: 'local_mock_retrieval', mock_only: true }
      : { answer: 'I could not find a reliable app-help answer for that question. Contact the selected pharmacy or customer support. Do not rely on this assistant for medical advice.', sources: [], citations: [], handoff: true, handoff_reason: 'no_reliable_match', trace_id: traceId, mock_only: true }
  }
  if (path === '/api/rag/feedback' && method === 'POST' && role === 'customer') return { recorded: true, mock_only: true }
  if (path === '/api/customer/chat' && method === 'POST' && role === 'customer') {
    const threadId = body.thread_id || `DEMO-THREAD-${nextId(state)}`
    const sent = { id: `DEMO-MESSAGE-${nextId(state)}`, thread_id: threadId, store_id: body.store_id, sender: 'customer', body: body.body, created_at: new Date().toISOString() }
    const reply = { id: `DEMO-MESSAGE-${nextId(state)}`, thread_id: threadId, store_id: body.store_id, sender: 'store', body: 'DEMO reply: the pharmacy will confirm current details. This is synthetic and not a real message.', created_at: new Date().toISOString() }
    state.chats.push(sent, reply)
    return { ...sent, thread_id: threadId, bot_message: reply, mock_only: true }
  }
  if (path === '/api/customer/chat' && method === 'GET' && role === 'customer') {
    const storeId = query.get('store_id')
    return clone(state.chats.filter((item) => item.store_id === storeId))
  }
  const storeChatReplyMatch = path.match(/^\/api\/storefront\/chat\/([^/]+)$/)
  if (storeChatReplyMatch && method === 'POST' && role === 'owner') {
    const threadId = decodeURIComponent(storeChatReplyMatch[1])
    const reply = { id: `DEMO-MESSAGE-${nextId(state)}`, thread_id: threadId, sender: 'store', body: body.body, created_at: new Date().toISOString(), mock_only: true }
    state.chats.push(reply)
    return { sent: true, mock_only: true }
  }
  if (path === '/api/storefront/chat' && method === 'GET' && role === 'owner') {
    const messages = clone(state.chats)
    return messages.length ? [{ thread_id: messages[0].thread_id, customer_email: 'demo-customer@local.test', customer_name: 'DEMO Customer', messages }] : []
  }
  if (path === '/api/agent/runs' && method === 'POST') {
    const query = String(body.message || '').trim().toLowerCase()
    const traceId = `DEMO-TRACE-${nextId(state)}`
    if (/chest pain|trouble breathing|severe bleeding|sudden weakness|dosage|side effect|diagnos|treatment|symptom|safe to take|can i take/.test(query)) {
      return { run_id: `DEMO-RUN-${nextId(state)}`, route: 'handoff', confidence: 1, status: 'awaiting_human', reply: 'I can’t provide medical guidance. Contact a licensed pharmacist or clinician. If this may be an emergency, call local emergency services now.', specialists: ['intent_router', 'safety_gate', 'human_pharmacist_handoff'], sources: [], trace_id: traceId, actions_taken: [], processing: 'deterministic_local_demo', mock_only: true }
    }
    if (/order|request|delivery|courier|track/.test(query)) {
      const latest = state.orders?.[0]
      return {
        run_id: `DEMO-RUN-${nextId(state)}`, route: /delivery|courier|track/.test(query) ? 'delivery' : 'orders', confidence: 0.9, status: 'mock_complete',
        reply: latest ? `DEMO request #${latest.id} is ${latest.status} at ${latest.store_name}. No live courier tracking is configured.` : 'No demo request is recorded in this browser yet. Open My requests or contact the selected pharmacy.',
        specialists: ['intent_router', 'safety_gate', 'customer_scoped_order_status'],
        order: latest ? { order_id: latest.id, status: latest.status, store_name: latest.store_name, delivery_tracking_available: false } : null,
        sources: [], trace_id: traceId, actions_taken: latest ? ['read_local_demo_order_status'] : [], processing: 'deterministic_local_demo', mock_only: true,
      }
    }
    return { run_id: `DEMO-RUN-${nextId(state)}`, route: 'general', confidence: 0.8, status: 'mock_complete', reply: 'Use Find medicines to search listed products. Availability and prices can change; confirm details with the pharmacy. This local demo does not provide medical advice.', specialists: ['intent_router', 'safety_gate', 'local_demo_help'], sources: [], trace_id: traceId, actions_taken: [], processing: 'deterministic_local_demo', mock_only: true }
  }
  if (path === '/api/agent/workflows' && method === 'GET') return { workflows: [], mock_only: true }
  if (path === '/api/agent/workflows' && method === 'POST') return { workflow_id: `DEMO-WORKFLOW-${nextId(state)}`, status: 'awaiting_approval', actions: [], mock_only: true }
  const workflowApprovalMatch = path.match(/^\/api\/agent\/workflows\/([^/]+)\/approve$/)
  if (workflowApprovalMatch && method === 'POST') return { workflow_id: workflowApprovalMatch[1], status: 'mock_approved', actions: [], mock_only: true }
  if (path === '/api/prescription-reviews' && method === 'GET' && role === 'owner') return clone(state.prescriptionScans)
  const prescriptionReviewMatch = path.match(/^\/api\/prescription-reviews\/([^/]+)$/)
  if (prescriptionReviewMatch && method === 'PATCH' && role === 'owner') {
    const scan = state.prescriptionScans.find((item) => item.scan_id === decodeURIComponent(prescriptionReviewMatch[1]))
    if (!scan) throw new Error('The mock prescription scan was not found.')
    scan.status = `mock_${body.decision}`
    scan.review_note = 'Mock review action only; no prescription was assessed.'
    return clone(scan)
  }
  if (path === '/api/admin/recalls' && method === 'GET' && role === 'platform_admin') return { items: clone(state.recalls), limit: Number(query.get('limit')) || 100, mock_only: true }
  if (path === '/api/admin/recall-audit' && method === 'GET' && role === 'platform_admin') return { items: clone(state.recallAudit), limit: Number(query.get('limit')) || 100, mock_only: true }
  if (path === '/api/admin/recalls' && method === 'POST' && role === 'platform_admin') {
    const item = { id: `DEMO-RECALL-${nextId(state)}`, ...clone(body), is_active: true, created_at: new Date().toISOString(), mock_only: true }
    state.recalls.unshift(item)
    state.recallAudit.unshift({ id: `DEMO-AUDIT-${nextId(state)}`, action: 'mock_recall_created', recall_id: item.id, medicine_name: item.medicine_name, actor_uid: 'local-demo-platform-admin', created_at: new Date().toISOString() })
    return clone(item)
  }
  const recallStatusMatch = path.match(/^\/api\/admin\/recalls\/([^/]+)\/status$/)
  if (recallStatusMatch && method === 'PATCH' && role === 'platform_admin') {
    const recall = state.recalls.find((item) => item.id === decodeURIComponent(recallStatusMatch[1]))
    if (!recall) throw new Error('The mock recall record was not found.')
    if (typeof body.is_active !== 'boolean') throw new Error('Choose whether the mock recall is active.')
    recall.is_active = body.is_active === true
    state.recallAudit.unshift({ id: `DEMO-AUDIT-${nextId(state)}`, action: recall.is_active ? 'mock_recall_activated' : 'mock_recall_deactivated', recall_id: recall.id, medicine_name: recall.medicine_name, actor_uid: 'local-demo-platform-admin', created_at: new Date().toISOString() })
    return clone(recall)
  }
  if (path === '/api/storefront/verification' && method === 'GET' && role === 'owner') return { application: clone(state.verification), is_mock: true, offline_demo: true }
  if (path === '/api/storefront/verification' && method === 'POST' && role === 'owner') {
    const submittedAt = new Date().toISOString()
    state.verification = { ...clone(body), store_id: 'local-demo-store', status: 'submitted', mock_document_ref: `DEMO-DOCUMENT-${nextId(state)}`, created_at: submittedAt, submitted_at: submittedAt, is_mock: true }
    state.clinicApplications = [clone(state.verification), ...state.clinicApplications.filter((item) => item.store_id !== 'local-demo-store')]
    return { application: clone(state.verification), is_mock: true }
  }
  if (path === '/api/admin/clinic-verifications' && method === 'GET' && role === 'platform_admin') {
    const status = query.get('status')
    const items = state.clinicApplications.filter((item) => status === 'all' || !status || item.status === status || item.status === `mock_${status}`)
    return { items: clone(items), limit: Number(query.get('limit')) || 100, is_mock: true }
  }
  if (path === '/api/admin/clinic-verification-audit' && method === 'GET' && role === 'platform_admin') return { items: clone(state.clinicAudit), limit: Number(query.get('limit')) || 100, is_mock: true }
  const clinicReviewMatch = path.match(/^\/api\/admin\/clinic-verifications\/([^/]+)$/)
  if (clinicReviewMatch && method === 'PUT' && role === 'platform_admin') {
    const application = state.clinicApplications.find((item) => item.store_id === decodeURIComponent(clinicReviewMatch[1]))
    if (!application) throw new Error('The mock clinic application was not found.')
    if (!['approved', 'rejected'].includes(body.status)) throw new Error('Choose approved or rejected for the mock review.')
    application.status = `mock_${body.status}`
    application.review_note = body.review_note || null
    state.clinicAudit.unshift({ id: `DEMO-CLINIC-AUDIT-${nextId(state)}`, action: application.status, store_id: application.store_id, actor_uid: 'local-demo-platform-admin', created_at: new Date().toISOString() })
    return { application: clone(application), is_mock: true }
  }
  if (path === '/api/team/invitations' && method === 'GET' && role === 'owner') return clone(state.invitations)
  if (path === '/api/team/invitations' && method === 'POST' && role === 'owner') {
    const email = String(body?.email || '').trim().toLocaleLowerCase()
    const permissions = body?.permissions ?? []
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid mock staff email address.')
    if (!Array.isArray(permissions)
      || permissions.some((permission) => !['inventory', 'sales'].includes(permission))
      || new Set(permissions).size !== permissions.length) {
      throw new Error('Choose valid, unique mock staff permissions.')
    }
    const invitation = {
      id: `DEMO-INVITE-${nextId(state)}`,
      email,
      permissions: clone(permissions),
      status: 'pending',
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      mock_only: true,
    }
    state.invitations.unshift(invitation)
    return clone(invitation)
  }
  const permissionsMatch = path.match(/^\/api\/team\/invitations\/([^/]+)\/permissions$/)
  if (permissionsMatch && method === 'PUT' && role === 'owner') {
    const invitation = state.invitations.find((item) => item.id === decodeURIComponent(permissionsMatch[1]))
    if (!invitation) throw new Error('The mock staff invitation was not found.')
    const permissions = body?.permissions
    if (!Array.isArray(permissions)
      || permissions.some((permission) => !['inventory', 'sales'].includes(permission))
      || new Set(permissions).size !== permissions.length) {
      throw new Error('Choose valid, unique mock staff permissions.')
    }
    invitation.permissions = clone(permissions)
    return { permissions: clone(invitation.permissions), mock_only: true }
  }
  const invitationMatch = path.match(/^\/api\/team\/invitations\/([^/]+)$/)
  if (invitationMatch && method === 'DELETE' && role === 'owner') {
    const invitationId = decodeURIComponent(invitationMatch[1])
    if (!state.invitations.some((item) => item.id === invitationId)) {
      throw new Error('The mock staff invitation was not found.')
    }
    state.invitations = state.invitations.filter((item) => item.id !== invitationId)
    return { deleted: true, mock_only: true }
  }
  const staffMatch = path.match(/^\/api\/team\/staff\/([^/]+)$/)
  if (staffMatch && method === 'DELETE' && role === 'owner') {
    const acceptedBy = decodeURIComponent(staffMatch[1])
    if (!state.invitations.some((item) => item.accepted_by === acceptedBy)) {
      throw new Error('The mock staff account was not found.')
    }
    state.invitations = state.invitations.filter((item) => item.accepted_by !== acceptedBy)
    return { deleted: true, mock_only: true }
  }
  if (method === 'POST' && url.pathname === '/api/synthetic/p1/evaluate') {
    const rule = body?.rule
    const payload = body?.payload || {}
    let outcome = 'ALLOW'
    let reasonCodes = []
    if (rule === 'schedule' && ['X', 'NDPS'].includes(String(payload.schedule || '').trim().toUpperCase())) {
      outcome = 'BLOCK'
      reasonCodes = ['prohibited_schedule']
    } else if (rule === 'prescription' && payload.prescription_status !== 'reviewed') {
      outcome = payload.prescription_status === 'submitted' ? 'REQUIRE' : 'BLOCK'
      reasonCodes = payload.prescription_status === 'submitted' ? ['pharmacist_review'] : ['prescription_missing_or_invalid']
    } else if (rule === 'remaining_quantity' && Number(payload.requested) > Number(payload.prescribed_quantity) - Number(payload.previously_dispensed || 0)) {
      outcome = 'BLOCK'
      reasonCodes = ['quantity_exceeds_remaining_rx']
    } else if (rule === 'mrp' && Number(payload.price_paise) > Number(payload.mrp_paise)) {
      outcome = 'BLOCK'
      reasonCodes = ['price_exceeds_mrp']
    }
    return { rule, outcome, reason_codes: reasonCodes, mock_only: true }
  }
  if (method === 'POST' && url.pathname === '/api/synthetic/p1/governance/evaluate') {
    const rule = body?.rule
    const payload = body?.payload || {}
    let outcome = 'ALLOW'
    let reasonCodes = []
    if (rule === 'latest_consent' && !payload.events?.some((event) => event.granted === true)) {
      outcome = 'BLOCK'
      reasonCodes = ['consent_missing_or_withdrawn']
    } else if (rule === 'guardian_consent' && payload.is_minor && (!payload.guardian_verified || !payload.consent_granted)) {
      outcome = 'BLOCK'
      reasonCodes = ['guardian_authorization_missing']
    } else if (rule === 'payment_credentials') {
      outcome = ['card_number', 'cvv', 'upi_pin', 'otp', 'password', 'secret', 'private_key'].some((key) => Object.hasOwn(payload, key)) ? 'BLOCK' : 'ALLOW'
      reasonCodes = outcome === 'BLOCK' ? ['payment_credentials_forbidden'] : []
    }
    return { rule, outcome, reason_codes: reasonCodes, mock_only: true }
  }
  if (method === 'POST' && url.pathname === '/api/synthetic/p2/evaluate') {
    const rule = body?.rule
    const payload = body?.payload || {}
    let outcome = 'ALLOW'
    let reasonCodes = []
    if (rule === 'substitution' && (payload.candidate_strength !== payload.strength || payload.narrow_therapeutic_index)) {
      outcome = payload.narrow_therapeutic_index ? 'BLOCK' : 'REQUIRE'
      reasonCodes = [payload.narrow_therapeutic_index ? 'nti_requires_external_review' : 'exact_comparison_or_pharmacist_signoff']
    } else if (rule === 'urgent_order' && !payload.pharmacist_available) {
      outcome = 'REQUIRE'
      reasonCodes = ['urgent_pharmacist_queue']
    } else if (rule === 'cold_chain' && (!payload.temperature_evidence_present || payload.excursion_reported)) {
      outcome = 'BLOCK'
      reasonCodes = ['cold_chain_evidence_missing_or_excursion']
    }
    return { rule, outcome, reason_codes: reasonCodes, mock_only: true }
  }
  if (method === 'POST' && url.pathname === '/api/synthetic/p3/evaluate') {
    const rule = body?.rule
    const payload = body?.payload || {}
    let outcome = 'ALLOW'
    let reasonCodes = []
    if (rule === 'abha_consent' && (!payload.purpose_consent || !payload.abha_sandbox)) {
      outcome = 'BLOCK'
      reasonCodes = ['abha_consent_or_sandbox_missing']
    } else if (rule === 'partner_distribution' && (!payload.contract_approved || !payload.sandbox_only)) {
      outcome = 'BLOCK'
      reasonCodes = ['partner_contract_or_sandbox_missing']
    } else if (rule === 'model_governance' && (!payload.kill_switch_enabled || !payload.human_override_present)) {
      outcome = 'BLOCK'
      reasonCodes = ['kill_switch_or_human_override_missing']
    }
    return { rule, outcome, reason_codes: reasonCodes, mock_only: true }
  }
  throw new Error(`This endpoint is not implemented in the local mock demo: ${method} ${path}`)
}

export async function handleLocalDemoRequest(path, { method = 'GET', body, role, responseType = 'json' } = {}) {
  if (['POST', 'PUT', 'PATCH'].includes(method) && !(typeof Blob !== 'undefined' && body instanceof Blob) && !body) {
    throw new Error('Local mock request is missing its body.')
  }
  const url = new URL(path, window.location.origin)
  if (url.pathname === '/api/demo/reset' && method === 'POST') {
    window.localStorage.removeItem(storageKey)
    await clearPhotos()
    await clearMedicineImages()
    return { reset: true }
  }
  const state = readState()
  const result = await responseFor(method, url, body, state, role)
  if (method !== 'GET') writeState(state)
  if (responseType === 'blob') {
    if (!(result instanceof Blob)) throw new Error('The local mock did not return an image blob.')
    return result
  }
  return result === undefined ? null : clone(result)
}
