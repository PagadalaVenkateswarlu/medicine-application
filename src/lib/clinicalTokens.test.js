import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('clinical tokens define language-safe typography and semantic states', async () => {
  const css = await readFile(new URL('../styles/tokens.css', import.meta.url), 'utf8')
  assert.match(css, /--font-size-base/)
  assert.match(css, /--user-font-scale/)
  assert.match(css, /--font-clinical/)
  assert.match(css, /--font-sans/)
  assert.match(css, /--bg-canvas/)
  assert.match(css, /--bg-surface/)
  assert.match(css, /--text-primary/)
  assert.match(css, /--brand-primary/)
  assert.match(css, /\[data-theme="dark"\]/)
  assert.match(css, /\[data-contrast="high"\]/)
  assert.match(css, /clinical-status-safe/)
  assert.match(css, /clinical-status-caution/)
  assert.match(css, /clinical-status-emergency/)
})

test('payment UI uses neutral tiles and no third-party payment brands', async () => {
  const [component, storefrontTranslations] = await Promise.all([
    readFile(new URL('../components/PaymentMethodTiles.jsx', import.meta.url), 'utf8'),
    readFile(new URL('./storefrontUiTranslations.js', import.meta.url), 'utf8'),
  ])

  assert.match(component, /UPI \/ QR/)
  assert.match(component, /Cards/)
  assert.match(component, /Wallets/)
  assert.match(component, /Net Banking/)
  assert.match(component, /Pay at Pharmacy Counter/)
  assert.match(component, /Insurance \/ TPA Pre-Check/)
  assert.match(component, /liveGatewayEnabled/)
  assert.match(component, /!liveGatewayEnabled/)
  assert.match(component, /Bill First/)
  assert.doesNotMatch(`${component}\n${storefrontTranslations}`, /Google Pay|PhonePe|Paytm/)
})
