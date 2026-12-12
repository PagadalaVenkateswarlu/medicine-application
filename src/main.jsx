import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { LocaleProvider } from './lib/localization'
import App from './App.jsx'
import { CustomerStorefront } from './Storefront.jsx'
import PageScrollProgress from './PageScrollProgress.jsx'
import './VisualPolish.css'
import { AccessibilityProvider } from './context/AccessibilityContext'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AccessibilityProvider>
      <LocaleProvider>
        <PageScrollProgress />
        {window.location.pathname === '/shop' || window.location.pathname === '/health-hub'
          ? <CustomerStorefront />
          : <App />}
      </LocaleProvider>
    </AccessibilityProvider>
  </StrictMode>,
)
