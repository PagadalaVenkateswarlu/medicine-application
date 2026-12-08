const localeCodes = [
  'en-IN', 'as-IN', 'bn-IN', 'brx-IN', 'doi-IN', 'gu-IN', 'hi-IN', 'kn-IN',
  'ks-IN', 'kok-IN', 'mai-IN', 'ml-IN', 'mni-IN', 'mr-IN', 'ne-IN', 'or-IN',
  'pa-IN', 'sa-IN', 'sat-IN', 'sd-IN', 'ta-IN', 'te-IN', 'ur-IN',
]

export const extraUiSourceKeys = []

export const extraUiTranslations = Object.fromEntries(
  localeCodes.map((locale) => [locale, {}]),
)
