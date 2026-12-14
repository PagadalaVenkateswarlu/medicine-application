import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { LocaleProvider } from './lib/localization'
import App from './App.jsx'
import { CustomerStorefront } from './Storefront.jsx'
import PageScrollProgress from './PageScrollProgress.jsx'
import './VisualPolish.css'
import { AccessibilityProvider } from './context/AccessibilityContext'
import { AppShell, ToastProvider } from './components/ui'
import './components/ui/ui.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AccessibilityProvider>
      <LocaleProvider>
        <AppShell>
          <ToastProvider>
            <PageScrollProgress />
            {['/shop', '/orders', '/cabinet', '/health-hub', '/account'].includes(window.location.pathname)
              ? <CustomerStorefront />
              : <App />}
          </ToastProvider>
        </AppShell>
      </LocaleProvider>
    </AccessibilityProvider>
  </StrictMode>,
)
