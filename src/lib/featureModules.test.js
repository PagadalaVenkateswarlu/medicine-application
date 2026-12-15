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
  const [page, css, main] = await Promise.all([
    readFile(new URL('../pages/HealthHubDashboard.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../pages/HealthHubDashboard.css', import.meta.url), 'utf8'),
    readFile(new URL('../main.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(page, /Medicine Cabinet/)
  assert.match(page, /SOS Card & Caregivers/)
  assert.match(page, /Labs & Vitals/)
  assert.match(page, /AI & DPDP Privacy/)
  assert.match(page, /SlideOverDrawer/)
  assert.match(page, /112/)
  assert.match(page, /108/)
  assert.match(page, /Run erasure dry run/)
  assert.match(page, /childrenSlots/)
  assert.match(page, /Scan Strip \/ Batch/)
  assert.match(page, /AI care chat consent/)
  assert.match(page, /Cabinet photo consent/)
  assert.match(main, /HealthHubDashboard/)
  assert.match(css, /repeat\(4, minmax/)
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
