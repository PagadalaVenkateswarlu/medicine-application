import { useEffect, useState } from 'react'
import { publicApiRequest } from './lib/api'
import { isLocalDemoBuild } from './lib/localDemoMode'
import { useLocalization } from './lib/localization'

const demoCategoryColors = {
  allergy: ['#7657bd', '#f0ebfb'],
  'baby-care': ['#d47b91', '#fff0f3'],
  'cold-and-cough': ['#367e9c', '#eaf6fb'],
  'digestive-care': ['#3b9174', '#eaf8f1'],
  'eye-care': ['#4676ad', '#eaf2fc'],
  'first-aid': ['#d05d5d', '#fff0ef'],
  'first-aid-and-wound-care': ['#d05d5d', '#fff0ef'],
  'health-devices': ['#3e7e88', '#eaf5f6'],
  nutrition: ['#bb7b35', '#fff5e8'],
  other: ['#73808a', '#f0f3f5'],
  'pain-relief': ['#c76545', '#fff0e9'],
  'personal-care': ['#a65c9d', '#fbecf8'],
  'skin-care': ['#4e9a90', '#eaf8f5'],
  vitamin: ['#b5892e', '#fcf5e4'],
  vitamins: ['#b5892e', '#fcf5e4'],
}

export default function MedicineProductImage({
  medicineId,
  name,
  imageUrl,
  imageAvailable = false,
  category = '',
  demoIllustration = false,
  variant = '',
  showCaption = false,
}) {
  const { t } = useLocalization()
  const demoCategory = imageUrl?.startsWith('demo-category:') ? imageUrl.slice('demo-category:'.length) : ''
  const illustrationCategory = demoCategory || (demoIllustration ? category.toLocaleLowerCase().replace(/[\s&]+/g, '-') : '')
  const showDemoIllustration = Boolean(illustrationCategory && isLocalDemoBuild())
  const imageSource = demoCategory ? '' : imageUrl
  const [localImage, setLocalImage] = useState(null)
  const [failedImageUrl, setFailedImageUrl] = useState('')
  const mockImage = isLocalDemoBuild() && imageAvailable && !imageUrl && !demoIllustration

  useEffect(() => {
    let active = true
    let objectUrl = ''
    if (!mockImage) return undefined

    publicApiRequest(`/api/medicines/${medicineId}/image`, { responseType: 'blob' })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        if (active) setLocalImage({ medicineId, url: objectUrl, failed: false })
        else URL.revokeObjectURL(objectUrl)
      })
      .catch(() => {
        if (active) setLocalImage({ medicineId, url: '', failed: true })
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [medicineId, mockImage])

  const currentLocalImage = mockImage && localImage?.medicineId === medicineId ? localImage : null
  const src = imageSource || currentLocalImage?.url || ''
  const loadFailed = Boolean(currentLocalImage?.failed || (src && failedImageUrl === src))
  const className = `medicine-product-photo${variant ? ` medicine-product-photo-${variant}` : ''}${loadFailed ? ' medicine-product-photo-failed' : ''}`
  const [accent, tint] = demoCategoryColors[illustrationCategory] || demoCategoryColors.other
  const demoLabel = category || illustrationCategory.replaceAll('-', ' ')

  return <div className={className}>
    <div className="medicine-product-photo-frame">
      {showDemoIllustration
        ? <div
          className="medicine-product-demo-illustration"
          role="img"
          aria-label={t('DEMO ONLY sample product illustration. Not actual medicine packaging: {medicineName}').replace('{medicineName}', name)}
        >
          <svg aria-hidden="true" viewBox="0 0 220 160">
            <rect width="220" height="160" fill={tint} />
            <ellipse cx="110" cy="142" rx="56" ry="7" fill="#23372c" opacity=".12" />
            <path d="M69 18h73l12 12v105H69z" fill="#fff" stroke="#d9e3dc" strokeWidth="2" />
            <path d="M69 18h73v24H69z" fill={accent} />
            <text x="105" y="34" fill="#fff" fontFamily="Arial,sans-serif" fontSize="9" fontWeight="700" textAnchor="middle">MEDVAIDYA DEMO</text>
            <circle cx="105" cy="81" r="25" fill={tint} />
            <g transform="rotate(-28 105 81)">
              <rect x="83" y="73" width="44" height="16" rx="8" fill={accent} />
              <path d="M105 73h14a8 8 0 0 1 0 16h-14z" fill="#fff" opacity=".9" />
            </g>
            <text x="105" y="119" fill="#304d3a" fontFamily="Arial,sans-serif" fontSize="10" fontWeight="700" textAnchor="middle" textLength="116" lengthAdjust="spacingAndGlyphs">{demoLabel.toUpperCase()}</text>
            <text x="105" y="132" fill="#718178" fontFamily="Arial,sans-serif" fontSize="7" fontWeight="700" textAnchor="middle">NOT FOR SALE</text>
          </svg>
        </div>
        : src && !loadFailed
        ? <img
          src={src}
          alt={t('{medicineName} product pack photo supplied by the pharmacy').replace('{medicineName}', name)}
          loading="lazy"
          onError={() => setFailedImageUrl(src)}
        />
        : <span className="medicine-product-photo-placeholder" aria-hidden="true" />}
    </div>
    {showCaption && <span className="medicine-product-photo-caption">
      {showDemoIllustration ? t('Demo illustration only · not actual packaging') : src && !loadFailed ? t('Photo supplied by pharmacy') : t('No product photo')}
    </span>}
  </div>
}
