import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocalization } from './lib/localization'
import {
  adjustTextScale,
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
} from './lib/accessibilityPreferences'
import './AccessibilityControls.css'

export default function AccessibilityControls() {
  const { t } = useLocalization()
  const [preferences, setPreferences] = useState(() => ({ ...DEFAULT_ACCESSIBILITY_PREFERENCES }))
  const [open, setOpen] = useState(false)
  const controlsRef = useRef(null)
  const triggerRef = useRef(null)

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.accessibilityContrast = preferences.highContrast ? 'high' : 'normal'
    root.dataset.textScale = String(preferences.textScale)
    root.style.fontSize = `${preferences.textScale}%`
  }, [preferences])

  useEffect(() => {
    if (!open) return undefined

    function dismissOutside(event) {
      if (!controlsRef.current?.contains(event.target)) setOpen(false)
    }

    function dismissOnEscape(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [open])

  function changeTextScale(direction) {
    setPreferences((current) => ({ ...current, textScale: adjustTextScale(current.textScale, direction) }))
  }

  return <div className="accessibility-controls relative inline-flex flex-none items-center" ref={controlsRef}>
    <button
      ref={triggerRef}
      type="button"
      className="accessibility-controls-trigger inline-grid h-12 w-12 min-w-12 place-items-center p-0"
      aria-label={t('Accessibility settings')}
      aria-expanded={open}
      aria-controls="accessibility-preferences-menu"
      title={t('Accessibility settings')}
      onClick={() => setOpen((current) => !current)}
    >
      <span aria-hidden="true">Aa</span>
    </button>
    {open && <section className="accessibility-preferences-menu absolute right-0 top-[calc(100%+0.5rem)] z-[100] grid w-[min(20rem,calc(100vw-1.5rem))] gap-3 p-4 rounded-xl border-2 shadow-xl" id="accessibility-preferences-menu" aria-label={t('Accessibility settings')}>
      <strong className="text-base font-bold">{t('Accessibility settings')}</strong>
      <div className="accessibility-text-size-control grid gap-2" role="group" aria-label={t('Text size')}>
        <span className="text-base font-bold">{t('Text size')}</span>
        <div className="grid grid-cols-[minmax(3rem,1fr)_auto_minmax(3rem,1fr)] items-center gap-2">
          <button className="min-h-12 px-3 rounded-xl" type="button" aria-label={`${t('Decrease text size')}, ${preferences.textScale}%`} disabled={preferences.textScale <= TEXT_SCALE_MIN} onClick={() => changeTextScale(-1)}>A−</button>
          <output className="min-w-14 text-center font-bold tabular-nums" aria-live="polite" aria-label={t('Current text size')}>{preferences.textScale}%</output>
          <button className="min-h-12 px-3 rounded-xl" type="button" aria-label={`${t('Increase text size')}, ${preferences.textScale}%`} disabled={preferences.textScale >= TEXT_SCALE_MAX} onClick={() => changeTextScale(1)}>A+</button>
        </div>
      </div>
      <button
        type="button"
        className="accessibility-contrast-toggle min-h-12 w-full px-3 text-left rounded-xl"
        aria-pressed={preferences.highContrast}
        onClick={() => setPreferences((current) => ({ ...current, highContrast: !current.highContrast }))}
      >
        {t('High contrast')}: {preferences.highContrast ? t('On') : t('Off')}
      </button>
    </section>}
  </div>
}
