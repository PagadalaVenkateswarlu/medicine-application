import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('dashboard primitives expose compact tabs, KPI cards, and a max-width inspection drawer', async () => {
  const [tabs, primitives, statusBadge, css, drawer] = await Promise.all([
    readFile(new URL('../components/ui/ModernSubTabs.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/ui/DashboardPrimitives.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/ui/StatusBadge.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/ui/ui.css', import.meta.url), 'utf8'),
    readFile(new URL('../components/ui/SurfaceDialog.jsx', import.meta.url), 'utf8'),
  ])

  assert.match(css, /height: 36px/)
  assert.match(tabs, /tabIndex/)
  assert.match(tabs, /tab\.count/)
  assert.match(primitives, /as ModernSubTabs/)
  assert.match(primitives, /export function StatCard/)
  assert.match(primitives, /as StatusBadge/)
  assert.match(primitives, /as SkeletonCard/)
  assert.match(primitives, /tabular-nums/)
  assert.match(statusBadge, /VERIFIED:/)
  assert.match(statusBadge, /RX_REQUIRED:/)
  assert.match(statusBadge, /RECALL_ALERT:/)
  assert.match(statusBadge, /LOW_STOCK:/)
  assert.match(primitives, /KpiStatCard/)
  assert.match(primitives, /EmptyStatePanel/)
  assert.match(css, /ui-kpi-card/)
  assert.match(css, /height: 100%;/)
  assert.match(css, /ui-empty-state-panel/)
  assert.match(css, /width: min\(100vw, 640px\)/)
  assert.match(drawer, /placement = 'right'/)
})
