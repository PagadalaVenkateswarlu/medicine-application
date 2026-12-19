export const devAuthChangeEvent = 'vm-dev-auth-change'
export const devAuthEnabled = false
export const getDevAuthRole = () => null
export const getDevAuthToken = () => null
export const getDevAuthUser = () => null
export const isDevAuthUser = () => false
export const startDevAuthSession = () => {
  throw new Error('Development authentication is unavailable in production builds.')
}
export const clearDevAuthSession = () => {}

export async function handleLocalDemoRequest() {
  throw new Error('Local demo data is unavailable in production builds.')
}

export const localDemoWorkspace = Object.freeze({})
export const localDemoPrivacy = Object.freeze({})
export const localDemoMedicalReports = Object.freeze([])
export const localDemoPrescriptionScans = Object.freeze([])
export const localDemoFeatures = Object.freeze({})
export const localDemoFamilyProfiles = Object.freeze([])
export const localDemoProviderNames = Object.freeze({})
export const localDemoReadinessChecks = Object.freeze([])
export const localDemoProviderWorkflows = Object.freeze([])
export const localDemoStorefrontSettings = Object.freeze({})
export const localDemoMedicineCabinet = Object.freeze([])
export const localDemoShareRecipients = Object.freeze([])
export const localDemoDisposalPoints = Object.freeze([])
export const localDemoKnowledgeSources = Object.freeze([])
export const localDemoPublicCatalog = Object.freeze([])

export const demoImagingCategories = Object.freeze([])
export const demoConditionCategories = Object.freeze([])
export const demoDiagnosticListings = Object.freeze({})
