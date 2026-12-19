import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('medicine awareness guide keeps pack literacy and exact-match safeguards', async () => {
  const page = await readFile(new URL('../pages/MedicineAwarenessHub.jsx', import.meta.url), 'utf8')
  assert.match(page, /Generic salt & strength/)
  assert.match(page, /Schedule H \/ H1 \/ X warnings/)
  assert.match(page, /Batch No\. & expiry/)
  assert.match(page, /Storage temperature symbols/)
  assert.match(page, /ReadAloudButton/)
  assert.match(page, /api\/catalog\/generic-alternatives/)
  assert.match(page, /Not a substitution recommendation/)
  assert.match(page, /No reviewed label is selected/)
})

test('health hub uses four task-oriented sub-tabs', async () => {
  const storefront = await readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8')
  const dashboard = await readFile(new URL('../pages/HealthHubDashboard.jsx', import.meta.url), 'utf8')
  const doseTimeline = await readFile(new URL('../components/DoseTimelineCard.jsx', import.meta.url), 'utf8')
  assert.match(storefront, /Cabinet & Reminders/)
  assert.match(storefront, /Caregiver & Offline SOS/)
  assert.match(storefront, /Labs & Vitals/)
  assert.match(storefront, /AI Care & Consents/)
  assert.match(dashboard, /Daily Doses & Voice Log/)
  assert.match(dashboard, /Lab Ranges & Rx Vault/)
  assert.match(dashboard, /Family & Emergency SOS/)
  assert.match(dashboard, /Privacy & Consents/)
  assert.match(dashboard, /api\/customer\/audit/)
  assert.match(doseTimeline, /VoiceInputButton/)
  assert.match(doseTimeline, /Confirm taken/)
  assert.match(doseTimeline, /api\/customer\/reminders/)
})
