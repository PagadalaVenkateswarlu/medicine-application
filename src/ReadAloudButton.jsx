import { useEffect, useState } from 'react'
import { useLocalization } from './lib/localization'

export default function ReadAloudButton({ text, compact = false, className = '' }) {
  const { language, t } = useLocalization()
  const [speakingLang, setSpeakingLang] = useState(null)
  const supported = typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof window.SpeechSynthesisUtterance === 'function'
  const speaking = speakingLang === language

  useEffect(() => {
    return () => {
      if (supported) {
        window.speechSynthesis.cancel()
      }
    }
  }, [language, supported])

  if (!supported || !text?.trim()) return null

  function toggleSpeech() {
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeakingLang(null)
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new window.SpeechSynthesisUtterance(text.trim())
    utterance.lang = language
    utterance.rate = 0.94
    utterance.onend = () => setSpeakingLang(null)
    utterance.onerror = () => setSpeakingLang(null)
    setSpeakingLang(language)
    try {
      window.speechSynthesis.speak(utterance)
    } catch {
      setSpeakingLang(null)
    }
  }

  const label = speaking ? t('Stop listening') : t('Listen')
  return <button
    type="button"
    className={`read-aloud-button ${compact ? 'is-compact' : ''} ${speaking ? 'is-speaking' : ''} ${className}`.trim()}
    onClick={toggleSpeech}
    aria-pressed={speaking}
    aria-label={label}
    title={compact ? label : undefined}
  >
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      {speaking
        ? <path d="m16 9 5 6m0-6-5 6" />
        : <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></>}
    </svg>
    {!compact && <span>{label}</span>}
  </button>
}
