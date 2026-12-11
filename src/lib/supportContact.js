export function getWhatsAppSupportUrl(configuredNumber, message = '') {
  const formattedNumber = String(configuredNumber ?? '').trim()
  if (!formattedNumber || !/^\+?[\d\s().-]+$/.test(formattedNumber)) return ''

  let digits = formattedNumber.replace(/\D/g, '')
  if (!formattedNumber.startsWith('+') && digits.length === 10) digits = `91${digits}`
  if (!formattedNumber.startsWith('+') && digits.length === 11 && digits.startsWith('0')) digits = `91${digits.slice(1)}`
  if (!/^[1-9]\d{7,14}$/.test(digits)) return ''
  const text = String(message ?? '').trim()
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
