import { useEffect, useRef, useState } from 'react'
import { Eye, ZoomIn, ZoomOut } from 'lucide-react'
import { useLocalization } from './lib/localization'
import {
  adjustTextScale,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
} from './lib/accessibilityPreferences'
import './AccessibilityControls.css'
import { useAccessibility } from './context/AccessibilityContext'
import { paletteOptions } from './lib/themePalettes'

export default function AccessibilityControls({ compact = false, shellControls = false }) {
  const { t } = useLocalization()
  const {
    themeMode,
    textScale,
    palette,
    setPalette,
    toggleHighContrast,
    setTextScale,
  } = useAccessibility()
  const [open, setOpen] = useState(false)
  const controlsRef = useRef(null)
  const triggerRef = useRef(null)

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
    setTextScale(adjustTextScale(textScale, direction))
  }

  if (compact && shellControls) {
    return <div className="accessibility-controls accessibility-controls-compact accessibility-controls-shell" ref={controlsRef}>
      <div className="accessibility-controls-zoom" role="group" aria-label={t('Text size')}>
        <button
          type="button"
          aria-label={`${t('Decrease text size')}, ${textScale}%`}
          title={t('Decrease text size')}
          disabled={textScale <= TEXT_SCALE_MIN}
          onClick={() => changeTextScale(-1)}
        >
          <ZoomOut aria-hidden="true" size={18} />
        </button>
        <output aria-live="polite" aria-label={t('Current text size')}>{textScale}%</output>
        <button
          type="button"
          aria-label={`${t('Increase text size')}, ${textScale}%`}
          title={t('Increase text size')}
          disabled={textScale >= TEXT_SCALE_MAX}
          onClick={() => changeTextScale(1)}
        >
          <ZoomIn aria-hidden="true" size={18} />
        </button>
      </div>
      <button
        type="button"
        className="accessibility-shell-contrast"
        aria-label={t('High contrast')}
        title={`${t('High contrast')}: ${themeMode === 'high-contrast' ? t('On') : t('Off')}`}
        aria-pressed={themeMode === 'high-contrast'}
        onClick={toggleHighContrast}
      >
        <Eye aria-hidden="true" size={18} />
      </button>
    </div>
  }

  return <div className={`accessibility-controls relative inline-flex flex-none items-center${compact ? ' accessibility-controls-compact' : ''}`} ref={controlsRef}>
    {compact && <div className="accessibility-controls-zoom" role="group" aria-label={t('Text size')}>
      <button
        type="button"
        aria-label={`${t('Decrease text size')}, ${textScale}%`}
        title={t('Decrease text size')}
        disabled={textScale <= TEXT_SCALE_MIN}
        onClick={() => changeTextScale(-1)}
      >
        <ZoomOut aria-hidden="true" size={18} />
      </button>
      <button
        type="button"
        aria-label={`${t('Increase text size')}, ${textScale}%`}
        title={t('Increase text size')}
        disabled={textScale >= TEXT_SCALE_MAX}
        onClick={() => changeTextScale(1)}
      >
        <ZoomIn aria-hidden="true" size={18} />
      </button>
    </div>}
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
      {!compact && <div className="accessibility-text-size-control grid gap-2" role="group" aria-label={t('Text size')}>
        <span className="text-base font-bold">{t('Text size')}</span>
        <div className="grid grid-cols-[minmax(3rem,1fr)_auto_minmax(3rem,1fr)] items-center gap-2">
          <button className="min-h-12 px-3 rounded-xl" type="button" aria-label={`${t('Decrease text size')}, ${textScale}%`} disabled={textScale <= TEXT_SCALE_MIN} onClick={() => changeTextScale(-1)}><ZoomOut aria-hidden="true" size={18} /></button>
          <output className="min-w-14 text-center font-bold tabular-nums" aria-live="polite" aria-label={t('Current text size')}>{textScale}%</output>
          <button className="min-h-12 px-3 rounded-xl" type="button" aria-label={`${t('Increase text size')}, ${textScale}%`} disabled={textScale >= TEXT_SCALE_MAX} onClick={() => changeTextScale(1)}><ZoomIn aria-hidden="true" size={18} /></button>
        </div>
      </div>}
      <button
        type="button"
        className="accessibility-contrast-toggle min-h-12 w-full px-3 text-left rounded-xl"
        aria-pressed={themeMode === 'high-contrast'}
        onClick={toggleHighContrast}
      >
        {t('High contrast')}: {themeMode === 'high-contrast' ? t('On') : t('Off')}
      </button>
      <div className="accessibility-palette-control grid gap-2" role="group" aria-label={t('Colour theme')}>
        <span className="text-base font-bold">{t('Colour theme')}</span>
        <div className="accessibility-palette-options">
          {paletteOptions.map(([value, label, swatch]) => (
            <button
              key={value}
              type="button"
              className="accessibility-palette-option"
              aria-label={t(label)}
              aria-pressed={palette === value}
              title={t(label)}
              onClick={() => setPalette(value)}
            >
              <span aria-hidden="true" style={{ backgroundColor: swatch }} />
              <small>{t(label)}</small>
            </button>
          ))}
        </div>
      </div>
    </section>}
  </div>
}
