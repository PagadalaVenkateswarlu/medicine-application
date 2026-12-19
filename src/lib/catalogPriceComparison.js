const comparisonIdentityFields = [
  'name',
  'generic',
  'brand',
  'company',
  'strength',
  'dosage_form',
  'route',
]

function normalizeIdentityValue(value) {
  return typeof value === 'string'
    ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
    : ''
}

function parseListedPrice(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const price = Number(value)
  return Number.isFinite(price) && price >= 0 ? price : null
}

export function findExactGenericPriceComparison(medicine, stores) {
  const identity = {
    generic: normalizeIdentityValue(medicine?.generic),
    strength: normalizeIdentityValue(medicine?.strength),
    dosageForm: normalizeIdentityValue(medicine?.dosage_form),
    route: normalizeIdentityValue(medicine?.route),
  }
  const sourcePrice = parseListedPrice(medicine?.price)
  if (!identity.generic || !identity.strength || !identity.dosageForm || sourcePrice === null || sourcePrice <= 0) {
    return null
  }

  const sourceStore = (Array.isArray(stores) ? stores : []).find((store) =>
    store?.medicines?.some((item) => String(item.id) === String(medicine.id)),
  )
  const sourceIsDemo = Boolean(sourceStore?.demo_only || medicine.demo_only)
  const alternatives = []

  for (const store of Array.isArray(stores) ? stores : []) {
    if (Boolean(store?.demo_only) !== sourceIsDemo || !Array.isArray(store?.medicines)) continue
    for (const candidate of store.medicines) {
      if (!candidate || String(candidate.id) === String(medicine.id) || candidate.ai_assisted === true) continue
      if (
        normalizeIdentityValue(candidate.generic) !== identity.generic
        || normalizeIdentityValue(candidate.strength) !== identity.strength
        || normalizeIdentityValue(candidate.dosage_form) !== identity.dosageForm
        || normalizeIdentityValue(candidate.route) !== identity.route
        || candidate.available !== true
      ) continue

      const price = parseListedPrice(candidate.price)
      if (price === null || price >= sourcePrice) continue
      alternatives.push({ store, medicine: candidate, price })
    }
  }

  alternatives.sort((left, right) =>
    left.price - right.price
    || String(left.medicine.name).localeCompare(String(right.medicine.name), undefined, { sensitivity: 'base' }),
  )
  const best = alternatives[0]
  if (!best) return null

  return {
    sourcePrice,
    alternativePrice: best.price,
    savingsAmount: sourcePrice - best.price,
    savingsPercent: Math.round(((sourcePrice - best.price) / sourcePrice) * 100),
    alternativeName: best.medicine.name,
    alternativeStoreName: best.store.name || 'Pharmacy',
    demoOnly: sourceIsDemo,
  }
}

export function groupExactCatalogListings(stores) {
  const groups = new Map()

  for (const store of Array.isArray(stores) ? stores : []) {
    if (!store?.id || !Array.isArray(store.medicines)) continue

    for (const medicine of store.medicines) {
      if (!medicine || medicine.ai_assisted === true) continue

      const identity = comparisonIdentityFields.map((field) =>
        normalizeIdentityValue(medicine[field])
      )
      if (!identity[0] || !identity[4] || !identity[5]) continue

      const key = JSON.stringify(identity)
      const group = groups.get(key) || {
        key,
        name: medicine.name.trim(),
        strength: medicine.strength.trim(),
        dosageForm: medicine.dosage_form.trim(),
        listings: [],
        ambiguous: false,
      }

      if (group.listings.some((listing) => listing.storeId === store.id)) {
        group.ambiguous = true
        groups.set(key, group)
        continue
      }

      group.listings.push({
        storeId: store.id,
        storeName: typeof store.name === 'string' ? store.name : 'Pharmacy',
        region: store.region || '',
        distanceKm: Number.isFinite(store.distance_km) ? store.distance_km : null,
        medicineId: medicine.id,
        price: parseListedPrice(medicine.price),
        available: medicine.available === true,
        demoOnly: store.demo_only === true || medicine.demo_only === true,
      })
      groups.set(key, group)
    }
  }

  return [...groups.values()]
    .filter((group) => !group.ambiguous && group.listings.length > 1)
    .map((group) => ({
      ...group,
      listings: group.listings.sort((left, right) =>
        Number(right.available) - Number(left.available)
        || (left.price ?? Number.POSITIVE_INFINITY) - (right.price ?? Number.POSITIVE_INFINITY)
        || (left.distanceKm ?? Number.POSITIVE_INFINITY) - (right.distanceKm ?? Number.POSITIVE_INFINITY)
        || left.storeName.localeCompare(right.storeName, undefined, { sensitivity: 'base' })
      ),
    }))
    .sort((left, right) =>
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
      || left.strength.localeCompare(right.strength, undefined, { sensitivity: 'base' })
      || left.dosageForm.localeCompare(right.dosageForm, undefined, { sensitivity: 'base' })
    )
}

export function summarizePriceRange(prices, mrpValues = []) {
  const listed = (Array.isArray(prices) ? prices : [])
    .map((price) => Number(price))
    .filter((price) => Number.isFinite(price) && price >= 0)
  const mrps = (Array.isArray(mrpValues) ? mrpValues : [])
    .map((price) => Number(price))
    .filter((price) => Number.isFinite(price) && price >= 0)
  if (!listed.length) return null
  const lowest = Math.min(...listed)
  const highest = Math.max(...listed)
  const averageMrp = mrps.length
    ? mrps.reduce((sum, price) => sum + price, 0) / mrps.length
    : null
  return {
    lowest,
    highest,
    averageMrp,
    savingsPercent: averageMrp && averageMrp > 0 ? Math.max(0, Math.round((1 - lowest / averageMrp) * 100)) : 0,
  }
}

export function getExactSaltCostBreakdown(comparison) {
  if (!comparison || !Number.isFinite(comparison.sourcePrice) || !Number.isFinite(comparison.alternativePrice)) return null
  const branded = comparison.sourcePrice
  const generic = comparison.alternativePrice
  if (branded <= 0 || generic < 0) return null
  const difference = Math.max(0, branded - generic)
  const genericShare = branded + generic > 0 ? Math.round((generic / (branded + generic)) * 100) : 50
  return {
    branded,
    generic,
    retailMarkupAmount: difference,
    brandedShare: branded ? 100 - genericShare : 50,
    genericShare,
    savingsPercent: branded ? Math.max(0, Math.round((difference / branded) * 100)) : 0,
  }
}
