import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('consumer shell rule-of-four and mobile safe-area layout are explicit', async () => {
  const [shell, css] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
  ])
  assert.equal((shell.match(/href: '\/(?:shop|awareness|health-hub|orders)'/g) || []).length, 4)
  assert.match(shell, /window\.Capacitor\?\.isNativePlatform/)
  assert.match(css, /env\(safe-area-inset-bottom\)/)
  assert.match(css, /overflow: hidden/)
})

test('POS shell hides staging in production and defaults to dark mode', async () => {
  const shell = await readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8')
  assert.match(shell, /VITE_APP_ENV !== 'production'/)
  assert.match(shell, /resolvedVariant !== 'pharmacy_pos'/)
  assert.match(shell, /setTheme\('dark'\)/)
  assert.match(shell, /Staging &amp; AI Lab/)
  assert.match(shell, /onOpenFeedback/)
  assert.match(shell, /onOpenSos/)
  assert.match(shell, /showDevSandbox/)
  assert.match(shell, /sandboxContent/)
})
