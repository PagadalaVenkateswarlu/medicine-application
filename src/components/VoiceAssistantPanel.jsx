import { useState } from 'react'
import { apiRequest } from '../lib/api'
import VoiceInputButton from '../VoiceInputButton'
import './AdvancedAiCards.css'

const localeCodes = ['en', 'te', 'hi', 'ta', 'bn', 'mr']
const speechLocales = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
}

function localDemoResponse(transcript, locale) {
  const normalized = transcript.toLocaleLowerCase()
  const emergencyWords = [
    'chest pain', "can't breathe", 'overdose', 'poisoning', 'unconscious',
    'గుండె నొప్పి', 'ఊపిరి ఆడటం లేదు', 'सीने में दर्द', 'सांस नहीं',
    'மார்பு வலி', 'மூச்சு விட முடியவில்லை',
  ]
  const emergency = emergencyWords.some((word) => normalized.includes(word))
  const refill = ['refill', 'need more', 'ran out', 'aipoyayi', 'మందులు అయిపోయాయి'].some((word) => normalized.includes(word))
  const localized = {
    en: {
      emergency: 'Call 112 or 108 now. Go to the nearest emergency department. Do not wait for this app.',
      refill: 'Choose the exact medicine and strength from your cabinet. This only prepares a request; it does not place an order. Confirm with your pharmacist.',
      handoff: 'I cannot prescribe or interpret a medicine request. Please contact your pharmacist or prescriber.',
    },
    te: {
      emergency: 'ఇప్పుడే 112 లేదా 108 కు కాల్ చేయండి. సమీప అత్యవసర విభాగానికి వెళ్లండి. ఈ యాప్ కోసం వేచి ఉండకండి.',
      refill: 'మీ క్యాబినెట్‌లోని ఖచ్చితమైన మందు మరియు బలాన్ని ఎంచుకోండి. ఇది అభ్యర్థన మాత్రమే; ఆర్డర్ కాదు. మీ ఫార్మసిస్ట్‌తో నిర్ధారించండి.',
      handoff: 'నేను మందును సూచించలేను లేదా ప్రిస్క్రిప్షన్‌ను అర్థం చేసుకోలేను. ఫార్మసిస్ట్ లేదా వైద్యుడిని సంప్రదించండి.',
    },
    hi: {
      emergency: 'अभी 112 या 108 पर कॉल करें। नजदीकी आपातकालीन विभाग जाएं। इस ऐप का इंतजार न करें।',
      refill: 'अपनी कैबिनेट से सही दवा और उसकी ताकत चुनें। यह केवल अनुरोध तैयार करता है, ऑर्डर नहीं देता। फार्मासिस्ट से पुष्टि करें।',
      handoff: 'मैं दवा लिख या प्रिस्क्रिप्शन की व्याख्या नहीं कर सकता। कृपया फार्मासिस्ट या डॉक्टर से संपर्क करें।',
    },
    ta: {
      emergency: 'உடனே 112 அல்லது 108-ஐ அழைக்கவும். அருகிலுள்ள அவசர சிகிச்சைப் பிரிவுக்குச் செல்லவும். இந்த செயலிக்காகக் காத்திருக்க வேண்டாம்.',
      refill: 'உங்கள் கேபினெட்டில் உள்ள சரியான மருந்தையும் வலிமையையும் தேர்ந்தெடுக்கவும். இது கோரிக்கையை மட்டும் தயாரிக்கும்; ஆர்டர் செய்யாது. மருந்தாளரிடம் உறுதிப்படுத்தவும்.',
      handoff: 'மருந்தை பரிந்துரைக்கவோ மருந்துச் சீட்டை விளக்கவோ என்னால் முடியாது. மருந்தாளர் அல்லது மருத்துவரை அணுகவும்.',
    },
    bn: {
      emergency: 'এখনই 112 বা 108-এ কল করুন। নিকটতম জরুরি বিভাগে যান। এই অ্যাপের জন্য অপেক্ষা করবেন না।',
      refill: 'আপনার ক্যাবিনেট থেকে সঠিক ওষুধ ও শক্তি বেছে নিন। এটি শুধু অনুরোধ তৈরি করে, অর্ডার দেয় না। ফার্মাসিস্টের সঙ্গে নিশ্চিত করুন।',
      handoff: 'আমি ওষুধ লিখে দিতে বা প্রেসক্রিপশন ব্যাখ্যা করতে পারি না। ফার্মাসিস্ট বা চিকিৎসকের সঙ্গে যোগাযোগ করুন।',
    },
    mr: {
      emergency: 'आत्ताच 112 किंवा 108 वर कॉल करा. जवळच्या आपत्कालीन विभागात जा. या अॅपची वाट पाहू नका.',
      refill: 'तुमच्या कॅबिनेटमधून अचूक औषध आणि ताकद निवडा. यामुळे फक्त विनंती तयार होते, ऑर्डर नाही. फार्मासिस्टकडून खात्री करा.',
      handoff: 'मी औषध लिहून देऊ किंवा प्रिस्क्रिप्शनचा अर्थ सांगू शकत नाही. फार्मासिस्ट किंवा डॉक्टरांशी संपर्क साधा.',
    },
  }
  const intent = emergency ? 'EMERGENCY_ESCALATION' : refill ? 'REFILL_REQUEST' : 'PHARMACIST_HANDOFF'
  const textKey = emergency ? 'emergency' : refill ? 'refill' : 'handoff'
  return {
    synthetic: true,
    emergency,
    intent,
    matched_cabinet_items: [],
    tts_response_text: localized[locale][textKey],
    emergency_numbers: emergency ? ['112', '108'] : [],
    mode: 'local_synthetic_demo',
    locale,
  }
}

