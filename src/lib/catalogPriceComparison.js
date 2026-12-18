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
