import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './index.css'
import { LocaleProvider } from './lib/localization'
import './VisualPolish.css'
import { AccessibilityProvider } from './context/AccessibilityContext'
import { AppShell, ToastProvider } from './components/ui'
import ApplicationRoutes from './ApplicationRoutes.jsx'
import { getDevAuthUser } from './lib/devAuth'
import './components/ui/ui.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'
import { Capacitor } from '@capacitor/core'
import { App as CapacitorApp } from '@capacitor/app'
import { ensureAppHistoryRoot, goBackInApp } from './utils/platformNavigation'
import {
  applyPaletteToDocument,
  applyThemeToDocument,
  getInitialTheme,
} from './lib/themePreference'
import './styles/visual-consistency.css'

// On a full page load the initial document entry has no history state. If the app
// booted on a deep consumer URL, insert an in-app root entry beneath it so Back
// always resolves inside the app instead of handing the user back to a previous site.
ensureAppHistoryRoot()
applyThemeToDocument(getInitialTheme())
applyPaletteToDocument(window.localStorage.getItem('vm-palette') || 'sage')

// Native Android hardware back: stay inside the app and never eject the user to a
// previous site. On web the `backButton` event is not emitted (inert), so this is
// safe to run in every environment; the listener replaces the default back behavior,
// so it must always perform in-app navigation (or exitApp).
if (Capacitor.isNativePlatform()) {
  const backHandler = () => goBackInApp({ fallback: '/shop' })
  CapacitorApp.addListener('backButton', backHandler).then(({ remove }) => {
    window.addEventListener('beforeunload', remove)
  })
}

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
            <ApplicationRoutes shellRole={shellRole} />
          </ToastProvider>
          </AppShell>
        </LocaleProvider>
      </AccessibilityProvider>
    </QueryClientProvider>
  </StrictMode>,
)
