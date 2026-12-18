import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('pharmacy command center exposes four KPIs and two compact work views', async () => {
  const [page, css] = await Promise.all([
    readFile(new URL('../pages/PharmacyCommandCenter.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../pages/PharmacyCommandCenter.css', import.meta.url), 'utf8'),
  ])

  assert.match(page, /Pending customer requests/)
  assert.match(page, /Near-expiry stock/)
  assert.match(page, /Out of stock SKUs/)
  assert.match(page, /H1 \/ compliance flags/)
  assert.match(page, /Order & Rx Inbox/)
  assert.match(page, /FEFO & Stock Alerts/)
  assert.match(page, /Counter Sale \(OTC\)/)
  assert.match(page, /Pharmacist approve & prepare bill/)
  assert.match(page, /Simulate review & issue mock bill/)
  assert.match(page, /Decline request/)
  assert.match(page, /bill_lines: billLines/)
  assert.match(css, /repeat\(4, minmax/)
})
