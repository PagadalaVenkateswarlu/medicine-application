export function isLocalDemoEnabled() {
  return import.meta.env.VITE_DEMO_BUILD === 'true'
}

export function isLocalDemoBuild() {
  return isLocalDemoEnabled()
}

export function isLocalDemoMode() {
  return isLocalDemoEnabled()
    && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
    && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'
}
