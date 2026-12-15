import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('main route wiring preserves storefront and adds unified routes', async () => {
  const [main, shell] = await Promise.all([
    readFile(new URL('../main.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(main, /MedicineAwarenessHub/)
  assert.match(main, /HealthHubDashboard/)
  assert.match(main, /PlatformAdmin/)
  assert.match(main, /ProviderMockWorkspace/)
  assert.match(main, /showDevSandbox/)
  assert.match(main, /\/store/)
  assert.match(main, /\/admin/)
  assert.match(shell, /resolveAppShellVariant\(role/)
  assert.match(shell, /store_owner/)
  assert.match(shell, /store_staff/)
  assert.match(shell, /platform_admin/)
})
