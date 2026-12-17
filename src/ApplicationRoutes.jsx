import { lazy, Suspense, useEffect, useState } from 'react'
import PageScrollProgress from './PageScrollProgress.jsx'
import UnifiedAppShell, { resolveAppShellVariant } from './components/layout/AppShell'

const App = lazy(() => import('./App.jsx'))
const CustomerStorefront = lazy(() => import('./Storefront.jsx').then((module) => ({
  default: module.CustomerStorefront,
})))
const MedicineAwarenessHub = lazy(() => import('./pages/MedicineAwarenessHub'))
const HealthHubDashboard = lazy(() => import('./pages/HealthHubDashboard'))
const PlatformAdmin = lazy(() => import('./PlatformAdmin'))
const ProviderMockWorkspace = lazy(() => import('./ProviderMockWorkspace'))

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
        }
        showDevSandbox={import.meta.env.VITE_APP_ENV !== 'production'}
        sandboxContent={<Suspense fallback={<p role="status">Loading preview…</p>}>
          <ProviderMockWorkspace audience="store" />
        </Suspense>}
      >
        <Suspense fallback={<p className="app-route-loading" role="status" aria-live="polite">Loading page…</p>}>
          {pathname === '/awareness'
            ? <MedicineAwarenessHub />
            : pathname === '/health-hub' || pathname === '/cabinet'
            ? <HealthHubDashboard />
            : pathname === '/admin' || pathname.startsWith('/admin/')
            ? <PlatformAdmin />
            : pathname === '/store' || pathname.startsWith('/store/')
            ? <App />
            : ['/shop', '/orders', '/cabinet', '/account'].includes(pathname)
            ? <CustomerStorefront />
            : <App />}
        </Suspense>
      </UnifiedAppShell>
    </>
  )
}
