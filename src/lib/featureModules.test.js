import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('medicine awareness hub wires its three tabs, four-card guide, and safe scan workflows', async () => {
  const [page, scanner] = await Promise.all([
    readFile(new URL('../pages/MedicineAwarenessHub.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/VisionPillScanner.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(page, /label: 'Price &amp; Salt Compare'|label: 'Price & Salt Compare'/)
  assert.match(page, /label: '30-Sec Medicine Guide'/)
  assert.match(page, /label: 'Pill Identifier'/)
  assert.match(page, /decoder: '30-sec-guide'/)
  assert.match(page, /pushAppView/)
  assert.match(page, /addEventListener\('popstate'/)
  assert.equal([...page.matchAll(/className="awareness-bento-card/g)].length, 4)
  assert.match(page, /ReadAloudButton/)
  assert.match(page, /\/api\/catalog\/generic-alternatives/)
  assert.match(page, /generic-alternatives\?q=/)
  assert.match(page, /What it treats/)
  assert.match(page, /Daily timing visual strip/)
  assert.match(page, /Quick safety badges/)
  assert.match(page, /Side effects &amp; red flags/)
  assert.match(page, /No pharmacist-reviewed manufacturer label is available for this listing/)
  assert.match(page, /<VisionPillScanner/)
  assert.match(scanner, /Shape/)
  assert.match(scanner, /Color/)
  assert.match(scanner, /Imprint/)
  assert.match(scanner, /not medicine-identification confidence/)
  assert.match(scanner, /may be sent to a configured processing provider/)
  assert.match(page, /Not a substitution recommendation/)
  assert.match(page, /Batch No\. & expiry/)
})

test('Health Hub dashboard uses four tabs and emergency SOS drawer', async () => {
  const [page, css, routes] = await Promise.all([
    readFile(new URL('../pages/HealthHubDashboard.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../pages/HealthHubDashboard.css', import.meta.url), 'utf8'),
    readFile(new URL('../ApplicationRoutes.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(page, /Daily Doses & Voice Log/)
  assert.match(page, /Lab Ranges & Rx Vault/)
  assert.match(page, /Family & Emergency SOS/)
  assert.match(page, /Privacy & Consents/)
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
  assert.match(workspace, /sales=\{sales\}/)
  assert.match(app, /<OwnerAnalyticsWorkspace/)
  assert.match(app, /sales=\{sales\}/)
  assert.match(app, /active === 'Analytics' \|\| active === 'Compliance'/)
  assert.match(app, /initialTab=\{active === 'Compliance' \? 'compliance' : 'orders'\}/)
  assert.match(shell, /label: 'Compliance & GST', page: 'Compliance'/)
  assert.match(shell, /label: 'Store Insights', page: 'Analytics'/)
  assert.match(compliance, /owner-analytics-action-footer/)
  assert.match(compliance, /Monthly GST slab export/)
  assert.match(compliance, /Export GSTR-1 draft CSV/)
  assert.match(compliance, /INCOMPLETE_TAX_SOURCE_DATA/)
  assert.match(compliance, /Store receipt identifiers/)
  assert.match(operations, /owner-analytics-action-footer/)
  assert.match(forecast, /inventory-velocity/)
  assert.match(forecast, /supplier-invoice-ocr/)
  assert.match(css, /repeat\(4, minmax\(0, 1fr\)\)/)
  assert.match(css, /justify-content: flex-end/)
  assert.match(css, /height: 40px/)
})

test('owner command center exposes the 80mm receipt and review-only tax exports', async () => {
  const [app, appCss, compliance, forecast, backend, migration] = await Promise.all([
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.css', import.meta.url), 'utf8'),
    readFile(new URL('../components/StoreComplianceAudit.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/StoreDemandForecast.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../backend/app/api/store_compliance_audit.py', import.meta.url), 'utf8'),
    readFile(new URL('../../backend/migrations/versions/20270101_0043_sales_gst_slab.py', import.meta.url), 'utf8'),
  ])
  assert.match(app, /Print 80mm Bill/)
  assert.match(app, /QRCodeSVG/)
  assert.match(app, /gst_slab: Number\(transaction\.gstSlab\)/)
  assert.match(appCss, /size: 80mm auto/)
  assert.match(compliance, /gstr-1-draft-\$\{month\}\.csv/)
  assert.match(compliance, /INCOMPLETE_TAX_SOURCE_DATA/)
  assert.match(forecast, /Download Smart PO draft/)
  assert.match(forecast, /Scan supplier GST invoice/)
  assert.match(backend, /provider": "local_tesseract"/)
  assert.match(backend, /image_stored": False/)
  assert.match(migration, /ck_sales_gst_slab_supported/)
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
  assert.match(page, /Counter POS \(F2\)/)
  assert.match(page, /Live Orders/)
  assert.match(page, /Batch & FEFO Inventory/)
  assert.match(page, /Compliance & GST/)
  assert.match(page, /Decision BI & System Health/)
  assert.match(page, /SlideOverDrawer/)
  assert.match(page, /Pharmacist approve & prepare bill/)
  assert.match(page, /Manual bill preparation/)
})
