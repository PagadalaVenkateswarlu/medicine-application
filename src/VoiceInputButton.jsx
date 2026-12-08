import { useEffect, useRef, useState } from 'react'
import { useLocalization } from './lib/localization'

export default function VoiceInputButton({ onTranscript, lang = 'en-IN', purpose = 'search' }) {
  const { t } = useLocalization()
  const purposeLabel = purpose === 'medicine name'
    ? t('Medicine name')
    : purpose === 'inventory medicine search'
      ? t('Search store medicines')
      : t(purpose)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const recognitionRef = useRef(null)

  useEffect(() => () => recognitionRef.current?.abort(), [])

  function toggleListening() {
    if (listening) {
      recognitionRef.current?.stop()
      return
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setError(t('Voice input is not supported in this browser. You can type your {purpose}.').replace('{purpose}', purposeLabel))
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = lang
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim()
      if (transcript) {
        onTranscript(transcript)
        setError('')
      }
    }
    recognition.onerror = (event) => {
      setError(event.error === 'not-allowed'
        ? t('Microphone permission was denied. Allow microphone access or type instead.')
        : event.error === 'no-speech'
          ? t('No speech was detected. Try again or type instead.')
          : t('Voice input failed ({error}). You can type instead.').replace('{error}', event.error))
    }
    recognition.onend = () => {
      setListening(false)
      recognitionRef.current = null
    }

    recognitionRef.current = recognition
    setError('')
    setListening(true)
    try {
      recognition.start()
    } catch (cause) {
      recognitionRef.current = null
      setListening(false)
      setError(cause instanceof Error ? cause.message : t('Voice input could not start.'))
    }
  }

  return <span className="storefront-voice-control">
    <button
      type="button"
      className={`storefront-voice-button ${listening ? 'is-listening' : ''}`}
      onClick={toggleListening}
      aria-label={listening ? t('Stop voice input') : t('Start {purpose} by voice').replace('{purpose}', purposeLabel)}
      aria-pressed={listening}
      title={listening ? t('Stop voice input') : t('Start {purpose} by voice').replace('{purpose}', purposeLabel)}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8" /></svg>
    </button>
    {error && <small className="storefront-voice-error" role="status">{error}</small>}
  </span>
}
