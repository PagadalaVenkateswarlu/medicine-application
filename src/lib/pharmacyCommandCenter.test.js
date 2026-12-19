import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('pharmacy command center exposes four KPIs, workflow steps, chart, and go-live wizard', async () => {
  const [page, css] = await Promise.all([
    readFile(new URL('../pages/PharmacyCommandCenter.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../pages/PharmacyCommandCenter.css', import.meta.url), 'utf8'),
  ])

  assert.match(page, /Pending customer requests/)
  assert.match(page, /Near-expiry stock/)
  assert.match(page, /Out of stock SKUs/)
  assert.match(page, /H1 \/ compliance flags/)
  assert.match(page, /Order review steps/)
  assert.match(page, /Request received/)
  assert.match(page, /Last 7 days/)
  assert.match(page, /Batch expiries in the next 7 days/)
  assert.match(page, /3 steps to get your store ready/)
  assert.match(page, /Confirm DL &amp; GSTIN/)
  assert.match(page, /Pin your shop map/)
  assert.match(page, /Add your first batches/)
  assert.match(page, /Counter POS \(F2\)/)
  assert.match(page, /Live Orders/)
  assert.match(page, /Batch & FEFO Inventory/)
  assert.match(page, /Compliance & GST/)
  assert.match(page, /Decision BI & System Health/)
  assert.match(page, /Counter Sale \(OTC\)/)
  assert.match(page, /Pharmacist approve & prepare bill/)
  assert.match(page, /Simulate review & issue mock bill/)
  assert.match(page, /Decline request/)
  assert.match(page, /bill_lines: billLines/)
  assert.match(css, /repeat\(4, minmax/)
})
