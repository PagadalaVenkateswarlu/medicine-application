import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('responsive shells cover mobile, tablet, and desktop widths', async () => {
  const [appCss, shellCss, storefrontCss] = await Promise.all([
    readFile(new URL('../App.css', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
  ])
  assert.match(appCss, /@media \(max-width: 620px\)/)
  assert.match(appCss, /@media \(max-width: 900px\)/)
  assert.match(appCss, /@media \(max-width: 1180px\)/)
  assert.match(shellCss, /@media \(max-width: 700px\)/)
  assert.doesNotMatch(storefrontCss, /\.storefront-page input:not\(\[type="checkbox"\]\),/)
})

test('text scaling and high contrast expose the required accessibility states', async () => {
  const [context, tokens] = await Promise.all([
    readFile(new URL('../context/AccessibilityContext.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../styles/tokens.css', import.meta.url), 'utf8'),
  ])
  assert.match(context, /Math\.min\(200, Math\.max\(80/)
  assert.match(context, /dataset\.contrast = 'high'/)
  assert.match(context, /--user-font-scale/)
  assert.match(tokens, /calc\(16px \* var\(--user-font-scale\)\)/)
  assert.match(tokens, /\[data-contrast="high"\]/)
})