export default function VoiceAssistantPanel({ isAuthenticated, demoMode = false }) {
  const [transcript, setTranscript] = useState('')
  const [locale, setLocale] = useState('en')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (!isAuthenticated && !demoMode) return null

  async function submit(event) {
    event.preventDefault()
    const text = transcript.trim()
    if (!text || loading) return
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const response = demoMode
        ? localDemoResponse(text, locale)
        : await apiRequest('/api/ai/voice-assistant', {
          method: 'POST',
          body: { transcript_text: text, locale },
        })
      setResult(response)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Voice request failed.')
    } finally {
      setLoading(false)
    }
  }

  function speakResponse() {
    if (!result?.tts_response_text || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(result.tts_response_text)
    utterance.lang = speechLocales[locale]
    window.speechSynthesis.speak(utterance)
  }

  return (
    <section className="advanced-ai-card" aria-labelledby="voice-assistant-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">VOICE REORDER & SAFETY</span>
          <h2 id="voice-assistant-title">Speak with the pharmacy assistant</h2>
        </div>
        <span className={`advanced-ai-badge${demoMode ? ' is-preview' : ''}`}>{demoMode ? 'Preview Mode' : 'Safety-first'}</span>
      </div>
      <form className="voice-assistant-form" onSubmit={submit}>
        <label>
          Language
          <select value={locale} onChange={(event) => setLocale(event.target.value)}>
            {localeCodes.map((code) => <option key={code} value={code}>{code.toUpperCase()}</option>)}
          </select>
        </label>
        <label>
          Say or type a request
          <span className="voice-assistant-input-row">
            <textarea
              value={transcript}
              maxLength={500}
              onChange={(event) => setTranscript(event.target.value)}
              placeholder="For example: I need a refill"
              rows={3}
              required
            />
            <VoiceInputButton
              lang={speechLocales[locale]}
              purpose="pharmacy request"
              onTranscript={setTranscript}
            />
          </span>
        </label>
        <button className="storefront-button" type="submit" disabled={loading || !transcript.trim()}>
          {loading ? 'Checking…' : 'Check request'}
        </button>
      </form>
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result && (
        <div className={result.emergency ? 'voice-assistant-result is-emergency' : 'voice-assistant-result'} role={result.emergency ? 'alert' : 'status'}>
          <strong>{result.emergency ? 'Emergency help' : result.intent.replaceAll('_', ' ')}</strong>
          <p>{result.tts_response_text}</p>
          {result.alert_logged === false && <p className="advanced-ai-error">The server could not record the escalation. Call 112 or 108 now.</p>}
          {result.matched_cabinet_items?.length > 0 && (
            <ul>{result.matched_cabinet_items.map((item) => (
              <li key={item.id}>{item.medicine_name}{item.strength ? ` · ${item.strength}` : ''}</li>
            ))}</ul>
          )}
          {result.synthetic && <small>Synthetic response; no order was placed.</small>}
          <button type="button" className="advanced-ai-secondary-button" onClick={speakResponse}>Read aloud</button>
        </div>
      )}
      <p className="advanced-ai-disclaimer">No raw audio is stored. The assistant does not diagnose, prescribe, or place an order. For an emergency, call 112 or 108.</p>
    </section>
  )
}
