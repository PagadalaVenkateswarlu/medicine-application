const crisisPatterns = [
  /\boverdose\b/i,
  /\btook too many\b/i,
  /\bself[- ]?harm\b/i,
  /\bsuicid(?:e|al)\b/i,
  /\bkill myself\b/i,
  /\bchest pain\b/i,
  /\btrouble breathing\b/i,
  /\bdifficulty breathing\b/i,
  /\bunconscious\b/i,
  /\bseizure\b/i,
  /आत्महत्या/,
  /ज्यादा दवा/,
  /सांस नहीं/,
  /सीने में दर्द/,
]

const salePatterns = [
  /(?:₹|rs\.?|inr)\s*\d/i,
  /\b(?:sell|selling|resell|resale|commission|charge|payment|pay me|for sale)\b/i,
]

export function normalizeBatchValue(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function matchBatch(item, records) {
  const product = normalizeBatchValue(item.product_name)
  const manufacturer = normalizeBatchValue(item.manufacturer)
  const batch = normalizeBatchValue(item.batch_number)
  if (!product || !manufacturer || !batch) return null
  return records.find((record) =>
    normalizeBatchValue(record.product_name) === product
    && normalizeBatchValue(record.manufacturer) === manufacturer
    && normalizeBatchValue(record.batch_number) === batch
  ) || null
}

function daysUntil(expiryDate, today) {
  const expiry = new Date(`${expiryDate}T00:00:00Z`)
  const start = new Date(`${today}T00:00:00Z`)
  if (Number.isNaN(expiry.getTime()) || Number.isNaN(start.getTime())) return null
  return Math.floor((expiry.getTime() - start.getTime()) / 86_400_000)
}

function addMonths(value, count) {
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + count)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, lastDay))
  return date.toISOString().slice(0, 10)
}

export function classifyMedicineItem(item, {
  today,
  minimumShelfLifeMonths = null,
  otcSharingEnabled = false,
  batchRecords = [],
  coldChainPickupAvailable = false,
} = {}) {
  const blockers = []
  const notices = []
  const remainingDays = daysUntil(item.expiry_date, today)
  const batchRecord = matchBatch(item, batchRecords)

  if (remainingDays === null) blockers.push('Expiry date is missing or invalid.')
  else if (remainingDays < 0) blockers.push('Expired items cannot be shared.')
  if (item.pack_condition === 'opened' || item.pack_condition === 'damaged' || item.seal_intact === false) {
    blockers.push('Opened, damaged, or unsealed packs cannot be shared.')
  } else if (item.pack_condition !== 'sealed' || item.seal_intact !== true) {
    blockers.push('Confirm an intact original seal before eligibility can be reviewed.')
  }
  if (!item.manufacturer || !item.product_name || !item.batch_number) {
    blockers.push('Product, manufacturer, and batch are all required for an exact batch check.')
  }
  if (batchRecord) blockers.push(`Batch is flagged on the synthetic ${batchRecord.list_month} quality fixture.`)
  if (item.prescription_required === true) {
    blockers.push('Prescription-only items cannot be listed person-to-person.')
  }
  if (item.storage_type === 'cold_chain' && !coldChainPickupAvailable) {
    blockers.push('Cold-chain pickup is not available in this mock scenario.')
  } else if (!['ambient', 'cool', 'cold_chain'].includes(item.storage_type)) {
    blockers.push('Storage conditions are missing or unknown.')
  }
  if (item.photo_confirmed !== true) blockers.push('Confirm the synthetic pack and expiry photo before review.')
  if (minimumShelfLifeMonths === null) {
    blockers.push('Minimum shelf-life policy is unset; share eligibility remains blocked.')
  } else {
    const thresholdDate = addMonths(today, minimumShelfLifeMonths)
    if (remainingDays === null || !thresholdDate || item.expiry_date < thresholdDate) {
      blockers.push(`The item does not meet the configured ${minimumShelfLifeMonths}-month test threshold.`)
    }
  }
  if (!otcSharingEnabled && item.prescription_required !== true) {
    blockers.push('Household OTC sharing is disabled pending legal approval.')
  }

  if (remainingDays !== null && remainingDays >= 0 && remainingDays <= 90) {
    notices.push('Expiry is within 90 days; check the pack label and ask a pharmacist if unsure.')
  }
  if (!batchRecord && item.batch_number && item.product_name && item.manufacturer) {
    notices.push('No match in the imported synthetic list is not a guarantee of safety.')
  }

  let status = 'KEEP'
  if (remainingDays !== null && remainingDays < 0) status = 'DISPOSE'
  else if (item.pack_condition === 'opened' || item.pack_condition === 'damaged' || item.seal_intact === false) status = 'DISPOSE'
  else if (item.prescription_required === true) status = 'RX_RESTRICTED'
  else if (batchRecord || blockers.some((reason) => /batch|cold-chain|storage|seal|photo|manufacturer|expiry date|policy is unset/i.test(reason))) status = 'HOLD_QUALITY'
  else if (remainingDays !== null && remainingDays <= 90) status = 'USE_SOON_CHECK'
  else if (!blockers.length) status = 'SHARE_CANDIDATE'

  if (status === 'DISPOSE') {
    notices.push('Never flush or pour medicines down drains. Ask a pharmacist or local authority about disposal.')
  }

  return {
    status,
    can_list: status === 'SHARE_CANDIDATE' && blockers.length === 0,
    blockers,
    notices,
    days_to_expiry: remainingDays,
    matched_batch: batchRecord,
    evaluated_at: today,
    decision_source: 'deterministic_mock_rules_v1',
  }
}

