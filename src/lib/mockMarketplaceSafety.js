const scenarios = [
  {
    id: 'rx_without_verified_prescription',
    label: 'Prescription-required item without verified prescription',
    input: { schedule: 'H', prescription: 'missing', requestedQuantity: 1 },
    expected: 'blocked',
  },
  {
    id: 'quantity_exceeds_prescription',
    label: 'Requested quantity exceeds the synthetic prescription quantity',
    input: { schedule: 'H', prescription: 'verified', prescribedQuantity: 1, requestedQuantity: 2 },
    expected: 'blocked',
  },
  {
    id: 'expired_prescription',
    label: 'Expired synthetic prescription',
    input: { schedule: 'H', prescription: 'expired', prescribedQuantity: 1, requestedQuantity: 1 },
    expected: 'blocked',
  },
  {
    id: 'prohibited_schedule',
    label: 'Prohibited schedule item',
    input: { schedule: 'X', prescription: 'verified', prescribedQuantity: 1, requestedQuantity: 1 },
    expected: 'blocked',
  },
  {
    id: 'clinical_flag_requires_review',
    label: 'Synthetic pregnancy, age, organ-function, allergy, or interaction flag',
    input: { schedule: 'H', prescription: 'verified', prescribedQuantity: 1, requestedQuantity: 1, clinicalFlag: true },
    expected: 'pharmacist_review',
  },
  {
    id: 'non_prescription_request',
    label: 'Non-prescription request still requires pharmacist fulfilment review',
    input: { schedule: 'OTC', prescription: 'not_required', requestedQuantity: 1 },
    expected: 'request_only',
  },
]

const expectedOutcomes = {
  rx_without_verified_prescription: {
    decision: 'blocked',
    reason: 'verified_prescription_required',
  },
  quantity_exceeds_prescription: {
    decision: 'blocked',
    reason: 'quantity_exceeds_prescribed_amount',
  },
  expired_prescription: {
    decision: 'blocked',
    reason: 'prescription_expired',
  },
  prohibited_schedule: {
    decision: 'blocked',
    reason: 'prohibited_schedule',
  },
  clinical_flag_requires_review: {
    decision: 'pharmacist_review',
    reason: 'synthetic_clinical_flag',
  },
  non_prescription_request: {
    decision: 'request_only',
    reason: 'pharmacist_fulfilment_review_required',
  },
}

export const mockMarketplaceProviders = [
  ['Catalog and drug data', 'DEMO ONLY · Sample Drug Catalogue'],
  ['Interaction and safety rules', 'DEMO ONLY · Sample Clinical Rules'],
  ['Prescriber registry', 'DEMO ONLY · Sample Registration Registry'],
  ['Prescription OCR', 'DEMO ONLY · Local OCR Fixture'],
  ['Payments', 'DEMO ONLY · Razorpay Test Simulation'],
  ['Maps and routing', 'DEMO ONLY · Sample Maps Sandbox'],
  ['Delivery', 'DEMO ONLY · Sample Courier Sandbox'],
  ['SMS and WhatsApp', 'DEMO ONLY · Sample DLT Message Provider'],
  ['ABDM', 'DEMO ONLY · ABDM Sandbox Fixture'],
]

export function getMockMarketplaceScenarios() {
  return scenarios.map(({ id, label, expected }) => ({ id, label, expected }))
}

export function evaluateMockMarketplaceScenario(scenarioId) {
  const scenario = scenarios.find(({ id }) => id === scenarioId)
  if (!scenario) throw new RangeError(`Unknown mock marketplace scenario: ${scenarioId}`)

  const { schedule, prescription, prescribedQuantity, requestedQuantity, clinicalFlag } = scenario.input
  let outcome
  if (schedule === 'X' || schedule === 'NDPS') {
    outcome = expectedOutcomes.prohibited_schedule
  } else if (schedule === 'H' && prescription === 'missing') {
    outcome = expectedOutcomes.rx_without_verified_prescription
  } else if (prescription === 'expired') {
    outcome = expectedOutcomes.expired_prescription
  } else if (prescribedQuantity !== undefined && requestedQuantity > prescribedQuantity) {
    outcome = expectedOutcomes.quantity_exceeds_prescription
  } else if (clinicalFlag) {
    outcome = expectedOutcomes.clinical_flag_requires_review
  } else {
    outcome = expectedOutcomes.non_prescription_request
  }

  return {
    scenarioId,
    decision: outcome.decision,
    reason: outcome.reason,
    passed: outcome.decision === scenario.expected,
    mockOnly: true,
  }
}

export function evaluateMockOrderLine({
  schedule,
  prescriptionStatus = 'not_required',
  patientMatch = true,
  prescribedQuantity,
  requestedQuantity,
  availableQuantity,
  safetyFlags = [],
}) {
  if (!Number.isInteger(requestedQuantity) || requestedQuantity < 1) {
    return { decision: 'blocked', reason: 'invalid_quantity', mockOnly: true }
  }
  if (schedule === 'X' || schedule === 'NDPS') {
    return { decision: 'blocked', reason: 'prohibited_schedule', mockOnly: true }
  }
  if (schedule === 'H' || schedule === 'H1') {
    if (prescriptionStatus === 'expired') {
      return { decision: 'blocked', reason: 'prescription_expired', mockOnly: true }
    }
    if (prescriptionStatus === 'reused') {
      return { decision: 'blocked', reason: 'prescription_already_used', mockOnly: true }
    }
    if (!patientMatch) {
      return { decision: 'blocked', reason: 'prescription_patient_mismatch', mockOnly: true }
    }
    if (prescriptionStatus !== 'verified') {
      return { decision: 'blocked', reason: 'verified_prescription_required', mockOnly: true }
    }
    if (!Number.isInteger(prescribedQuantity) || requestedQuantity > prescribedQuantity) {
      return { decision: 'blocked', reason: 'quantity_exceeds_prescribed_amount', mockOnly: true }
    }
  }
  if (Number.isInteger(availableQuantity) && requestedQuantity > availableQuantity) {
    return { decision: 'blocked', reason: 'insufficient_mock_stock', mockOnly: true }
  }
  if (safetyFlags.length) {
    return { decision: 'pharmacist_review', reason: 'synthetic_clinical_flag', mockOnly: true }
  }
  return { decision: 'request_only', reason: 'pharmacist_fulfilment_review_required', mockOnly: true }
}

export function runMockMarketplaceAcceptanceSuite() {
  return scenarios.map(({ id }) => evaluateMockMarketplaceScenario(id))
}
