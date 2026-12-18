import assert from 'node:assert/strict'
import test from 'node:test'
import { groupExactCatalogListings } from './catalogPriceComparison.js'

function makeStore(id, medicine, options = {}) {
  return {
    id,
    name: `Pharmacy ${id}`,
    region: options.region || 'Hyderabad',
    distance_km: options.distanceKm,
    demo_only: options.demoOnly || false,
    medicines: [medicine],
  }
}

function makeMedicine(overrides = {}) {
  return {
    id: 1,
    name: 'Paracetamol 500 mg',
    generic: 'Paracetamol',
    brand: 'Sample',
    company: 'Example Labs',
    strength: '500 mg',
    dosage_form: 'Tablet',
    route: 'Oral',
    price: '12.50',
    available: true,
    ...overrides,
  }
}

test('groups exact listed products across pharmacies and sorts available prices first', () => {
  const comparisons = groupExactCatalogListings([
    makeStore('store-a', makeMedicine({ price: '16.00' })),
    makeStore('store-b', makeMedicine({
      id: 2,
      name: ' paracetamol   500 mg ',
      dosage_form: 'tablet',
      price: '10.00',
      available: false,
    })),
    makeStore('store-c', makeMedicine({ id: 3, price: '11.00' }), { demoOnly: true }),
  ])

  assert.equal(comparisons.length, 1)
  assert.deepEqual(comparisons[0].listings.map((listing) => listing.storeId), ['store-c', 'store-a', 'store-b'])
  assert.equal(comparisons[0].listings[0].price, 11)
  assert.equal(comparisons[0].listings[2].available, false)
  assert.equal(comparisons[0].listings[0].demoOnly, true)
})

test('does not group similar names, mismatched strengths, forms, or AI-assisted matches', () => {
  const comparisons = groupExactCatalogListings([
    makeStore('store-a', makeMedicine()),
    makeStore('store-b', makeMedicine({ id: 2, strength: '650 mg' })),
    makeStore('store-c', makeMedicine({ id: 3, dosage_form: 'Capsule' })),
    makeStore('store-d', makeMedicine({ id: 4, brand: 'Different brand' })),
    makeStore('store-e', makeMedicine({ id: 5, name: 'Paracetamol 500 mg extended release' })),
    makeStore('store-f', makeMedicine({ id: 6, ai_assisted: true })),
  ])

  assert.deepEqual(comparisons, [])
})

test('requires structured strength and dosage form and skips ambiguous duplicate store listings', () => {
  const missingIdentity = groupExactCatalogListings([
    makeStore('store-a', makeMedicine({ strength: '' })),
    makeStore('store-b', makeMedicine({ strength: '' })),
  ])
  const duplicateStore = groupExactCatalogListings([
    {
      id: 'store-a',
      name: 'Pharmacy A',
      medicines: [makeMedicine(), makeMedicine({ id: 2, price: '9.00' })],
    },
    makeStore('store-b', makeMedicine({ id: 3 })),
  ])

  assert.deepEqual(missingIdentity, [])
  assert.deepEqual(duplicateStore, [])
})

test('preserves listings with missing or invalid prices without treating them as zero', () => {
  const comparisons = groupExactCatalogListings([
    makeStore('store-a', makeMedicine({ price: '' })),
    makeStore('store-b', makeMedicine({ id: 2, price: 'not-a-price' })),
  ])

  assert.equal(comparisons.length, 1)
  assert.deepEqual(comparisons[0].listings.map((listing) => listing.price), [null, null])
})
