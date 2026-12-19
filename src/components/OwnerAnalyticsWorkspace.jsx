import { useMemo, useState } from 'react'
import { Activity, ClipboardList, RefreshCw, ShieldCheck } from 'lucide-react'
import { ModernSubTabs, StatCard } from './ui/DashboardPrimitives'
import ClinicalFlowMap from './ui/ClinicalFlowMap'
import StoreComplianceAudit from './StoreComplianceAudit'
import StoreDemandForecast from './StoreDemandForecast'
import StoreOperationsWorkbench from './StoreOperationsWorkbench'
import { StorefrontAdmin } from '../Storefront'
import './OwnerAnalyticsWorkspace.css'

const tabs = [
  { id: 'orders', label: 'Live Orders' },
  { id: 'forecast', label: 'Demand Forecast' },
  { id: 'erp', label: 'ERP Sync' },
  { id: 'compliance', label: 'H1 & Expiry' },
]

function daysUntilExpiry(value) {
  if (!value) return null
  const text = String(value).trim()
  let date = null
  if (/^\d{2}\/\d{4}$/.test(text)) {
    const [month, year] = text.split('/').map(Number)
    if (month < 1 || month > 12) return null
    date = new Date(year, month, 0)
  } else if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    date = new Date(`${text.slice(0, 10)}T23:59:59`)
  } else {
    date = new Date(text)
  }
  if (Number.isNaN(date?.getTime())) return null
  return Math.ceil((date.getTime() - Date.now()) / 86_400_000)
}

export default function OwnerAnalyticsWorkspace({ medicines = [], orders = [], sales = [], demoMode = false, initialTab = 'orders' }) {
  const [activeTab, setActiveTab] = useState(() => tabs.some((tab) => tab.id === initialTab) ? initialTab : 'orders')
  const { h1Count, expiringCount } = useMemo(() => ({
    h1Count: medicines.filter((medicine) => String(medicine.schedule || '').toUpperCase() === 'H1').length,
    expiringCount: medicines.filter((medicine) => {
      const days = daysUntilExpiry(medicine.batch_expiry_date || medicine.expiry)
      return days !== null && days >= 0 && days < 180
    }).length,
  }), [medicines])

  return (
    <main className="owner-analytics-workspace">
      <header className="owner-analytics-heading">
        <div>
          <span className="section-eyebrow">OWNER ANALYTICS &amp; COMPLIANCE</span>
          <h1>Store activity &amp; operational review.</h1>
          <p>Review customer requests, stock outlook, sync actions, and H1/expiry records.</p>
        </div>
      </header>

      <section className="owner-analytics-kpis" aria-label="Owner analytics metrics">
        <StatCard
          label="Live Orders"
          value={orders.length}
          delta={orders.length ? 'Received' : 'Clear'}
          deltaTone={orders.length ? 'caution' : 'safe'}
          caption="Customer order inbox"
          icon={ClipboardList}
          onClick={() => setActiveTab('orders')}
        />
        <StatCard
          label="Demand Forecast"
          value="7 days"
          delta="Rolling"
          deltaTone="neutral"
          caption="Stockout & refill outlook"
          icon={Activity}
          onClick={() => setActiveTab('forecast')}
        />
        <StatCard
          label="ERP Sync"
          value="Manual"
          delta="No connector"
          deltaTone="caution"
          caption="Owner-authorized stock updates"
          icon={RefreshCw}
          onClick={() => setActiveTab('erp')}
        />
        <StatCard
          label="H1 & Expiry"
          value={`${h1Count} / ${expiringCount}`}
          delta={h1Count + expiringCount ? 'Review' : 'Clear'}
          deltaTone={h1Count + expiringCount ? 'caution' : 'safe'}
          caption="H1 stock / expiring within 180 days"
          icon={ShieldCheck}
          onClick={() => setActiveTab('compliance')}
        />
      </section>

      <ModernSubTabs
        label="Owner analytics and compliance views"
        value={activeTab}
        onChange={setActiveTab}
        tabs={tabs}
      />

      <div className="owner-analytics-tab-panel">
        <ClinicalFlowMap
          context="owner"
          nodes={[
            { id: 'identity', title: 'Identity & Consent Gate', detail: 'Owner identity and request consent', status: 'passed' },
            { id: 'recalls', title: 'CDSCO Recall & Schedule X', detail: 'Recall and dispensing-rule review', status: 'passed' },
            { id: 'clinical', title: 'Renal & LASA / Interaction', detail: 'Clinical checks requiring pharmacist review', status: 'warning' },
            { id: 'pharmacist', title: 'Store Stock & Pharmacist Sign-Off', detail: 'Verified stock and final sign-off', status: 'active' },
          ]}
        />
        {activeTab === 'orders' && <StorefrontAdmin />}
        {activeTab === 'forecast' && <StoreDemandForecast />}
        {activeTab === 'erp' && <StoreOperationsWorkbench medicines={medicines} demoMode={demoMode} initialTab="erp" />}
        {activeTab === 'compliance' && <StoreComplianceAudit demoMode={demoMode} sales={sales} />}
      </div>
    </main>
  )
}
