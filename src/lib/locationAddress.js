function componentValue(components, type) {
  if (!Array.isArray(components)) return ''
  const component = components.find((candidate) => (
    Array.isArray(candidate?.types) && candidate.types.includes(type)
  ))

  if (!component) return ''
  return component.longText
    || component.long_name
    || component.shortText
    || component.short_name
    || ''
}

export function getIndianPincode(addressComponents = []) {
  const value = componentValue(addressComponents, 'postal_code').trim()
  return /^[1-9]\d{5}$/.test(value) ? value : ''
}

export function formatLocationAddress({
  formattedAddress = '',
  addressComponents = [],
  fallbackName = '',
} = {}) {
  const pincode = getIndianPincode(addressComponents)
  const formatted = typeof formattedAddress === 'string' ? formattedAddress.trim() : ''
  const fallback = typeof fallbackName === 'string' ? fallbackName.trim() : ''
  const locationName = [
    'locality',
    'postal_town',
    'sublocality_level_1',
    'administrative_area_level_3',
    'administrative_area_level_2',
  ].map((type) => componentValue(addressComponents, type)).find(Boolean)

  const addressParts = [
    'premise',
    'subpremise',
    'neighborhood',
    'sublocality_level_1',
    'locality',
    'postal_town',
    'administrative_area_level_3',
    'administrative_area_level_2',
    'administrative_area_level_1',
    'country',
  ].map((type) => componentValue(addressComponents, type)).filter(Boolean)

  const uniqueAddressParts = [...new Set(addressParts)]
  let label = formatted || uniqueAddressParts.join(', ') || fallback
  if (pincode && !label.includes(pincode)) {
    label = [label, pincode].filter(Boolean).join(', ')
  }

  return {
    name: locationName || fallback || label.split(',')[0] || '',
    label,
    postalCode: pincode,
  }
}

export function locationAddressFromGeocoder(results = [], fallbackName = '') {
  const result = results.find((candidate) => (
    getIndianPincode(candidate?.address_components || candidate?.addressComponents || [])
  )) || results[0]

  if (!result) return null

  return formatLocationAddress({
    formattedAddress: result.formatted_address || result.formattedAddress || '',
    addressComponents: result.address_components || result.addressComponents || [],
    fallbackName,
  })
}
