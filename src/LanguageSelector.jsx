import { useEffect, useRef, useState } from 'react'
import { appLanguages, useLocalization } from './lib/localization'

export default function LanguageSelector({ compact = false }) {
  const { language, setLanguage, t } = useLocalization()
  const [open, setOpen] = useState(false)
  const selectorRef = useRef(null)
  const triggerRef = useRef(null)
  const selectedLanguage = appLanguages.find(([code]) => code === language)?.[1] ?? appLanguages[0][1]

  useEffect(() => {
    if (!open) return undefined

    function dismissOutside(event) {
      if (!selectorRef.current?.contains(event.target)) setOpen(false)
    }

    function dismissOnEscape(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [open])

  return <div className={`storefront-language-wrap ${compact ? 'app-language-selector' : ''}`} ref={selectorRef}>
    <button
      ref={triggerRef}
      type="button"
      className="storefront-language-toggle"
      aria-label={`${t('Language')}: ${selectedLanguage}`}
      aria-expanded={open}
      aria-controls="app-language-menu"
      onClick={() => setOpen((isOpen) => !isOpen)}
    >
      <span className="storefront-language-label">{t('Language')}</span>
      <span className="storefront-language-value">{selectedLanguage}</span>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    {open && <div className="storefront-language-menu" id="app-language-menu" role="group" aria-label={t('Choose language')}>
      <p className="storefront-language-review-note">{t('Draft translations need fluent review.')}</p>
      {appLanguages.map(([code, name]) => <button
        key={code}
        type="button"
        aria-pressed={language === code}
        className={language === code ? 'selected' : ''}
        onClick={() => {
          setLanguage(code)
          setOpen(false)
        }}
      >
        <span>{name}</span>
        {language === code && <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>}
      </button>)}
    </div>}
  </div>
}
