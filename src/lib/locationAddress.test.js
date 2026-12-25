import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatLocationAddress,
  getIndianPincode,
  locationAddressFromGeocoder,
} from './locationAddress.js'

test('formats a complete map address and extracts an Indian pincode from geocoder components', () => {
  const address = formatLocationAddress({
    formattedAddress: 'Addanki, Andhra Pradesh, India',
    addressComponents: [
      { long_name: 'Addanki', types: ['locality', 'political'] },
      { long_name: '523227', types: ['postal_code'] },
    ],
  })

  assert.deepEqual(address, {
    name: 'Addanki',
    label: 'Addanki, Andhra Pradesh, India, 523227',
    postalCode: '523227',
  })
})

test('supports Places address component fields and avoids inventing a missing pincode', () => {
  const address = formatLocationAddress({
    formattedAddress: 'Addanki, India',
    addressComponents: [
      { longText: 'Addanki', types: ['locality', 'political'] },
      { longText: 'India', types: ['country', 'political'] },
    ],
    fallbackName: 'Selected place',
  })

  assert.deepEqual(address, {
    name: 'Addanki',
    label: 'Addanki, India',
    postalCode: '',
  })
  assert.equal(getIndianPincode([{ long_name: '12345', types: ['postal_code'] }]), '')
})

test('prefers a reverse-geocoder result with a pincode for a current location', () => {
  const address = locationAddressFromGeocoder([
    {
      formatted_address: 'Addanki, India',
      address_components: [{ long_name: 'Addanki', types: ['locality'] }],
    },
    {
      formatted_address: 'Addanki, Andhra Pradesh, India',
      address_components: [
        { long_name: 'Addanki', types: ['locality'] },
        { long_name: '523227', types: ['postal_code'] },
      ],
    },
  ], 'Current location')

  assert.deepEqual(address, {
    name: 'Addanki',
    label: 'Addanki, Andhra Pradesh, India, 523227',
    postalCode: '523227',
  })
  assert.equal(locationAddressFromGeocoder([], 'Current location'), null)
})
