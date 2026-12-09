import { useEffect, useRef, useState } from 'react'
import {
  linkWithPhoneNumber,
  RecaptchaVerifier,
  reload,
  signInWithPhoneNumber,
} from '@firebase/auth'
import { getIdentityPlatformErrorMessage, identityPlatformAuth } from './lib/identityPlatform'
import { useLocalization } from './lib/localization'
import './PhoneVerification.css'

function formatMessage(message, values) {
  return message.replace(/\{(\w+)\}/g, (placeholder, key) => (
    Object.hasOwn(values, key) ? String(values[key]) : placeholder
  ))
}

function phoneErrorMessage(error, t) {
  const code = typeof error?.code === 'string' ? error.code : ''
  if (code === 'auth/credential-already-in-use' || code === 'auth/phone-number-already-exists') {
    return t('That phone number is already linked to another account. Sign in to the account that owns it or use a different number.')
  }
  if (code === 'auth/invalid-verification-code') {
    return t('That verification code is incorrect. Check the latest SMS and try again.')
  }
  if (code === 'auth/code-expired' || code === 'auth/session-expired') {
    return t('That verification code has expired. Request a new code and try again.')
  }
  if (code === 'auth/requires-recent-login') {
    return t('For your security, sign out and sign back in before linking a phone number.')
  }
  if (code === 'auth/operation-not-allowed') {
    return t('Phone sign-in is not enabled for this Identity Platform project. Ask its administrator to enable the phone provider.')
  }
  if (code === 'auth/invalid-phone-number') {
    return t('Enter a valid phone number in international format, for example +919876543210.')
  }
  return getIdentityPlatformErrorMessage(error, t)
}

export default function PhoneVerification({ user, onClose }) {
  const { t } = useLocalization()
  const captchaContainer = useRef(null)
  const verifier = useRef(null)
  const onCloseRef = useRef(onClose)
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '')
  const [verificationCode, setVerificationCode] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const [verifiedPhone, setVerifiedPhone] = useState(user?.phoneNumber || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      verifier.current?.clear()
      verifier.current = null
    }
  }, [])

  async function sendCode(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!user || !identityPlatformAuth || user.uid !== identityPlatformAuth.currentUser?.uid) {
      setError(t('Your sign-in session is no longer active. Sign in again before linking a phone.'))
      return
    }
    const normalizedPhone = phoneNumber.trim().replace(/[\s()-]/g, '')
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError(t('Enter a valid phone number in international format, for example +919876543210.'))
      return
    }

    setBusy(true)
    try {
      verifier.current?.clear()
      verifier.current = new RecaptchaVerifier(identityPlatformAuth, captchaContainer.current, {
        size: 'normal',
      })
      const result = await linkWithPhoneNumber(user, normalizedPhone, verifier.current)
      setConfirmation(result)
      setPhoneNumber(normalizedPhone)
      setMessage(formatMessage(t('A verification code was sent to {phoneNumber}.'), { phoneNumber: normalizedPhone }))
    } catch (sendError) {
      verifier.current?.clear()
      verifier.current = null
      setError(phoneErrorMessage(sendError, t))
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event) {
    event.preventDefault()
    if (!confirmation) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const credential = await confirmation.confirm(verificationCode.trim())
      await reload(credential.user)
      await credential.user.getIdToken(true)
      setVerifiedPhone(credential.user.phoneNumber || phoneNumber)
      setConfirmation(null)
      setMessage(t('Phone number verified and linked to this account.'))
      verifier.current?.clear()
      verifier.current = null
    } catch (verifyError) {
      setError(phoneErrorMessage(verifyError, t))
    } finally {
      setBusy(false)
    }
  }

  return <div className="phone-verification-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section className="phone-verification-dialog" role="dialog" aria-modal="true" aria-labelledby="phone-verification-title">
      <button className="phone-verification-close" type="button" onClick={onClose} aria-label={t('Close phone verification')}>×</button>
      <p className="phone-verification-eyebrow">{t('ACCOUNT SECURITY')}</p>
      <h2 id="phone-verification-title">{t('Phone verification')}</h2>
      <p className="phone-verification-description">{t('Link a phone number with a one-time code. Your current email sign-in and account permissions remain unchanged.')}</p>
      {verifiedPhone ? <p className="phone-verification-status" role="status">{t('Verified phone:')} <strong>{verifiedPhone}</strong></p> : <form onSubmit={confirmation ? verifyCode : sendCode}>
        <label htmlFor="phone-verification-number">{t('Phone number')}</label>
        <input
          id="phone-verification-number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+919876543210"
          value={phoneNumber}
          onChange={(event) => setPhoneNumber(event.target.value)}
          disabled={busy || Boolean(confirmation)}
          required
        />
        {confirmation && <>
          <label htmlFor="phone-verification-code">{t('One-time code')}</label>
          <input
            id="phone-verification-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={verificationCode}
            onChange={(event) => setVerificationCode(event.target.value)}
            disabled={busy}
            required
          />
        </>}
        <div ref={captchaContainer} className="phone-verification-captcha" />
        {error && <p className="phone-verification-error" role="alert">{error}</p>}
        {message && <p className="phone-verification-message" role="status">{message}</p>}
        <button className="phone-verification-submit" type="submit" disabled={busy || (confirmation && !verificationCode.trim())}>
          {busy ? t('Please wait…') : confirmation ? t('Verify and link phone') : t('Send verification code')}
        </button>
        {confirmation && <button className="phone-verification-resend" type="button" onClick={() => {
          setConfirmation(null)
          setVerificationCode('')
          setMessage('')
          setError('')
        }} disabled={busy}>{t('Use another number')}</button>}
      </form>}
      {verifiedPhone && message && <p className="phone-verification-message" role="status">{message}</p>}
      <p className="phone-verification-note">{t('SMS verification is subject to Identity Platform provider settings, country policy, and quotas. Your phone number is managed by the identity provider and is not added to store or order records by this step.')}</p>
    </section>
  </div>
}

