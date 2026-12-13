export function setUrlTab(tab) {
  const url = new URL(window.location.href)
  url.searchParams.set('tab', tab)
  window.history.replaceState({ tab }, '', `${url.pathname}${url.search}${url.hash}`)
}

export function getUrlTab(fallback = 'Overview') {
  return new URL(window.location.href).searchParams.get('tab') || fallback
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
  window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
