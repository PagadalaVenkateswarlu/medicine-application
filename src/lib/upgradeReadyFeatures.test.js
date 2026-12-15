import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('global command bar supports Cmd/Ctrl K and slash', async () => {
  const page = await readFile(new URL('../components/GlobalCommandBar.jsx', import.meta.url), 'utf8')
  assert.match(page, /metaKey/)
  assert.match(page, /ctrlKey/)
  assert.match(page, /event\.key === '\/'/)
  assert.match(page, /Call emergency 112/)
})

test('awareness literacy includes myth/fact and safe disposal modules', async () => {
  const page = await readFile(new URL('../pages/MedicineAwarenessHub.jsx', import.meta.url), 'utf8')
  assert.match(page, /Health Literacy & Safe Disposal/)
  assert.match(page, /antibiotics/)
  assert.match(page, /self-medication/)
  assert.match(page, /Safe Disposal|safe disposal/)
  assert.match(page, /Health Literacy & Safe Disposal/)
})

test('upgrade-ready stack includes TanStack, Zod, and PWA Workbox', async () => {
  const [packageJson, main, vite] = await Promise.all([
    readFile(new URL('../../package.json', import.meta.url), 'utf8'),
    readFile(new URL('../main.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../vite.config.js', import.meta.url), 'utf8'),
  ])
  assert.match(packageJson, /@tanstack\/react-query/)
  assert.match(packageJson, /zod/)
  assert.match(packageJson, /vite-plugin-pwa/)
  assert.match(main, /QueryClientProvider/)
  assert.match(main, /registerSW/)
  assert.match(vite, /VitePWA/)
})
