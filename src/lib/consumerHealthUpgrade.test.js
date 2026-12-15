import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('medicine awareness hub has strip zones and exact-match parity guardrails', async () => {
  const page = await readFile(new URL('../pages/MedicineAwarenessHub.jsx', import.meta.url), 'utf8')
  assert.match(page, /Generic salt & strength/)
  assert.match(page, /Schedule H \/ H1 \/ X warnings/)
  assert.match(page, /Batch No\. & expiry/)
  assert.match(page, /Storage temperature symbols/)
  assert.match(page, /speechSynthesis/)
  assert.match(page, /api\/catalog\/generic-alternatives/)
  assert.match(page, /Not a substitution recommendation/)
})

test('health hub uses four task-oriented sub-tabs', async () => {
  const storefront = await readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8')
  assert.match(storefront, /Cabinet & Reminders/)
  assert.match(storefront, /Caregiver & Offline SOS/)
  assert.match(storefront, /Labs & Vitals/)
  assert.match(storefront, /AI Care & Consents/)
})
