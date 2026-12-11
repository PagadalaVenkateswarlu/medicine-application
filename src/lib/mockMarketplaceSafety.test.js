import assert from 'node:assert/strict'
import test from 'node:test'
import {
  evaluateMockOrderLine,
  evaluateMockMarketplaceScenario,
  getMockMarketplaceScenarios,
  mockMarketplaceProviders,
  runMockMarketplaceAcceptanceSuite,
} from './mockMarketplaceSafety.js'

test('mock marketplace acceptance suite returns expected fail-closed outcomes', () => {
  const results = runMockMarketplaceAcceptanceSuite()

  assert.equal(results.length, 6)
  assert.ok(results.every((result) => result.passed && result.mockOnly))
  assert.deepEqual(
    results.filter((result) => result.decision === 'blocked').map((result) => result.reason),
    [
      'verified_prescription_required',
      'quantity_exceeds_prescribed_amount',
      'prescription_expired',
      'prohibited_schedule',
    ],
  )
  assert.equal(results.find((result) => result.scenarioId === 'clinical_flag_requires_review').decision, 'pharmacist_review')
  assert.equal(results.find((result) => result.scenarioId === 'non_prescription_request').decision, 'request_only')
})

test('mock marketplace runner rejects unknown scenario identifiers', () => {
  assert.throws(() => evaluateMockMarketplaceScenario('real-product-check'), RangeError)
})

test('mock order line blocks invalid Rx states and quantity and routes flags to a pharmacist', () => {
  const base = {
    schedule: 'H1',
    prescriptionStatus: 'verified',
    patientMatch: true,
    prescribedQuantity: 2,
    requestedQuantity: 1,
  }

  assert.equal(evaluateMockOrderLine({ ...base, prescriptionStatus: 'missing' }).reason, 'verified_prescription_required')
  assert.equal(evaluateMockOrderLine({ ...base, prescriptionStatus: 'expired' }).reason, 'prescription_expired')
  assert.equal(evaluateMockOrderLine({ ...base, prescriptionStatus: 'reused' }).reason, 'prescription_already_used')
  assert.equal(evaluateMockOrderLine({ ...base, patientMatch: false }).reason, 'prescription_patient_mismatch')
  assert.equal(evaluateMockOrderLine({ ...base, requestedQuantity: 3 }).reason, 'quantity_exceeds_prescribed_amount')
  assert.equal(evaluateMockOrderLine({ ...base, requestedQuantity: 0 }).reason, 'invalid_quantity')
  assert.equal(evaluateMockOrderLine({ ...base, schedule: 'NDPS' }).reason, 'prohibited_schedule')
  assert.equal(evaluateMockOrderLine({ ...base, availableQuantity: 0 }).reason, 'insufficient_mock_stock')
  assert.equal(evaluateMockOrderLine({ ...base, safetyFlags: ['interaction'] }).decision, 'pharmacist_review')
  assert.equal(evaluateMockOrderLine({ ...base, schedule: 'OTC', prescriptionStatus: 'not_required' }).decision, 'request_only')
})

test('mock fixtures expose only clearly labeled synthetic provider names', () => {
  assert.ok(mockMarketplaceProviders.length >= 8)
  assert.ok(mockMarketplaceProviders.every(([, provider]) => provider.startsWith('DEMO ONLY')))
  assert.ok(getMockMarketplaceScenarios().every((scenario) => scenario.expected))
})
