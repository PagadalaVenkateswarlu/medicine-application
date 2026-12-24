import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('feedback modal exposes exact submission category codes', async () => {
  const modal = await readFile(new URL('../components/feedback/FeedbackModal.jsx', import.meta.url), 'utf8')
  for (const code of ['medicine_info', 'stock_accuracy', 'feature_idea', 'ui_accessibility', 'safety_concern']) {
    assert.match(modal, new RegExp(code))
  }
})

test('admin triage UI supports all MFA workflow statuses', async () => {
  const panel = await readFile(new URL('../components/admin/AdminFeedbackTriagePanel.jsx', import.meta.url), 'utf8')
  for (const status of ['new', 'reviewed', 'planned', 'resolved', 'dismissed']) {
    assert.match(panel, new RegExp(status))
  }
  assert.match(panel, /\/api\/admin\/feedback/)
})

test('feedback migration grants MFA-gated admin select and update', async () => {
  const migration = await readFile(new URL('../../backend/migrations/versions/20261230_0040_community_feedback.py', import.meta.url), 'utf8')
  assert.match(migration, /FORCE ROW LEVEL SECURITY/)
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE/)
  assert.match(migration, /app\.user_role/)
  assert.match(migration, /app\.mfa_verified/)
  assert.match(migration, /triage_status/)
  assert.match(migration, /dismissed/)
})
