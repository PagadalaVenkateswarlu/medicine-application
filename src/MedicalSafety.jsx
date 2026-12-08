import './MedicalSafety.css'
import { useLocalization } from './lib/localization'

export function MedicalDisclaimer() {
  const { t } = useLocalization()
  return <p className="medical-disclaimer" role="note">
    {t('Guidance only, not medical advice')}
  </p>
}

export function TalkToPharmacist({ onClick, disabled = false }) {
  const { t } = useLocalization()
  return <button
    className="medical-pharmacist-button"
    type="button"
    disabled={disabled || typeof onClick !== 'function'}
    onClick={onClick}
  >
    {t('Talk to a pharmacist')}
  </button>
}
