const localOnlyFlags = [
  'VITE_DEV_AUTH_BYPASS',
  'VITE_DEMO_BUILD',
  'VITE_LOCAL_DEMO_DATA',
]
const enabledValues = new Set(['1', 'true', 'yes', 'on'])
const productionFixtureMarkers = [
  'handleLocalDemoRequest',
  'localDemoWorkspace',
  'localDemoProviderWorkflows',
  'DEMO ONLY - Paracetamol 500 mg',
  'DEMO-SALE-001',
  'DEMO-REPORT-001',
  'DEMO-PAYMENT-1001',
  'DEMO-ALT-01',
  'DEMO-SESSION-001',
  'synthetic-receipt-not-written',
  'Synthetic Sample Tablets',
  'Synthetic H1 sample',
  'Synthetic near-expiry sample',
  'Synthetic example · earlier',
  'local-dev-owner-session',
  'dev-owner@local.test',
]

export function assertProductionBuildPolicy(environment) {
  const enabledFlag = localOnlyFlags.find((flag) =>
    enabledValues.has(String(environment[flag] || '').trim().toLocaleLowerCase()))
  if (enabledFlag) {
    throw new Error(`${enabledFlag} must not be enabled in a production build.`)
  }
}

export function assertProductionBundlePolicy(assets) {
  for (const asset of assets) {
    const marker = productionFixtureMarkers.find((value) => asset.content.includes(value))
    if (marker) {
      throw new Error(`Production asset ${asset.path} contains local-only fixture marker "${marker}".`)
    }
  }
}
