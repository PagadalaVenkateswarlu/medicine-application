import { getDevAuthRole } from './devAuth'

export function isLocalDemoEnabled() {
  return import.meta.env.VITE_DEMO_BUILD === 'true'
}

export function isLocalDemoBuild() {
  return isLocalDemoEnabled()
}

export function isLocalDemoMode() {
  const role = getDevAuthRole()
  return isLocalDemoBuild()
    && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'
    && ['owner', 'staff', 'customer', 'platform_admin'].includes(role)
}
