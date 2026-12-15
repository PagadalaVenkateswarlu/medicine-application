import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './index.css'
import { LocaleProvider } from './lib/localization'
import App from './App.jsx'
import { CustomerStorefront } from './Storefront.jsx'
import PageScrollProgress from './PageScrollProgress.jsx'
import './VisualPolish.css'
import { AccessibilityProvider } from './context/AccessibilityContext'
import { AppShell, ToastProvider } from './components/ui'
import UnifiedAppShell, { resolveAppShellVariant } from './components/layout/AppShell'
import MedicineAwarenessHub from './pages/MedicineAwarenessHub'
import HealthHubDashboard from './pages/HealthHubDashboard'
import PlatformAdmin from './PlatformAdmin'
import ProviderMockWorkspace from './ProviderMockWorkspace'
import { getDevAuthUser } from './lib/devAuth'
import './components/ui/ui.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'

const devUser = getDevAuthUser()
const shellRole = devUser?.devRole === 'platform_admin'
  ? 'platform_admin'
  : devUser?.devRole === 'staff'
    ? 'store_staff'
    : devUser?.devRole === 'owner'
      ? 'store_owner'
      : ''

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

registerSW({ immediate: true })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AccessibilityProvider>
        <LocaleProvider>
          <AppShell>
          <ToastProvider>
            <PageScrollProgress />
            <UnifiedAppShell
              variant={resolveAppShellVariant(shellRole)}
              hideConsumerHeader={
                ['/shop', '/orders', '/account'].includes(window.location.pathname)
                || window.location.pathname.startsWith('/store')
              }
              showDevSandbox={import.meta.env.VITE_APP_ENV !== 'production'}
              sandboxContent={<ProviderMockWorkspace audience="store" />}
            >
              {window.location.pathname === '/awareness'
                ? <MedicineAwarenessHub />
                : window.location.pathname === '/health-hub' || window.location.pathname === '/cabinet'
                ? <HealthHubDashboard />
                : window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')
                ? <PlatformAdmin />
                : window.location.pathname === '/store' || window.location.pathname.startsWith('/store/')
                ? <App />
                : ['/shop', '/orders', '/cabinet', '/account'].includes(window.location.pathname)
                ? <CustomerStorefront />
                : <App />}
            </UnifiedAppShell>
          </ToastProvider>
          </AppShell>
        </LocaleProvider>
      </AccessibilityProvider>
    </QueryClientProvider>
  </StrictMode>,
)
