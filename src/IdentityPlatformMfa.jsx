import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  EmailAuthProvider,
  PhoneAuthProvider,
  PhoneMultiFactorGenerator,
  RecaptchaVerifier,
  TotpMultiFactorGenerator,
  multiFactor,
  reauthenticateWithCredential,
  signOut,
} from '@firebase/auth'
import { getIdentityPlatformErrorMessage, identityPlatformAuth } from './lib/identityPlatform'
import { useLocalization } from './lib/localization'
import './IdentityPlatformMfa.css'

const factorName = {
  [PhoneMultiFactorGenerator.FACTOR_ID]: 'SMS',
  [TotpMultiFactorGenerator.FACTOR_ID]: 'Authenticator app',
}

function mfaErrorMessage(error, t) {
  const code = typeof error?.code === 'string' ? error.code : ''
  if (code === 'auth/invalid-verification-code') {
    return t('That authenticator code is incorrect or expired. Check your device clock and try the current code.')
  }
  if (code === 'auth/requires-recent-login') {
    return t('Your sign-in is no longer recent enough. Sign out, sign in again, and restart authenticator setup.')
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/unsupported-first-factor') {
    return t('TOTP multi-factor authentication is not enabled for this Identity Platform project. Contact the project administrator.')
  }
  return getIdentityPlatformErrorMessage(error, t)
}

