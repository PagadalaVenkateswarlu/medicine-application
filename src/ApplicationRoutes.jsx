import { lazy, Suspense, useEffect, useState } from 'react'
import { onAuthStateChanged } from '@firebase/auth'
import { devAuthChangeEvent, getDevAuthUser, isDevAuthUser } from './lib/devAuth'
import { identityPlatformAuth } from './lib/identityPlatform'
import PageScrollProgress from './PageScrollProgress.jsx'
import UnifiedAppShell, { resolveAppShellVariant } from './components/layout/AppShell'

const App = lazy(() => import('./App.jsx'))
const CustomerStorefront = lazy(() => import('./Storefront.jsx').then((module) => ({
  default: module.CustomerStorefront,
})))
const MedicineAwarenessHub = lazy(() => import('./pages/MedicineAwarenessHub'))
const HealthHubDashboard = lazy(() => import('./pages/HealthHubDashboard'))
const PlatformAdmin = lazy(() => import('./PlatformAdmin'))
const DevLabRoutes = import.meta.env.VITE_DEMO_BUILD === 'true'
  ? lazy(() => import('./DevLabRoutes'))
  : null

const protectedPaths = ['/orders', '/health-hub', '/cabinet', '/command-center', '/admin', '/dev-lab']

function isProtectedPath(pathname) {
  return protectedPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

function isAuthenticatedUser(user) {
  return Boolean(user && (user.emailVerified === true || user.phoneNumber || isDevAuthUser(user)))
}

function RequireAuth({ children }) {
  const [authenticated, setAuthenticated] = useState(() => {
    const devUser = getDevAuthUser()
    return isAuthenticatedUser(devUser) || isAuthenticatedUser(identityPlatformAuth?.currentUser)
      ? true
      : identityPlatformAuth ? null : false
  })

  useEffect(() => {
    const devUser = getDevAuthUser()
    const syncDevUser = () => setAuthenticated(isAuthenticatedUser(getDevAuthUser() || identityPlatformAuth?.currentUser))
    window.addEventListener(devAuthChangeEvent, syncDevUser)
    const unsubscribe = devUser || !identityPlatformAuth
      ? undefined
      : onAuthStateChanged(identityPlatformAuth, (user) => {
        setAuthenticated(isAuthenticatedUser(user))
      })
    return () => {
      window.removeEventListener(devAuthChangeEvent, syncDevUser)
      unsubscribe?.()
    }
  }, [])

  useEffect(() => {
    if (authenticated === false) window.location.replace('/account#customer-account')
  }, [authenticated])

  if (authenticated === null) return <main className="app-route-loading" role="status">Checking your secure session…</main>
  if (!authenticated) return null
  return children
}

function ApplicationRouteContent({ pathname }) {
  return pathname === '/awareness'
    ? <MedicineAwarenessHub />
    : pathname === '/health-hub' || pathname === '/cabinet'
    ? <HealthHubDashboard />
    : pathname.startsWith('/dev-lab')
      ? DevLabRoutes
        ? <DevLabRoutes />
        : <main className="dev-lab-page"><h1>Demo labs are unavailable</h1></main>
    : pathname === '/admin' || pathname.startsWith('/admin/')
    ? <PlatformAdmin />
    : pathname === '/store' || pathname.startsWith('/store/') || pathname === '/command-center'
    ? <App />
    : ['/shop', '/orders', '/cabinet', '/account'].includes(pathname)
    ? <CustomerStorefront />
    : <App />
}

export default function ApplicationRoutes({ shellRole }) {
  const [pathname, setPathname] = useState(() => window.location.pathname)

  useEffect(() => {
    const syncPathname = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', syncPathname)
    return () => window.removeEventListener('popstate', syncPathname)
  }, [])

  return (
    <>
      <PageScrollProgress />
      <UnifiedAppShell
        variant={resolveAppShellVariant(shellRole)}
        hideConsumerHeader={
          ['/shop', '/orders', '/account'].includes(pathname)
          || pathname.startsWith('/store')
          || pathname.startsWith('/dev-lab')
        }
      >
        <Suspense fallback={<p className="app-route-loading" role="status" aria-live="polite">Loading page…</p>}>
          {isProtectedPath(pathname)
            ? <RequireAuth><ApplicationRouteContent pathname={pathname} /></RequireAuth>
            : <ApplicationRouteContent pathname={pathname} />}
        </Suspense>
      </UnifiedAppShell>
    </>
  )
}