export function PhoneOtpSignIn({
  identityConfigured = true,
  onAuthAttempt = () => {},
  onClose,
  onSuccess = () => {},
  onContinueAsMock,
  variant = 'default',
}) {
  const { t } = useLocalization()
  const captchaContainer = useRef(null)
  const verifier = useRef(null)
  const onCloseRef = useRef(onClose)
  const [phoneNumber, setPhoneNumber] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      verifier.current?.clear()
      verifier.current = null
    }
  }, [])

  async function sendCode(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!identityPlatformAuth || !identityConfigured) {
      setError(t('Secure phone sign-in is unavailable until Google Identity Platform is configured.'))
      return
    }
    const normalizedPhone = phoneNumber.trim().replace(/[\s()-]/g, '')
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError(t('Enter a valid phone number in international format, for example +919876543210.'))
      return
    }

    setBusy(true)
    try {
      verifier.current?.clear()
      verifier.current = new RecaptchaVerifier(identityPlatformAuth, captchaContainer.current, {
        size: 'normal',
      })
      const result = await signInWithPhoneNumber(identityPlatformAuth, normalizedPhone, verifier.current)
      setConfirmation(result)
      setPhoneNumber(normalizedPhone)
      setMessage(formatMessage(t('A verification code was sent to {phoneNumber}.'), { phoneNumber: normalizedPhone }))
    } catch (sendError) {
      verifier.current?.clear()
      verifier.current = null
      setError(phoneErrorMessage(sendError, t))
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event) {
    event.preventDefault()
    if (!confirmation) return
    setBusy(true)
    setError('')
    setMessage('')
    onAuthAttempt(true)
    try {
      const credential = await confirmation.confirm(verificationCode.trim())
      const signedInUser = credential.user
      if (!signedInUser.phoneNumber) {
        throw new Error(t('Identity Platform did not return a verified phone number. Try signing in again.'))
      }
      await signedInUser.getIdToken(true)
      onAuthAttempt(false)
      await onSuccess(signedInUser)
      onClose()
      setConfirmation(null)
      setVerificationCode('')
      setMessage('')
      verifier.current?.clear()
      verifier.current = null
    } catch (verifyError) {
      setError(phoneErrorMessage(verifyError, t))
    } finally {
      onAuthAttempt(false)
      setBusy(false)
    }
  }

  return <div className={`phone-verification-backdrop${variant === 'berry' ? ' is-berry' : ''}`} onMouseDown={(event) => {
    if (!busy && event.target === event.currentTarget) onClose()
  }}>
    <section className="phone-verification-dialog" role="dialog" aria-modal="true" aria-labelledby="phone-otp-signin-title">
      <button className="phone-verification-close" type="button" onClick={onClose} aria-label={t('Close phone sign-in')} disabled={busy}>×</button>
      <p className="phone-verification-eyebrow">{t('SECURE SIGN IN')}</p>
      <h2 id="phone-otp-signin-title">{t('Sign in with phone OTP')}</h2>
      <p className="phone-verification-description">{t('Enter your mobile number to receive a one-time code. A customer account is created securely the first time you verify your number.')}</p>
      <form onSubmit={confirmation ? verifyCode : sendCode}>
        <label htmlFor="phone-otp-signin-number">{t('Phone number')}</label>
        <input
          id="phone-otp-signin-number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+91 98765 43210"
          autoFocus
          aria-describedby="phone-otp-signin-help"
          value={phoneNumber}
          onChange={(event) => setPhoneNumber(event.target.value)}
          disabled={busy || Boolean(confirmation) || !identityConfigured}
          required
        />
        {confirmation && <>
          <label htmlFor="phone-otp-signin-code">{t('One-time code')}</label>
          <input
            id="phone-otp-signin-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={verificationCode}
            onChange={(event) => setVerificationCode(event.target.value)}
            disabled={busy}
            required
          />
        </>}
        {identityConfigured && <div ref={captchaContainer} className="phone-verification-captcha" />}
        {error && <p className="phone-verification-error" role="alert">{error}</p>}
        {message && <p className="phone-verification-message" role="status">{message}</p>}
        <button className="phone-verification-submit" type="submit" disabled={busy || !identityConfigured || (confirmation && !verificationCode.trim())}>
          {busy ? t('Please wait…') : !identityConfigured ? t('Unavailable') : confirmation ? t('Verify and sign in') : t('Send verification code')}
        </button>
        {confirmation && <button className="phone-verification-resend" type="button" onClick={() => {
          setConfirmation(null)
          setVerificationCode('')
          setMessage('')
          setError('')
        }} disabled={busy}>{t('Use another number')}</button>}
      </form>
      {!identityConfigured && <p className="phone-verification-error" role="alert">{t('Secure phone sign-in is unavailable until Google Identity Platform is configured.')}</p>}
      {onContinueAsMock && <div className="phone-verification-demo">
        <button className="phone-verification-resend" type="button" onClick={onContinueAsMock} disabled={busy}>{t('Continue as mock customer')}</button>
      </div>}
      <p className="phone-verification-note" id="phone-otp-signin-help">{t("SMS availability depends on Identity Platform's phone provider, country policy, reCAPTCHA configuration, and quotas. Your phone number is verified by the identity provider.")}</p>
      <p className="phone-verification-policy">
        {t('By signing in you agree to our')}{' '}
        <a href="/compliance.html#terms">{t('Terms and conditions')}</a>{' '}
        {t('and')}{' '}
        <a href="/compliance.html#privacy">{t('Privacy Policy')}</a>.
      </p>
    </section>
  </div>
}