export default function IdentityPlatformMfa({
  user = null,
  resolver = null,
  onEnrollmentComplete,
  onChallengeComplete,
  onCancel,
}) {
  const { t } = useLocalization()
  const captchaContainer = useRef(null)
  const verifier = useRef(null)
  const availableHints = useMemo(
    () => (resolver?.hints || []).filter((hint) => Object.hasOwn(factorName, hint.factorId)),
    [resolver],
  )
  const [selectedHintId, setSelectedHintId] = useState(() => (
    availableHints.find((hint) => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID)?.uid
    || availableHints[0]?.uid
    || ''
  ))
  const selectedHint = availableHints.find((hint) => hint.uid === selectedHintId) || availableHints[0]
  const [password, setPassword] = useState('')
  const [secret, setSecret] = useState(null)
  const [verificationId, setVerificationId] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [enrollmentComplete, setEnrollmentComplete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => () => {
    verifier.current?.clear()
    verifier.current = null
  }, [])

  function resetCaptcha() {
    verifier.current?.clear()
    verifier.current = null
  }

  async function beginTotpEnrollment(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!user || !identityPlatformAuth || user !== identityPlatformAuth.currentUser) {
      setError(t('Your sign-in session is no longer active. Sign in again before setting up an authenticator.'))
      return
    }
    if (!user.email || !password) {
      setError(t('Enter your account password to confirm your identity before setting up TOTP.'))
      return
    }

    setBusy(true)
    try {
      const credential = EmailAuthProvider.credential(user.email, password)
      await reauthenticateWithCredential(user, credential)
      const session = await multiFactor(user).getSession()
      const totpSecret = await TotpMultiFactorGenerator.generateSecret(session)
      setSecret(totpSecret)
      setPassword('')
    } catch (enrollmentError) {
      setError(mfaErrorMessage(enrollmentError, t))
    } finally {
      setBusy(false)
    }
  }

  async function completeTotpEnrollment(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!user || !secret || !identityPlatformAuth || user !== identityPlatformAuth.currentUser) {
      setError(t('Your sign-in session expired. Start authenticator setup again.'))
      return
    }
    if (!/^\d{6}$/.test(verificationCode.trim())) {
      setError(t('Enter the six-digit code shown by your authenticator app.'))
      return
    }

    setBusy(true)
    try {
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, verificationCode.trim())
      await multiFactor(user).enroll(assertion, 'MedVaidya TOTP')
      setSecret(null)
      setVerificationCode('')
      setEnrollmentComplete(true)
      setMessage(t('Authenticator setup is complete. Sign in again so Identity Platform can verify your TOTP factor.'))
    } catch (enrollmentError) {
      setError(mfaErrorMessage(enrollmentError, t))
    } finally {
      setBusy(false)
    }
  }

  async function sendSmsChallenge() {
    setError('')
    setMessage('')
    if (!identityPlatformAuth || !resolver || !selectedHint) {
      setError(t('Choose an available second factor before continuing.'))
      return
    }

    setBusy(true)
    try {
      resetCaptcha()
      verifier.current = new RecaptchaVerifier(identityPlatformAuth, captchaContainer.current, { size: 'normal' })
      const provider = new PhoneAuthProvider(identityPlatformAuth)
      const id = await provider.verifyPhoneNumber(
        { multiFactorHint: selectedHint, session: resolver.session },
        verifier.current,
      )
      setVerificationId(id)
      setMessage(t('A verification code was sent to your enrolled phone.'))
    } catch (challengeError) {
      resetCaptcha()
      setError(mfaErrorMessage(challengeError, t))
    } finally {
      setBusy(false)
    }
  }

  async function completeMfaSignIn(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!resolver || !selectedHint || !verificationCode.trim()) {
      setError(t('Enter the code from your authenticator app or phone.'))
      return
    }

    setBusy(true)
    try {
      let assertion
      if (selectedHint.factorId === TotpMultiFactorGenerator.FACTOR_ID) {
        if (!/^\d{6}$/.test(verificationCode.trim())) {
          setError(t('Enter the six-digit code shown by your authenticator app.'))
          return
        }
        assertion = TotpMultiFactorGenerator.assertionForSignIn(selectedHint.uid, verificationCode.trim())
      } else if (selectedHint.factorId === PhoneMultiFactorGenerator.FACTOR_ID && verificationId) {
        const credential = PhoneAuthProvider.credential(verificationId, verificationCode.trim())
        assertion = PhoneMultiFactorGenerator.assertion(credential)
      } else {
        setError(t('Send a new SMS code before entering the verification code.'))
        return
      }

      await resolver.resolveSignIn(assertion)
      resetCaptcha()
      onChallengeComplete?.()
    } catch (challengeError) {
      setError(mfaErrorMessage(challengeError, t))
    } finally {
      setBusy(false)
    }
  }

  async function continueAfterEnrollment() {
    if (!identityPlatformAuth || user !== identityPlatformAuth.currentUser) {
      setError(t('Your sign-in session expired. Sign in again to continue.'))
      return
    }
    setBusy(true)
    setError('')
    try {
      await signOut(identityPlatformAuth)
      onEnrollmentComplete?.()
    } catch (signOutError) {
      setError(mfaErrorMessage(signOutError, t))
    } finally {
      setBusy(false)
    }
  }

  async function cancelMfa() {
    setBusy(true)
    setError('')
    try {
      if (identityPlatformAuth?.currentUser) await signOut(identityPlatformAuth)
      onCancel?.()
    } catch (signOutError) {
      setError(mfaErrorMessage(signOutError, t))
    } finally {
      setBusy(false)
    }
  }

  const challengeUsesTotp = selectedHint?.factorId === TotpMultiFactorGenerator.FACTOR_ID
  const challengeUsesPhone = selectedHint?.factorId === PhoneMultiFactorGenerator.FACTOR_ID
  const totpUri = secret?.generateQrCodeUrl(user?.email, 'MedVaidya')

  return <section className="identity-mfa-gate" aria-labelledby="identity-mfa-title">
    <p className="identity-mfa-eyebrow">{t('ACCOUNT SECURITY')}</p>
    <h2 id="identity-mfa-title">
      {resolver ? t('Verify your second factor') : t('Authenticator app required')}
    </h2>
    <p className="identity-mfa-description">
      {resolver
        ? t('Complete the Identity Platform challenge to open your workspace. Store accounts must verify with an authenticator app.')
        : t('Set up a time-based one-time password (TOTP) before accessing this workspace. Your authenticator secret stays in this browser session and is not sent to the application API.')}
    </p>

    {resolver && !availableHints.length && <p className="identity-mfa-error" role="alert">
      {t('Identity Platform returned no supported second factor. Contact your platform administrator; sign-in cannot continue without MFA.')}
    </p>}

    {resolver && Boolean(availableHints.length) && <form className="identity-mfa-form" onSubmit={completeMfaSignIn}>
      {availableHints.length > 1 && <>
        <label htmlFor="identity-mfa-factor">{t('Choose a verification method')}</label>
        <select
          id="identity-mfa-factor"
          value={selectedHint?.uid || ''}
          onChange={(event) => {
            setSelectedHintId(event.target.value)
            setVerificationId('')
            setVerificationCode('')
            setError('')
            setMessage('')
            resetCaptcha()
          }}
          disabled={busy}
        >
          {availableHints.map((hint) => (
            <option key={hint.uid} value={hint.uid}>
              {hint.displayName || hint.phoneNumber || factorName[hint.factorId]}
            </option>
          ))}
        </select>
      </>}
      {challengeUsesPhone && !verificationId && <button className="identity-mfa-button" type="button" onClick={() => void sendSmsChallenge()} disabled={busy}>
        {busy ? t('Please wait…') : t('Send SMS code')}
      </button>}
      {challengeUsesPhone && <div ref={captchaContainer} className="identity-mfa-captcha" />}
      {(challengeUsesTotp || (challengeUsesPhone && verificationId)) && <>
        <label htmlFor="identity-mfa-code">{t(challengeUsesTotp ? 'Authenticator code' : 'SMS code')}</label>
        <input
          id="identity-mfa-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength="10"
          value={verificationCode}
          onChange={(event) => setVerificationCode(event.target.value)}
          disabled={busy}
          required
        />
        <button className="identity-mfa-button" type="submit" disabled={busy || !verificationCode.trim()}>
          {busy ? t('Please wait…') : t('Verify and continue')}
        </button>
      </>}
    </form>}

    {!resolver && user && !enrollmentComplete && !secret && <form className="identity-mfa-form" onSubmit={beginTotpEnrollment}>
      <label htmlFor="identity-mfa-password">{t('Confirm your account password')}</label>
      <input
        id="identity-mfa-password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        disabled={busy}
        required
      />
      <button className="identity-mfa-button" type="submit" disabled={busy || !password}>
        {busy ? t('Please wait…') : t('Generate authenticator setup key')}
      </button>
    </form>}

    {!resolver && secret && !enrollmentComplete && <form className="identity-mfa-form" onSubmit={completeTotpEnrollment}>
      <p className="identity-mfa-note">{t('Add a new account in your authenticator app, choose manual setup, and enter this key. Keep it private; anyone with this key can generate sign-in codes.')}</p>
      {totpUri && <div className="identity-mfa-qr" role="img" aria-label={t('Scan this private QR code with your authenticator app.')}>
        <QRCodeSVG value={totpUri} size={192} level="M" includeMargin />
      </div>}
      <code className="identity-mfa-secret" aria-label={t('Authenticator setup key')}>{secret.secretKey}</code>
      <label htmlFor="identity-mfa-enroll-code">{t('Six-digit authenticator code')}</label>
      <input
        id="identity-mfa-enroll-code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength="6"
        value={verificationCode}
        onChange={(event) => setVerificationCode(event.target.value)}
        disabled={busy}
        required
      />
      <button className="identity-mfa-button" type="submit" disabled={busy || !verificationCode.trim()}>
        {busy ? t('Please wait…') : t('Verify and enable authenticator')}
      </button>
    </form>}

    {!resolver && enrollmentComplete && <button className="identity-mfa-button" type="button" onClick={() => void continueAfterEnrollment()} disabled={busy}>
      {busy ? t('Please wait…') : t('Sign out and continue')}
    </button>}

    <button className="identity-mfa-cancel" type="button" onClick={() => void cancelMfa()} disabled={busy}>
      {t('Sign out and use another account')}
    </button>
    {error && <p className="identity-mfa-error" role="alert">{error}</p>}
    {message && <p className="identity-mfa-message" role="status">{message}</p>}
    {!resolver && <p className="identity-mfa-note">
      {t('If you lose access to your authenticator, contact the platform administrator for identity-provider recovery. Support cannot bypass the second-factor requirement.')}
    </p>}
  </section>
}