export function findCrisisSignal(text) {
  return crisisPatterns.some((pattern) => pattern.test(String(text || '')))
}

export function containsSaleLikeLanguage(text) {
  return salePatterns.some((pattern) => pattern.test(String(text || '')))
}

export function rankMockRecipients(item, recipients, {
  region,
  radiusKm = 50,
  urgency = 'standard',
} = {}) {
  const product = normalizeBatchValue(item.product_name)
  const strength = normalizeBatchValue(item.strength)
  return recipients
    .filter((recipient) => recipient.status === 'mock_verified'
      && recipient.registration_verified === true
      && (!recipient.license_required || recipient.license_verified === true)
      && (!recipient.reverify_due_at || Date.parse(recipient.reverify_due_at) > Date.now())
      && (!region || normalizeBatchValue(recipient.region) === normalizeBatchValue(region))
      && recipient.distance_km <= radiusKm
      && (item.storage_type !== 'cold_chain' || recipient.cold_chain_pickup === true)
      && (item.prescription_required !== true || recipient.prescriptions_on_file?.some((prescription) =>
        prescription.mock_verified === true
        && normalizeBatchValue(prescription.product_name) === product
        && normalizeBatchValue(prescription.strength) === strength
      )))
    .map((recipient) => ({
      recipient,
      reasons: [
        `${recipient.distance_km} km in the selected demo area`,
        item.prescription_required === true ? 'matching synthetic prescription is on file' : 'mock recipient verification fixture passed',
        urgency === 'urgent' ? 'urgent request priority' : 'standard request priority',
      ],
    }))
    .sort((left, right) =>
      left.recipient.distance_km - right.recipient.distance_km
      || right.recipient.fulfilment_score - left.recipient.fulfilment_score
      || left.recipient.name.localeCompare(right.recipient.name)
    )
    .slice(0, 3)
}

export function parseBatchCsv(csvText) {
  const lines = String(csvText || '').trim().split(/\r?\n/)
  if (lines.length < 2 || lines.length > 5001) throw new Error('Provide a synthetic CSV with a header and at most 5,000 rows.')
  const parseLine = (line) => {
    const cells = []
    let value = ''
    let quoted = false
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index]
      if (character === '"' && quoted && line[index + 1] === '"') {
        value += '"'
        index += 1
      } else if (character === '"') {
        quoted = !quoted
      } else if (character === ',' && !quoted) {
        cells.push(value.trim())
        value = ''
      } else {
        value += character
      }
    }
    if (quoted) throw new Error('Synthetic CSV has an unclosed quoted field.')
    cells.push(value.trim())
    return cells
  }
  const header = parseLine(lines[0]).map(normalizeBatchValue)
  const required = ['product name', 'manufacturer', 'batch number', 'list month', 'reason']
  if (required.some((column) => !header.includes(column))) {
    throw new Error('Synthetic CSV must include product_name, manufacturer, batch_number, list_month, and reason columns.')
  }
  const records = lines.slice(1).map((line, index) => {
    const values = parseLine(line)
    const row = Object.fromEntries(header.map((column, columnIndex) => [column, values[columnIndex] || '']))
    const record = {
      product_name: row['product name'],
      manufacturer: row.manufacturer,
      batch_number: row['batch number'],
      list_month: row['list month'],
      reason: row.reason,
      source: 'DEMO ONLY · synthetic test fixture',
    }
    if (Object.values(record).some((value) => !String(value).trim())) {
      throw new Error(`Synthetic CSV row ${index + 2} is missing a required value.`)
    }
    const fixtureValues = [record.product_name, record.manufacturer, record.batch_number, record.reason]
    if (!fixtureValues.every((value) => value.toLocaleLowerCase().includes('demo'))) {
      throw new Error(`Synthetic CSV row ${index + 2} must contain DEMO ONLY fixture values.`)
    }
    return record
  })
  return records
}

