const commandCenterTabs = new Map([
  ['pos', 'Overview'],
  ['orders', 'Online orders'],
  ['inventory', 'Inventory'],
  ['compliance', 'Compliance'],
  ['analytics', 'Analytics'],
])

const commandCenterTabByPage = new Map([
  ['Overview', 'pos'],
  ['Sales', 'pos'],
  ['Online orders', 'orders'],
  ['Inventory', 'inventory'],
  ['Compliance', 'compliance'],
  ['Analytics', 'analytics'],
])

export function isAppHistoryEntry(state) {
  return Boolean(state && typeof state === 'object' && state.appView === true)
}

export function setUrlTab(tab) {
  const url = new URL(window.location.href)
  url.searchParams.set('tab', tab)
  const current = window.history.state
  const state = current && typeof current === 'object' ? { ...current } : {}
  state.tab = tab
  window.history.replaceState(state, '', `${url.pathname}${url.search}${url.hash}`)
}

export function pushAppView({ tab, workspace, route, searchParams = {}, extra = {} }) {
  const url = new URL(window.location.href)
  if (route) url.pathname = route
  if (tab) url.searchParams.set('tab', tab)
  if (workspace) url.searchParams.set('workspace', workspace)
  else url.searchParams.delete('workspace')
  for (const [key, value] of Object.entries(searchParams)) {
    if (value === null || value === undefined) url.searchParams.delete(key)
    else url.searchParams.set(key, String(value))
  }
  window.history.pushState({ ...extra, appView: true, tab, workspace: workspace || null }, '', `${url.pathname}${url.search}${url.hash}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function replaceAppView({ tab, workspace, route, searchParams = {}, extra = {} } = {}) {
  const url = new URL(window.location.href)
  if (route) url.pathname = route
  if (tab) url.searchParams.set('tab', tab)
  else if (tab === null) url.searchParams.delete('tab')
  if (workspace) url.searchParams.set('workspace', workspace)
  else if (workspace === null) url.searchParams.delete('workspace')
  for (const [key, value] of Object.entries(searchParams)) {
    if (value === null || value === undefined) url.searchParams.delete(key)
    else url.searchParams.set(key, String(value))
  }
  const current = window.history.state
  const state = { ...(current && typeof current === 'object' ? current : {}), ...extra }
  state.appView = true
  if (tab) state.tab = tab
  else if (tab === null) delete state.tab
  if (workspace !== undefined) state.workspace = workspace
  window.history.replaceState(state, '', `${url.pathname}${url.search}${url.hash}`)
}

export function getUrlTab(fallback = 'Overview') {
  const requestedTab = new URL(window.location.href).searchParams.get('tab')
  return commandCenterTabs.get(requestedTab) || requestedTab || fallback
}

export function getCommandCenterTab(page) {
  return commandCenterTabByPage.get(page) || page
}

export function openNativeMap({ latitude, longitude, label = 'Location' }) {
  if (!(Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude)))) {
    throw new Error('Valid map coordinates are required.')
  }
  const lat = Number(latitude)
  const lng = Number(longitude)
  const encodedLabel = encodeURIComponent(label)
  const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent)
  const isAndroid = /Android/i.test(navigator.userAgent)

  if (isIOS) {
    window.location.href = `maps://?q=${encodedLabel}&ll=${lat},${lng}`
  } else if (isAndroid) {
    window.location.href = `geo:${lat},${lng}?q=${lat},${lng}(${encodedLabel})`
  } else {
    window.open(`https://www.google.com/maps/search/?api=1&query=${lat}%2C${lng}`, '_blank', 'noopener,noreferrer')
  }
}

export function openNativeShare({ title = 'MedVaidya', text = '', url = '' }) {
  if (navigator.share) {
    return navigator.share({
      title,
      text,
      ...(url ? { url } : {}),
    })
  }
  if (navigator.clipboard && url) {
    return navigator.clipboard.writeText(url)
  }
  return Promise.reject(new Error('Native sharing is unavailable on this device.'))
}

