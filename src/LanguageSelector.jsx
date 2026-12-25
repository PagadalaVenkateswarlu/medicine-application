import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { appLanguages, quickLanguageCodes, useLocalization } from './lib/localization'
import './LanguageSelector.css'

export function QuickLanguageStrip({ className = '' }) {
  const { language, setLanguage, t } = useLocalization()
  const [showAll, setShowAll] = useState(false)
  const visibleLanguages = showAll
    ? appLanguages
    : appLanguages.filter(([code]) => quickLanguageCodes.includes(code) || code === language)

  return <section className={`quick-language-strip ${className}`.trim()} aria-label={t('Choose your language')}>
    <div className="quick-language-strip-heading">
      <span className="quick-language-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></svg>
      </span>
      <strong>{t('Choose your language')}</strong>
      <button type="button" className="quick-language-more" onClick={() => setShowAll((current) => !current)} aria-expanded={showAll}>
        {showAll ? t('Show fewer languages') : t('All 23 languages')}
      </button>
    </div>
    <div className="quick-language-pills" role="group" aria-label={t('Choose language')}>
      {visibleLanguages.map(([code, name]) => <button
        key={code}
        type="button"
        className={`quick-language-pill ${language === code ? 'is-selected' : ''}`}
        aria-pressed={language === code}
        onClick={() => setLanguage(code)}
      >
        {name}
      </button>)}
    </div>
  </section>
}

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
      <ChevronDown aria-hidden="true" size={16} />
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
