export const TEXT_SCALE_MIN = 80
export const TEXT_SCALE_MAX = 200
export const TEXT_SCALE_STEP = 10
export const DEFAULT_TEXT_SCALE = 100
export const DEFAULT_ACCESSIBILITY_PREFERENCES = Object.freeze({
  highContrast: false,
  textScale: DEFAULT_TEXT_SCALE,
})

export function normalizeTextScale(value) {
  if (value === null || value === undefined || value === '') return DEFAULT_TEXT_SCALE
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return DEFAULT_TEXT_SCALE
  const clamped = Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, parsed))
  return TEXT_SCALE_MIN + Math.round((clamped - TEXT_SCALE_MIN) / TEXT_SCALE_STEP) * TEXT_SCALE_STEP
}

export function adjustTextScale(value, direction) {
  return normalizeTextScale(normalizeTextScale(value) + Math.sign(direction) * TEXT_SCALE_STEP)
}