export function openClinicalDeepLink({ tab, profile, route = '/health-hub' }) {
  const allowedTabs = new Set([
    'scanner',
    'discharge',
    'polypharmacy',
    'pathways',
    'refill',
  ])
  const url = new URL(route, window.location.origin)
  if (allowedTabs.has(tab)) url.searchParams.set('tab', tab)
  if (profile) url.searchParams.set('profile', String(profile))
  window.history.pushState({ appView: true, tab: String(tab || 'health-hub'), workspace: null }, '', `${url.pathname}${url.search}${url.hash}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function navigateAppTab({ tab, route = null, workspace = null } = {}) {
  const targetRoute = route || new URL(window.location.href).pathname
  if (targetRoute !== new URL(window.location.href).pathname) {
    window.history.pushState(
      { appView: true, tab, workspace },
      '',
      `${targetRoute}${window.location.search}${window.location.hash}`,
    )
    window.dispatchEvent(new PopStateEvent('popstate'))
    return
  }
  pushAppView({ tab, workspace })
}

// Consumer routes whose in-app root is the storefront home. Deep links that
// land the app straight on a non-root URL get a root entry inserted beneath
// them (see ensureAppHistoryRoot) so Back always resolves inside the app.
export const CONSUMER_ROUTES = new Set(['/shop', '/orders', '/cabinet', '/account', '/health-hub', '/awareness'])
export const CONSUMER_ROOT = '/shop'

export function isConsumerRoot(url = new URL(window.location.href)) {
  const subpageParameters = ['tab', 'workspace', 'page', 'pharmacy', 'medicine', 'category']
  return url.pathname === CONSUMER_ROOT
    && subpageParameters.every((parameter) => !url.searchParams.has(parameter))
}

export function ensureAppHistoryRoot() {
  // If a consumer deep link has no preceding app entry, insert the app root
  // beneath it so Back returns to the marketplace instead of a different site.
  if (!CONSUMER_ROUTES.has(window.location.pathname)) return false
  if (isConsumerRoot()) return false
  if (isAppHistoryEntry(window.history.state)) return false
  const current = new URL(window.location.href)
  const referrer = typeof document !== 'undefined' && document.referrer
    ? new URL(document.referrer)
    : null

  if (referrer?.origin === window.location.origin && window.history.length > 1) {
    const state = window.history.state && typeof window.history.state === 'object'
      ? { ...window.history.state }
      : {}
    delete state.appRoot
    window.history.replaceState({
      ...state,
      appView: true,
      tab: current.searchParams.get('tab') || 'home',
      workspace: current.searchParams.get('workspace') || null,
    }, '', `${current.pathname}${current.search}${current.hash}`)
    return false
  }

  window.history.replaceState({ appView: true, appRoot: true, tab: 'home', workspace: null }, '', CONSUMER_ROOT)
  window.history.pushState(
    { appView: true, tab: current.searchParams.get('tab') || 'home', workspace: current.searchParams.get('workspace') || null },
    '',
    `${current.pathname}${current.search}${current.hash}`,
  )
  window.dispatchEvent(new PopStateEvent('popstate'))
  return true
}

export function goBackInApp({ fallback = CONSUMER_ROOT } = {}) {
  // Always stay inside the app. Only step back when the current history entry
  // belongs to the app; otherwise replace it with the app root so a previous
  // site or a deep cold start can never trap the user or eject them.
  const url = new URL(window.location.href)
  if (window.history.state?.appRoot === true || isConsumerRoot(url)) {
    if (window.history.state?.appRoot !== true) {
      window.history.replaceState(
        { appView: true, appRoot: true, tab: 'home', workspace: null },
        '',
        `${url.pathname}${url.search}${url.hash}`,
      )
    }
    return 'root'
  }
  if (isAppHistoryEntry(window.history.state)) {
    window.history.back()
    return 'back'
  }
  url.pathname = fallback
  url.searchParams.delete('tab')
  url.searchParams.delete('workspace')
  window.history.replaceState({ appView: true, appRoot: true, tab: 'home', workspace: null }, '', `${url.pathname}${url.search}${url.hash}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
  return 'deep'
}
