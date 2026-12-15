import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('customer dashboard uses one compact tab set and keeps mobile safe-area layout', async () => {
  const [shell, shellCss, navigation, navigationCss, storefront] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
    readFile(new URL('../components/BottomNav.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
  ])
  assert.equal((navigation.match(/href: '\/awareness'/g) || []).length, 2)
  assert.equal((navigation.match(/<a key=\{id\} href=\{href\}/g) || []).length, 1)
  assert.match(storefront, /<ConsumerRouteTabs \/>/)
  assert.match(shell, /window\.Capacitor\?\.isNativePlatform/)
  assert.match(shell, /aria-pressed=\{theme === 'dark'\}/)
  assert.match(storefront, /storefront-header-back/)
  assert.match(storefront, /storefront-scroll-ribbon/)
  assert.match(shellCss, /app-language-selector/)
  assert.match(shellCss, /env\(safe-area-inset-bottom\)/)
  assert.match(shellCss, /overflow: hidden/)
  assert.match(navigationCss, /storefront-destination-nav :is\(button, a\)/)
  assert.match(navigationCss, /storefront-route-nav/)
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
