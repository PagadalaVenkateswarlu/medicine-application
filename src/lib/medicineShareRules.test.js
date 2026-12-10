import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildApprovedKnowledgeAnswer,
  buildDisposalGuidance,
  classifyMedicineItem,
  detectMockAbuse,
  findCrisisSignal,
  parseBatchCsv,
  rankMockRecipients,
} from './medicineShareRules.js'

const item = {
  product_name: 'DEMO ONLY Paracetamol',
  manufacturer: 'DEMO ONLY Example Labs',
  batch_number: 'DEMO ONLY B-100',
  expiry_date: '2027-12-31',
  pack_condition: 'sealed',
  seal_intact: true,
  prescription_required: false,
  storage_type: 'ambient',
  photo_confirmed: true,
}

test('share eligibility stays blocked until shelf-life policy and OTC sharing are enabled', () => {
  const defaultAssessment = classifyMedicineItem(item, { today: '2026-12-31' })
  assert.equal(defaultAssessment.can_list, false)
  assert.ok(defaultAssessment.blockers.some((blocker) => blocker.includes('policy is unset')))

  const enabledAssessment = classifyMedicineItem(item, {
    today: '2026-12-31',
    minimumShelfLifeMonths: 6,
    otcSharingEnabled: true,
  })
  assert.equal(enabledAssessment.can_list, true)
  assert.equal(enabledAssessment.status, 'SHARE_CANDIDATE')
})

test('prescription medicine and recalled exact batches remain blocked', () => {
  const prescriptionAssessment = classifyMedicineItem(
    { ...item, prescription_required: true },
    { today: '2026-12-31', minimumShelfLifeMonths: 6, otcSharingEnabled: true },
  )
  assert.equal(prescriptionAssessment.can_list, false)
  assert.equal(prescriptionAssessment.status, 'RX_RESTRICTED')

  const batchAssessment = classifyMedicineItem(item, {
    today: '2026-12-31',
    minimumShelfLifeMonths: 6,
    otcSharingEnabled: true,
    batchRecords: [{
      product_name: item.product_name,
      manufacturer: item.manufacturer,
      batch_number: item.batch_number,
      list_month: '2026-11',
      reason: 'DEMO ONLY quality test',
    }],
  })
  assert.equal(batchAssessment.can_list, false)
  assert.equal(batchAssessment.status, 'HOLD_QUALITY')
})

test('mock recipient matching requires verified matching prescription for Rx items', () => {
  const rxItem = { ...item, prescription_required: true, strength: '500 mg' }
  const recipients = [
    {
      id: 'mismatch',
      name: 'Wrong match',
      status: 'mock_verified',
      registration_verified: true,
      license_required: true,
      license_verified: true,
      region: 'DEMO NORTH',
      distance_km: 4,
      fulfilment_score: 9,
      prescriptions_on_file: [{ mock_verified: true, product_name: rxItem.product_name, strength: '250 mg' }],
    },
    {
      id: 'match',
      name: 'Matching fixture',
      status: 'mock_verified',
      registration_verified: true,
      license_required: true,
      license_verified: true,
      region: 'DEMO NORTH',
      distance_km: 8,
      fulfilment_score: 7,
      prescriptions_on_file: [{ mock_verified: true, product_name: rxItem.product_name, strength: '500 mg' }],
    },
  ]
  const ranked = rankMockRecipients(rxItem, recipients, { region: 'DEMO NORTH' })
  assert.deepEqual(ranked.map(({ recipient }) => recipient.id), ['match'])
})

test('batch CSV accepts synthetic month fields without treating them as product data', () => {
  const records = parseBatchCsv([
    'product_name,manufacturer,batch_number,list_month,reason',
    'DEMO ONLY Medicine,DEMO ONLY Maker,DEMO ONLY Batch-2,2026-11,DEMO ONLY review',
  ].join('\n'))
  assert.equal(records[0].list_month, '2026-11')
  assert.throws(() => parseBatchCsv([
    'product_name,manufacturer,batch_number,list_month,reason',
    'Medicine,Maker,Batch-2,2026-11,quality review',
  ].join('\n')), /DEMO ONLY/)
})

test('disposal fallback and knowledge helper do not present medical advice', () => {
  const guidance = buildDisposalGuidance({ item_type: 'tablet' }, [], 'DEMO NORTH')
  assert.equal(guidance.fallback_required, true)
  assert.ok(guidance.steps.some((step) => step === 'Never flush or pour medicines down drains.'))
  assert.match(guidance.fallback, /municipal body or a pharmacist/)

  assert.equal(findCrisisSignal('I took too many pills'), true)
  const answer = buildApprovedKnowledgeAnswer('Can I take a different medicine?', [])
  assert.equal(answer.referral_required, true)
  assert.deepEqual(answer.sources, [])
  assert.match(buildApprovedKnowledgeAnswer('मैं दवा कैसे लूं?', [], 'hi').answer, /फार्मासिस्ट/)
})

test('sale-like labels and unusual quantities are sent to human review', () => {
  const flags = detectMockAbuse({
    item: { ...item, product_name: 'DEMO ONLY Sample medicine for sale', quantity: 12 },
  })
  assert.deepEqual(flags.map((flag) => flag.code), ['sale_like_language', 'unusual_quantity'])
})
