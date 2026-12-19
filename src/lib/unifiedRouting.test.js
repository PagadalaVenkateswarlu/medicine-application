import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import {
  ensureAppHistoryRoot,
  getCommandCenterTab,
  getUrlTab,
  goBackInApp,
  isConsumerRoot,
  pushAppView,
} from '../utils/platformNavigation.js'

test('main route wiring preserves storefront and dashboard workflow routes', async () => {
  const [main, routes, shell, app] = await Promise.all([
    readFile(new URL('../main.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../ApplicationRoutes.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(routes, /MedicineAwarenessHub/)
  assert.match(routes, /HealthHubDashboard/)
  assert.match(routes, /PlatformAdmin/)
  assert.match(routes, /VITE_DEMO_BUILD === 'true'/)
  assert.match(routes, /pathname\.startsWith\('\/dev-lab'\)/)
  assert.match(routes, /import\('\.\/DevLabRoutes'\)/)
  assert.doesNotMatch(routes, /sandboxContent|showDevSandbox/)
  assert.doesNotMatch(app, /ProviderMockWorkspace/)
  assert.match(routes, /\/store/)
  assert.match(routes, /\/admin/)
  assert.match(shell, /resolveAppShellVariant\(role/)
  assert.match(shell, /store_owner/)
  assert.match(shell, /store_staff/)
  assert.match(shell, /platform_admin/)
  assert.match(main, /ApplicationRoutes/)
  assert.match(routes, /addEventListener\('popstate', syncPathname\)/)
})

test('authenticated destinations are route-gated and sign out to the customer sign-in route', async () => {
  const [main, routes] = await Promise.all([
    readFile(new URL('../main.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../ApplicationRoutes.jsx', import.meta.url), 'utf8'),
  ])
  for (const route of ['/orders', '/health-hub', '/cabinet', '/command-center', '/admin', '/dev-lab']) {
    assert.ok(routes.includes(`'${route}'`))
  }
  assert.match(routes, /isProtectedPath\(pathname\)\s*\?\s*<RequireAuth>/)
  assert.match(routes, /window\.location\.replace\('\/account#customer-account'\)/)
  assert.match(routes, /emailVerified === true/)
  assert.match(routes, /user\.phoneNumber/)
  assert.doesNotMatch(main, /<AppShell>/)
})

test('command center links serialize the five ordered workspace tab URLs', () => {
  const history = installBrowserHistory('https://medicine.test/command-center?tab=pos')
  const tabs = [
    ['pos', 'Overview'],
    ['orders', 'Online orders'],
    ['inventory', 'Inventory'],
    ['compliance', 'Compliance'],
    ['analytics', 'Analytics'],
  ]
  try {
    for (const [tab, page] of tabs) {
      history.browser.history.replaceState({}, '', `/command-center?tab=${tab}`)
      assert.equal(getUrlTab(), page)
      assert.equal(getCommandCenterTab(page), tab)
    }
  } finally {
    history.restore()
  }
})

test('command center primary tabs omit the internal workspace parameter', () => {
  const history = installBrowserHistory('https://medicine.test/store')
  try {
    pushAppView({
      tab: 'Overview',
      workspace: 'orders',
      route: '/command-center',
      searchParams: { tab: 'pos', workspace: null },
    })
    assert.equal(history.browser.location.pathname, '/command-center')
    assert.equal(history.browser.location.search, '?tab=pos')
    assert.equal(history.browser.history.state.workspace, 'orders')
  } finally {
    history.restore()
  }
})

function installBrowserHistory(href, initialState = null, { referrer = '', previousHref = null } = {}) {
  const entries = previousHref
    ? [
      { url: new URL(previousHref), state: { appView: true, appRoot: true } },
      { url: new URL(href), state: initialState },
    ]
    : [{ url: new URL(href), state: initialState }]
  let index = entries.length - 1
  const listeners = new Map()
  const dispatchEvent = (event) => {
    for (const listener of listeners.get(event.type) || []) listener(event)
    return true
  }
  const location = {
    get href() { return entries[index].url.href },
    get origin() { return entries[index].url.origin },
    get pathname() { return entries[index].url.pathname },
    get search() { return entries[index].url.search },
    get hash() { return entries[index].url.hash },
  }
  const browser = {
    location,
    dispatchEvent,
    addEventListener(type, listener) {
      const callbacks = listeners.get(type) || new Set()
      callbacks.add(listener)
      listeners.set(type, callbacks)
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener)
    },
    history: {
      get length() { return entries.length },
      get state() { return entries[index].state },
      pushState(state, _title, href) {
        entries.splice(index + 1)
        entries.push({ url: new URL(href, location.href), state })
        index += 1
      },
      replaceState(state, _title, href) {
        entries[index] = { url: new URL(href, location.href), state }
      },
      back() {
        if (index === 0) return
        index -= 1
        dispatchEvent(new PopStateEvent('popstate'))
      },
    },
  }
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const previousPopStateEvent = Object.getOwnPropertyDescriptor(globalThis, 'PopStateEvent')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { referrer } })
  Object.defineProperty(globalThis, 'PopStateEvent', {
    configurable: true,
    value: class PopStateEvent {
      constructor(type) { this.type = type }
    },
  })

  return {
    browser,
    entries,
    get index() { return index },
    restore() {
      if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
      else delete globalThis.window
      if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument)
      else delete globalThis.document
      if (previousPopStateEvent) Object.defineProperty(globalThis, 'PopStateEvent', previousPopStateEvent)
      else delete globalThis.PopStateEvent
    },
  }
}

test('consumer deep links get an in-app root and back stays at that root', () => {
  const history = installBrowserHistory('https://medicine.test/health-hub?tab=refill', { router: 'existing' })
  try {
    assert.equal(ensureAppHistoryRoot(), true)
    assert.equal(history.entries.length, 2)
    assert.equal(history.entries[0].url.pathname, '/shop')
    assert.equal(history.entries[0].state.appRoot, true)

    history.browser.history.back()
    assert.equal(history.index, 0)
    assert.equal(history.browser.location.pathname, '/shop')
    assert.equal(goBackInApp(), 'root')
    assert.equal(history.index, 0)
  } finally {
    history.restore()
  }
})

test('storefront subpages are not treated as home and receive an in-app root on direct entry', () => {
  const history = installBrowserHistory('https://medicine.test/shop?page=pharmacies')
  try {
    assert.equal(isConsumerRoot(), false)
    assert.equal(ensureAppHistoryRoot(), true)
    assert.equal(history.entries.length, 2)
    assert.equal(history.entries[0].url.pathname, '/shop')
    assert.equal(history.entries[1].url.searchParams.get('page'), 'pharmacies')
  } finally {
    history.restore()
  }
})

test('in-app Back returns to the preceding page instead of forcing the storefront home', () => {
  const history = installBrowserHistory('https://medicine.test/shop', { appView: true, appRoot: true })
  try {
    pushAppView({ tab: 'requests', workspace: null, route: '/orders' })
    assert.equal(history.browser.location.pathname, '/orders')
    assert.equal(goBackInApp(), 'back')
    assert.equal(history.browser.location.pathname, '/shop')
  } finally {
    history.restore()
  }
})

test('same-origin deep-link navigation preserves the prior page for Back', () => {
  const previousPage = 'https://medicine.test/shop?page=pharmacies'
  const history = installBrowserHistory('https://medicine.test/orders', null, {
    referrer: previousPage,
    previousHref: previousPage,
  })
  try {
    assert.equal(ensureAppHistoryRoot(), false)
    assert.equal(history.entries.length, 2)
    assert.equal(history.browser.history.state.appView, true)
    assert.equal(goBackInApp(), 'back')
    assert.equal(history.browser.location.href, previousPage)
  } finally {
    history.restore()
  }
})

test('pushing an app view clears a stale workspace and notifies route listeners', () => {
  const history = installBrowserHistory('https://medicine.test/shop?workspace=awareness', { appView: true })
  let popstateCount = 0
  history.browser.addEventListener('popstate', () => { popstateCount += 1 })
  try {
    pushAppView({ tab: 'home', workspace: null, searchParams: { staging: '1' } })
    const url = new URL(history.browser.location.href)
    assert.equal(url.searchParams.has('workspace'), false)
    assert.equal(url.searchParams.get('staging'), '1')
    assert.equal(history.browser.history.state.workspace, null)
    assert.equal(popstateCount, 1)
  } finally {
    history.restore()
  }
})
