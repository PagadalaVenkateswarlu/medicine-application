import { lazy, Suspense } from 'react'
import './DevLabRoutes.css'

const ReadinessLab = lazy(() => import('./ProviderMockWorkspace').then((module) => ({
  default: module.ReadinessDevLab,
})))
const AiLab = lazy(() => import('./AIMockWorkbench'))
const ExpiryTracker = lazy(() => import('./MedicineShareLab'))
const MarketplaceDemo = lazy(() => import('./MarketplacePrototype'))

const labs = [
  { path: '/dev-lab/readiness', label: 'Readiness', Component: ReadinessLab },
  { path: '/dev-lab/ai', label: 'AI lab', Component: AiLab },
  { path: '/dev-lab/expiry', label: 'Expiry tracker', Component: ExpiryTracker },
  { path: '/dev-lab/marketplace', label: 'Marketplace demo', Component: MarketplaceDemo },
]

export default function DevLabRoutes() {
  if (import.meta.env.VITE_DEMO_BUILD !== 'true') {
    return <main className="dev-lab-page"><h1>Demo labs are unavailable</h1></main>
  }

  const lab = labs.find(({ path }) => path === window.location.pathname)
  const LabComponent = lab?.Component

  return <main className="dev-lab-page">
    <header className="dev-lab-header">
      <div>
        <p>LOCAL SYNTHETIC WORKSPACE</p>
        <h1>{lab?.label || 'Development labs'}</h1>
      </div>
      <a href="/store">Return to workspace</a>
    </header>
    <nav className="dev-lab-navigation" aria-label="Development labs">
      {labs.map(({ path, label }) => <a
        key={path}
        href={path}
        aria-current={lab?.path === path ? 'page' : undefined}
      >{label}</a>)}
    </nav>
    {LabComponent
      ? <Suspense fallback={<p role="status">Loading lab…</p>}><LabComponent /></Suspense>
      : <p>Select a lab from the navigation.</p>}
  </main>
}
