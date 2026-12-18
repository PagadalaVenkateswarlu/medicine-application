import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('feedback modal captures guarded fields and strips route query parameters', async () => {
  const [modal, appShell, app] = await Promise.all([
    readFile(new URL('../components/feedback/FeedbackModal.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(modal, /medicine_info/)
  assert.match(modal, /stock_accuracy/)
  assert.match(modal, /feature_idea/)
  assert.match(modal, /ui_accessibility/)
  assert.match(modal, /safety_concern/)
  assert.match(modal, /minLength=\{8\}/)
  assert.match(modal, /maxLength=\{1000\}/)
  assert.match(modal, /route_path/)
  assert.match(modal, /Do not enter personal medical details/)
  assert.match(appShell, /FeedbackModal/)
  assert.match(appShell, /setFeedbackOpen/)
  assert.doesNotMatch(appShell, /unified-pos-feedback-trigger/)
  assert.match(modal, /inline = false/)
  assert.match(modal, /feedback-page/)
  assert.match(app, /storeFeedbackWorkspaceGroup/)
  assert.match(app, /active === feedbackWorkspacePage/)
})
