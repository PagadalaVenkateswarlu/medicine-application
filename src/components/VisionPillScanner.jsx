import { useState } from 'react'
import { apiRequest } from '../lib/api'
import './MarketParityTools.css'

const CONSENT_NOTICE = 'market-parity-vision-v2'
const LOCAL_DEMO = import.meta.env.VITE_DEMO_BUILD === 'true'
  || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'

function syntheticResult(scanType) {
  return {
    status: 'synthetic_preview',
    scan_type: scanType,
    candidates: [{ label: 'SYNTHETIC SAMPLE LABEL', strength: 'not extracted', confidence: 0 }],
    image_stored: false,
    image_sent_to_provider: false,
    requires_pharmacist_review: true,
    disclaimer: 'This sample is not derived from the uploaded image. OCR/AI is not enabled; do not use it to identify or dispense medicine.',
  }
}

async function encodeImage(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

export default function VisionPillScanner({
  id,
  isAuthenticated = false,
  offline = false,
  heading = 'Prescription & Blister Scanner',
  showPrescriptionOption = true,
}) {
  const [file, setFile] = useState(null)
  const [scanType, setScanType] = useState('blister_pack')
  const [speechLanguage, setSpeechLanguage] = useState('hi-IN')
  const [consent, setConsent] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function readSafetyNotice() {
    if (!('speechSynthesis' in window)) {
      setError('Speech output is not available in this browser.')
      return
    }
    const messages = {
      'en-IN': 'This scan is not a verified medicine identification. Please ask a pharmacist to check the exact product and batch number. Recall status must be confirmed from an authoritative source.',
      'hi-IN': 'यह स्कैन दवा की पुष्टि नहीं करता है। कृपया सही दवा और बैच नंबर की जाँच फार्मासिस्ट से करवाएँ। रिकॉल की पुष्टि आधिकारिक स्रोत से करें।',
      'te-IN': 'ఈ స్కాన్ మందును నిర్ధారించదు. సరైన మందు మరియు బ్యాచ్ నంబర్‌ను ఫార్మసిస్ట్‌తో తనిఖీ చేయండి. రీకాల్‌ను అధికారిక మూలం ద్వారా నిర్ధారించండి.',
      'ta-IN': 'இந்த ஸ்கேன் மருந்தை உறுதிப்படுத்தாது. சரியான மருந்தையும் தொகுதி எண்ணையும் மருந்தாளரிடம் சரிபார்க்கவும். திரும்பப்பெறல் நிலையை அதிகாரப்பூர்வ ஆதாரத்தில் உறுதிப்படுத்தவும்.',
      'kn-IN': 'ಈ ಸ್ಕ್ಯಾನ್ ಔಷಧಿಯನ್ನು ದೃಢೀಕರಿಸುವುದಿಲ್ಲ. ಸರಿಯಾದ ಔಷಧಿ ಮತ್ತು ಬ್ಯಾಚ್ ಸಂಖ್ಯೆಯನ್ನು ಔಷಧಿಕಾರರಿಂದ ಪರಿಶೀಲಿಸಿ. ಮರುಪಡೆಯುವಿಕೆಯನ್ನು ಅಧಿಕೃತ ಮೂಲದಿಂದ ದೃಢೀಕರಿಸಿ.',
      'bn-IN': 'এই স্ক্যান ওষুধ শনাক্ত করে না। সঠিক ওষুধ ও ব্যাচ নম্বর ফার্মাসিস্টকে দিয়ে যাচাই করুন। প্রত্যাহারের তথ্য অনুমোদিত উৎসে নিশ্চিত করুন।',
      'mr-IN': 'हे स्कॅन औषधाची खात्री देत नाही. योग्य औषध आणि बॅच क्रमांक फार्मासिस्टकडून तपासा. रिकॉलची माहिती अधिकृत स्रोताकडून निश्चित करा.',
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(messages[speechLanguage] || messages['en-IN'])
    utterance.lang = speechLanguage
    window.speechSynthesis.speak(utterance)
  }

  async function scan() {
    setError('')
    setResult(null)
    if (!file) {
      setError('Choose a JPEG, PNG, or WebP image first.')
      return
    }
    if (!consent) {
      setError('Confirm the scanner consent notice before continuing.')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Images may not exceed 8 MB.')
      return
    }
    setBusy(true)
    try {
      if (LOCAL_DEMO || offline) {
        setResult(syntheticResult(scanType))
        return
      }
      if (!isAuthenticated) throw new Error('Sign in with a verified customer account to use this tool.')
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'vision_scanner', granted: true, notice_version: CONSENT_NOTICE },
      })
      const imageBase64 = await encodeImage(file)
      const response = await apiRequest('/api/vision/scan', {
        method: 'POST',
        body: {
          scan_type: scanType,
          media_type: file.type,
          image_base64: imageBase64,
          consent_notice_version: CONSENT_NOTICE,
        },
      })
      setResult(response)
    } catch (scanError) {
      setError(scanError.message || 'The scanner request failed.')
    } finally {
      setBusy(false)
    }
  }

  const extraction = result?.structured_extraction || {}
  const extractionScore = extraction.score ?? extraction.confidence ?? result?.confidence_score
  const extractionScoreText = typeof extractionScore === 'number' && Number.isFinite(extractionScore)
    ? extractionScore >= 0 && extractionScore <= 1
      ? `${Math.round(extractionScore * 100)}%`
      : String(extractionScore)
    : typeof extractionScore === 'string'
      ? extractionScore
      : 'Not available'
  const observation = (value) => typeof value === 'string' || typeof value === 'number'
    ? value
    : 'Not assessed'
  const syntheticResultShown = result?.synthetic || result?.status === 'synthetic_preview'
  const titleId = id ? `${id}-title` : 'vision-scanner-title'

  return (
    <section id={id} className="market-parity-card" aria-labelledby={titleId}>
      <h2 id={titleId}>{heading}</h2>
      <p className="market-parity-notice">
        Development can return a deterministic synthetic preview that does not inspect your image. Local OCR is unverified and does not identify medicines. Images are not stored by the scanner, but may be sent to a configured processing provider; review consent before uploading.
      </p>
      <div className="market-parity-fields">
        <label>
          Scan type
          <select value={scanType} onChange={(event) => setScanType(event.target.value)}>
            <option value="blister_pack">Blister pack</option>
            {showPrescriptionOption && <option value="prescription">Prescription</option>}
          </select>
        </label>
        <label>
          Image
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => {
              setFile(event.target.files?.[0] || null)
              setResult(null)
              setError('')
            }}
          />
        </label>
      </div>
      {file && <p className="market-parity-muted">Selected: {file.name} ({Math.ceil(file.size / 1024)} KB)</p>}
      <label className="market-parity-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        I understand this scan may process the uploaded image, and its output is unverified; it does not identify a medicine or replace pharmacist review.
      </label>
      <div className="market-parity-speech-controls">
        <label>
          Read safety notice aloud
          <select value={speechLanguage} onChange={(event) => setSpeechLanguage(event.target.value)}>
            <option value="hi-IN">Hindi</option>
            <option value="te-IN">Telugu</option>
            <option value="ta-IN">Tamil</option>
            <option value="kn-IN">Kannada</option>
            <option value="bn-IN">Bengali</option>
            <option value="mr-IN">Marathi</option>
            <option value="en-IN">English</option>
          </select>
        </label>
        <button type="button" className="secondary-button" onClick={readSafetyNotice}>Read aloud</button>
      </div>
      <button type="button" onClick={scan} disabled={busy}>
        {busy ? 'Reading image…' : LOCAL_DEMO || offline ? 'Run synthetic scan preview' : 'Scan image'}
      </button>
      {!isAuthenticated && !LOCAL_DEMO && <p className="market-parity-muted">A verified customer sign-in is required outside demo mode.</p>}
      {error && <p className="market-parity-error" role="alert">{error}</p>}
      {result && (
        <div className="market-parity-result" role="status">
          <strong>{syntheticResultShown ? 'Synthetic structured preview' : 'Unverified OCR extraction'}</strong>
          <dl className="market-parity-observations">
            <div><dt>Shape</dt><dd>{observation(extraction.shape)}</dd></div>
            <div><dt>Color</dt><dd>{observation(extraction.color)}</dd></div>
            <div><dt>Imprint</dt><dd>{observation(extraction.imprint)}</dd></div>
            <div><dt>OCR / extraction score</dt><dd>{extractionScoreText}</dd></div>
          </dl>
          <small className="market-parity-score-note">An extraction score is not medicine-identification confidence.</small>
          <dl>
            {Object.entries(result.structured_extraction || {}).map(([key, value]) => (
              <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{value ?? 'Not verified'}</dd></div>
            ))}
          </dl>
          {result.recognized_text && <pre>{result.recognized_text || 'No text detected.'}</pre>}
          <div className={`market-parity-recall-alert${result.recall_check?.status === 'match_found' ? ' is-confirmed' : ''}`} role="alert">
            <strong>CDSCO batch recall check: {result.recall_check?.status?.replaceAll('_', ' ') || 'not checked'}</strong>
            {result.recall_check?.status === 'match_found'
              ? <ul>{result.recall_check.matches.map((recall, index) => <li key={`${recall.batch_number || index}-${index}`}>{recall.drug_name} · {recall.manufacturer}: {recall.reason} ({recall.alert_date})</li>)}</ul>
              : <p>A missing or unmatched batch is not evidence that a medicine is safe. Confirm the batch with a pharmacist and an authoritative CDSCO source.</p>}
          </div>
          <p>{result.disclaimer}</p>
        </div>
      )}
    </section>
  )
}