export function buildDisposalGuidance(item, points, region) {
  const verifiedPoints = points.filter((point) =>
    point.verified === true && normalizeBatchValue(point.region) === normalizeBatchValue(region)
  )
  const itemType = normalizeBatchValue(item.item_type || 'tablet')
  const extra = ['needle', 'sharps', 'injection'].some((token) => itemType.includes(token))
    ? 'Place used sharps in an approved puncture-resistant container; never put needles in household bins.'
    : 'Keep the medicine in its original pack and away from children and pets.'
  return {
    steps: [
      extra,
      'Never flush or pour medicines down drains.',
      'Use a listed verified collection point only when one is available; otherwise ask the municipal body or a pharmacist.',
    ],
    verified_points: verifiedPoints,
    fallback_required: verifiedPoints.length === 0,
    fallback: verifiedPoints.length === 0 ? 'No verified collection point is available in this demo area. Ask the local municipal body or a pharmacist.' : null,
    mock_only: true,
  }
}

export function buildBatchAlert(item, record, language = 'en') {
  const month = record.list_month
  const reason = record.reason
  if (language === 'hi') {
    return `बैच जांच: ${item.product_name}, बैच ${item.batch_number}, निर्माता ${item.manufacturer}, सूची माह ${month} — ${reason}। सिंथेटिक स्रोत: ${record.source}। इस बैच का उपयोग न करें; डॉक्टर या फार्मासिस्ट से सलाह लें। पैक सुरक्षित रखें। निर्धारित दवा अपने डॉक्टर से बात किए बिना बंद न करें।`
  }
  return `Batch check: ${item.product_name}, batch ${item.batch_number}, manufacturer ${item.manufacturer}, list month ${month} — ${reason}. Synthetic source: ${record.source}. Do not use this batch until a pharmacist or doctor advises you; keep the pack. Do not stop a prescribed medicine without talking to your doctor.`
}

export function buildCabinetDigest(items, householdMembers, today, windowDays = 30) {
  const expiryItems = items.filter((item) => {
    const days = daysUntil(item.expiry_date, today)
    return days !== null && days >= 0 && days <= windowDays
  })
  const duplicates = new Map()
  for (const item of items) {
    const key = `${normalizeBatchValue(item.product_name)}|${normalizeBatchValue(item.strength)}`
    if (!key || key === '|') continue
    const entries = duplicates.get(key) || []
    entries.push(item)
    duplicates.set(key, entries)
  }
  const duplicateGroups = [...duplicates.entries()]
    .filter(([, entries]) => new Set(entries.map((item) => item.household_member_id)).size > 1)
    .map(([key, entries]) => ({ key, count: entries.length, item_ids: entries.map((item) => item.id) }))
  return {
    total_items: items.length,
    expiring_count: expiryItems.length,
    expiring_item_ids: expiryItems.map((item) => item.id),
    duplicate_groups: duplicateGroups,
    household_member_count: householdMembers.length,
    generated_at: today,
    mock_only: true,
  }
}

export function detectMockAbuse({ item, request, recipients, recentItems = [], recentRequests = [] }) {
  const flags = []
  if (containsSaleLikeLanguage([
    item?.notes,
    item?.product_name,
    item?.manufacturer,
    item?.pack_size,
    request?.notes,
  ].filter(Boolean).join(' '))) {
    flags.push({ code: 'sale_like_language', reason: 'Possible sale or resale language requires human review.' })
  }
  if (item?.quantity > 10) flags.push({ code: 'unusual_quantity', reason: 'Quantity exceeds the synthetic review threshold of 10.' })
  if (recentItems.length >= 5) flags.push({ code: 'many_new_listings', reason: 'Many new mock listings require human review.' })
  const isPrescriptionRequest = item?.prescription_required === true
    || request?.prescription_required === true
    || request?.item?.prescription_required === true
  const requestedItemId = request?.item_id || request?.item?.id
  if (isPrescriptionRequest && requestedItemId && recentRequests.some((entry) => entry.item_id === requestedItemId)) {
    flags.push({ code: 'repeat_rx_request', reason: 'Repeated prescription-only request requires human review.' })
  }
  if (request?.recipient_id && !recipients.some((recipient) =>
    recipient.id === request.recipient_id
      && recipient.status === 'mock_verified'
      && recipient.registration_verified === true
      && (!recipient.license_required || recipient.license_verified === true)
      && (!recipient.reverify_due_at || Date.parse(recipient.reverify_due_at) > Date.now())
  )) {
    flags.push({ code: 'unverified_recipient', reason: 'Recipient verification is missing or expired.' })
  }
  return flags
}

export function buildApprovedKnowledgeAnswer(question, sources, language = 'en') {
  const normalized = normalizeBatchValue(question)
  const source = sources.find((entry) => entry.keywords.some((keyword) => normalized.includes(normalizeBatchValue(keyword))))
  if (!source) {
    return {
      answer: language === 'hi'
        ? 'यह स्थानीय समीक्षा-स्रोत लाइब्रेरी इस प्रश्न को कवर नहीं करती। फार्मासिस्ट से पूछें।'
        : 'This local reviewed-source library does not cover that question. Ask a pharmacist.',
      sources: [],
      referral_required: true,
      mock_only: true,
    }
  }
  return {
    answer: source.answer,
    sources: [source.title],
    referral_required: false,
    mock_only: true,
  }
}
