import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('medicine awareness hub wires exact parity and speech output', async () => {
  const page = await readFile(new URL('../pages/MedicineAwarenessHub.jsx', import.meta.url), 'utf8')
  assert.match(page, /speechSynthesis/)
  assert.match(page, /\/api\/catalog\/generic-alternatives/)
  assert.match(page, /generic-alternatives\?q=/)
  assert.match(page, /Interactive Strip Decoder/)
  assert.match(page, /Exact Generic & Price Parity/)
  assert.match(page, /Not a substitution recommendation/)
  assert.match(page, /Batch No\. & expiry/)
})

test('Health Hub dashboard uses four tabs and emergency SOS drawer', async () => {
  const [page, css, routes] = await Promise.all([
    readFile(new URL('../pages/HealthHubDashboard.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../pages/HealthHubDashboard.css', import.meta.url), 'utf8'),
    readFile(new URL('../ApplicationRoutes.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(page, /Cabinet & Schedule/)
  assert.match(page, /Prescriptions & Labs/)
  assert.match(page, /Caregivers & SOS/)
  assert.match(page, /Privacy & Consent/)
  assert.match(page, /health-hub-card-grid/)
  assert.match(page, /SlideOverDrawer/)
  assert.match(page, /112/)
  assert.match(page, /108/)
  assert.match(page, /Run erasure dry run/)
  assert.match(page, /childrenSlots/)
  assert.match(page, /Scan Strip \/ Batch/)
  assert.match(page, /AI care chat consent/)
  assert.match(page, /Cabinet photo consent/)
  assert.match(routes, /HealthHubDashboard/)
  assert.match(css, /repeat\(4, minmax/)
  assert.match(css, /repeat\(3, minmax/)
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\)/)
  const caregiver = await readFile(new URL('../components/CaregiverAndSosPanel.jsx', import.meta.url), 'utf8')
  const caregiverCss = await readFile(new URL('../components/CaregiverAndSosPanel.css', import.meta.url), 'utf8')
  assert.match(caregiver, /caregiver-family-card-footer/)
  assert.match(caregiverCss, /repeat\(3, minmax\(0, 1fr\)\)/)
  assert.match(caregiverCss, /height: 40px; min-height: 40px/)
})

test('owner analytics combines four KPI cards with order, forecast, ERP, and compliance tabs', async () => {
  const [workspace, forecast, compliance, operations, app, shell, css] = await Promise.all([
    readFile(new URL('../components/OwnerAnalyticsWorkspace.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/StoreDemandForecast.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/StoreComplianceAudit.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/StoreOperationsWorkbench.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/OwnerAnalyticsWorkspace.css', import.meta.url), 'utf8'),
  ])
  for (const label of ['Live Orders', 'Demand Forecast', 'ERP Sync', 'H1 & Expiry']) {
    assert.match(workspace, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
  assert.equal([...workspace.matchAll(/<StatCard\b/g)].length, 4)
  assert.match(workspace, /<ModernSubTabs/)
  assert.match(workspace, /<StorefrontAdmin/)
  assert.match(forecast, /\/api\/store\/analytics\/demand-forecast/)
  assert.match(workspace, /<StoreDemandForecast/)
  assert.match(workspace, /<StoreOperationsWorkbench/)
  assert.match(workspace, /<StoreComplianceAudit/)
  assert.match(app, /<OwnerAnalyticsWorkspace/)
  assert.match(app, /active === 'Analytics' \|\| active === 'Compliance'/)
  assert.match(app, /initialTab=\{active === 'Compliance' \? 'compliance' : 'orders'\}/)
  assert.match(shell, /label: 'Compliance', page: 'Compliance'/)
  assert.match(shell, /label: 'Analytics', page: 'Analytics'/)
  assert.match(compliance, /owner-analytics-action-footer/)
  assert.match(operations, /owner-analytics-action-footer/)
  assert.match(css, /repeat\(4, minmax\(0, 1fr\)\)/)
  assert.match(css, /justify-content: flex-end/)
  assert.match(css, /height: 40px/)
})

test('customer feature workbenches have category-specific accessible headings', async () => {
  const component = await readFile(new URL('../components/CustomerFeatureWorkbench.jsx', import.meta.url), 'utf8')
  assert.match(component, /AI & care coordination/)
  assert.match(component, /Privacy & account controls/)
  assert.match(component, /customer-workbench-title-\$\{tabGroup\}/)
  assert.match(component, /aria-labelledby=\{sectionId\}/)
})

test('pharmacy command center keeps the two operational work views', async () => {
  const page = await readFile(new URL('../pages/PharmacyCommandCenter.jsx', import.meta.url), 'utf8')
  assert.match(page, /Pending customer requests/)
  assert.match(page, /Near-expiry stock/)
  assert.match(page, /Out of stock SKUs/)
  assert.match(page, /H1 \/ compliance flags/)
  assert.match(page, /Order & Rx Inbox/)
  assert.match(page, /FEFO & Stock Alerts/)
  assert.match(page, /SlideOverDrawer/)
  assert.match(page, /Pharmacist approve & prepare bill/)
  assert.match(page, /Manual bill preparation/)
})
