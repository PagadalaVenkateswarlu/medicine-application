import { useEffect, useRef, useState } from 'react'
import {
  linkWithPhoneNumber,
  RecaptchaVerifier,
  reload,
  signInWithPhoneNumber,
  signOut,
} from '@firebase/auth'
import { ArrowLeft, ArrowRight, ChevronDown, HeartPulse, MapPin, Pill, Store, X } from 'lucide-react'
import { getIdentityPlatformErrorMessage, identityPlatformAuth } from './lib/identityPlatform'
import { normalizePhoneNumber, phoneCountryOptions } from './lib/internationalPhone'
import { useLocalization } from './lib/localization'
import './PhoneVerification.css'

const phoneOtpResendDelayMs = 30_000

function getPhoneRecaptchaVerifier(auth, captchaContainer, verifier, t) {
  if (verifier.current) return verifier.current
  if (!captchaContainer.current) {
    throw new Error(t('The phone verification form is not ready. Reload the page and try again.'))
  }
  verifier.current = new RecaptchaVerifier(auth, captchaContainer.current, {
    size: 'invisible',
  })
  return verifier.current
}

function CountryPhoneField({
  countryCode,
  disabled,
  id,
  onCountryChange,
  onPhoneChange,
  phoneNumber,
  t,
  autoFocus = false,
  compact = false,
}) {
  const selectedCountry = phoneCountryOptions.find((country) => country.countryCode === countryCode)
  const countryId = `${id}-country`
  const phoneId = `${id}-number`

  if (compact) return <>
    <label htmlFor={phoneId}>{t('Phone number')}</label>
    <div className="phone-number-inline-field">
      <div className="phone-number-inline-country">
        <span>{selectedCountry?.callingCode}</span>
        <ChevronDown size={16} aria-hidden="true" />
        <select
          id={countryId}
          autoComplete="country"
          aria-label={t('Country and calling code')}
          value={countryCode}
          onChange={(event) => onCountryChange(event.target.value)}
          disabled={disabled}
          required
        >
          {phoneCountryOptions.map((country) => <option key={country.countryCode} value={country.countryCode}>
            {country.name} ({country.callingCode})
          </option>)}
        </select>
      </div>
      <input
        id={phoneId}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder={t('Enter phone number')}
        autoFocus={autoFocus}
        value={phoneNumber}
        onChange={(event) => onPhoneChange(event.target.value)}
        disabled={disabled}
        required
      />
    </div>
  </>

  return <>
    <label htmlFor={countryId}>{t('Country and calling code')}</label>
    <div className="phone-number-country-row">
      <select
        id={countryId}
        autoComplete="country"
        value={countryCode}
        onChange={(event) => onCountryChange(event.target.value)}
        disabled={disabled}
        required
      >
        {phoneCountryOptions.map((country) => <option key={country.countryCode} value={country.countryCode}>
          {country.name}
        </option>)}
      </select>
      <span className="phone-number-calling-code" aria-label={`${t('Calling code')} ${selectedCountry?.callingCode || ''}`}>
        {selectedCountry?.callingCode}
      </span>
    </div>
    <label htmlFor={phoneId}>{t('Phone number')}</label>
    <input
      id={phoneId}
      type="tel"
      inputMode="tel"
      autoComplete="tel-national"
      placeholder={t('Phone number')}
      autoFocus={autoFocus}
      value={phoneNumber}
      onChange={(event) => onPhoneChange(event.target.value)}
      disabled={disabled}
      required
    />
  </>
}

function formatMessage(message, values) {
  return message.replace(/\{(\w+)\}/g, (placeholder, key) => (
    Object.hasOwn(values, key) ? String(values[key]) : placeholder
  ))
}

function phoneErrorMessage(error, t) {
  const code = typeof error?.code === 'string' ? error.code : ''
  if (['auth/captcha-check-failed', 'auth/invalid-app-credential', 'auth/missing-app-credential'].includes(code)) {
    return t('Google could not verify this browser for phone sign-in. Your number may be valid, but web phone OTP does not allow localhost as a hosted domain. Use an authorized HTTPS site and allow its hostname in Identity Platform and the web API key restrictions.')
  }
  if (code === 'auth/quota-exceeded' || code === 'auth/billing-not-enabled') {
    return t("Identity Platform blocked SMS delivery because this project's SMS quota or billing is unavailable. Check the project quota and billing before retrying.")
  }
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
    return t('Enter a valid phone number for the selected country.')
  }
  return getIdentityPlatformErrorMessage(error, t)
}

export default function PhoneVerification({ user, onClose }) {
  const { t } = useLocalization()
  const captchaContainer = useRef(null)
  const verifier = useRef(null)
  const requestInFlight = useRef(false)
  const onCloseRef = useRef(onClose)
  const [phoneCountry, setPhoneCountry] = useState('IN')
  const [phoneNumber, setPhoneNumber] = useState('')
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
    if (requestInFlight.current) return
    setError('')
    setMessage('')
    if (!user || !identityPlatformAuth || user.uid !== identityPlatformAuth.currentUser?.uid) {
      setError(t('Your sign-in session is no longer active. Sign in again before linking a phone.'))
      return
    }
    const normalizedPhone = normalizePhoneNumber(phoneCountry, phoneNumber)
    if (!normalizedPhone) {
      setError(t('Enter a valid phone number for the selected country.'))
      return
    }

    requestInFlight.current = true
    setBusy(true)
    try {
      const appVerifier = getPhoneRecaptchaVerifier(identityPlatformAuth, captchaContainer, verifier, t)
      const result = await linkWithPhoneNumber(user, normalizedPhone, appVerifier)
      setConfirmation(result)
      setMessage(formatMessage(t('A verification code was sent to {phoneNumber}.'), { phoneNumber: normalizedPhone }))
    } catch (sendError) {
      setError(phoneErrorMessage(sendError, t))
    } finally {
      requestInFlight.current = false
      setBusy(false)
    }
  }

  async function verifyCode(event) {
    event.preventDefault()
    if (!confirmation || !verificationCode.trim() || requestInFlight.current) return
    requestInFlight.current = true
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
      requestInFlight.current = false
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
        <CountryPhoneField
          id="phone-verification"
          countryCode={phoneCountry}
          onCountryChange={setPhoneCountry}
          phoneNumber={phoneNumber}
          onPhoneChange={setPhoneNumber}
          t={t}
          disabled={busy || Boolean(confirmation)}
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
  onSignUp,
  onContinueAsMock,
  pendingUser = null,
  sessionError = '',
  variant = 'default',
}) {
  const { t } = useLocalization()
  const captchaContainer = useRef(null)
  const verifier = useRef(null)
  const requestInFlight = useRef(false)
  const onCloseRef = useRef(onClose)
  const [phoneCountry, setPhoneCountry] = useState('IN')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const [verifiedUser, setVerifiedUser] = useState(null)
  const [pendingAccountInfo, setPendingAccountInfo] = useState(null)
  const [registrationRequired, setRegistrationRequired] = useState(false)
  const [signupMode, setSignupMode] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [resendAvailableAt, setResendAvailableAt] = useState(0)
  const [clock, setClock] = useState(() => Date.now())
  const hasPendingPhoneSession = Boolean(
    pendingUser?.phoneNumber
    && pendingUser.uid === identityPlatformAuth?.currentUser?.uid
    && !confirmation
    && !verifiedUser,
  )
  const pendingPhoneRole = pendingAccountInfo && pendingAccountInfo.uid === pendingUser?.uid
    ? pendingAccountInfo.role
    : undefined
  const pendingPhoneNeedsRegistration = hasPendingPhoneSession && pendingPhoneRole === null
  const pendingPhoneRoleLoading = hasPendingPhoneSession && pendingPhoneRole === undefined
  const registrationUser = registrationRequired && verifiedUser
    ? verifiedUser
    : pendingPhoneNeedsRegistration ? pendingUser : null
  const collectSignupDetails = variant === 'customer-login'
    && signupMode
    && !confirmation
    && !verifiedUser
    && !hasPendingPhoneSession
  const hasValidCustomerName = Boolean(firstName.trim() && lastName.trim())
  const registrationMessage = registrationUser?.phoneNumber
    ? formatMessage(
      t('Phone number {phoneNumber} verified. Complete your profile to create your customer account.'),
      { phoneNumber: registrationUser.phoneNumber },
    )
    : t('Phone number verified. Complete your profile to create your customer account.')
  const hasValidPhoneNumber = Boolean(normalizePhoneNumber(phoneCountry, phoneNumber))
  const resendSeconds = confirmation
    ? Math.max(0, Math.ceil((resendAvailableAt - clock) / 1000))
    : 0

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!confirmation) return undefined
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [confirmation])

  useEffect(() => {
    if (!hasPendingPhoneSession) return undefined
    let active = true
    void pendingUser.getIdTokenResult(true).then((token) => {
      if (active) setPendingAccountInfo({ uid: pendingUser.uid, role: token.claims.store_role ?? null })
    }).catch((claimError) => {
      if (active) setError(phoneErrorMessage(claimError, t))
    })
    return () => { active = false }
  }, [hasPendingPhoneSession, pendingUser, t])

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
    if (requestInFlight.current) return
    setError('')
    setMessage('')
    if (!identityPlatformAuth || !identityConfigured) {
      setError(t('Secure phone sign-in is unavailable until Google Identity Platform is configured.'))
      return
    }
    const normalizedPhone = normalizePhoneNumber(phoneCountry, phoneNumber)
    if (!normalizedPhone) {
      setError(t('Enter a valid phone number for the selected country.'))
      return
    }
    if (collectSignupDetails && !hasValidCustomerName) {
      setError(t('Enter both your first and last name.'))
      return
    }

    requestInFlight.current = true
    setBusy(true)
    try {
      const appVerifier = getPhoneRecaptchaVerifier(identityPlatformAuth, captchaContainer, verifier, t)
      const result = await signInWithPhoneNumber(identityPlatformAuth, normalizedPhone, appVerifier)
      setConfirmation(result)
      setResendAvailableAt(Date.now() + phoneOtpResendDelayMs)
      setMessage(formatMessage(t('A verification code was sent to {phoneNumber}.'), { phoneNumber: normalizedPhone }))
    } catch (sendError) {
      setError(phoneErrorMessage(sendError, t))
    } finally {
      requestInFlight.current = false
      setBusy(false)
    }
  }

  async function resendCode(event) {
    event.preventDefault()
    if (!confirmation || resendSeconds > 0 || requestInFlight.current) return
    const normalizedPhone = normalizePhoneNumber(phoneCountry, phoneNumber)
    if (!identityPlatformAuth || !normalizedPhone) {
      setError(t('Enter a valid phone number for the selected country.'))
      return
    }

    requestInFlight.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const appVerifier = getPhoneRecaptchaVerifier(identityPlatformAuth, captchaContainer, verifier, t)
      const result = await signInWithPhoneNumber(identityPlatformAuth, normalizedPhone, appVerifier)
      setConfirmation(result)
      setVerificationCode('')
      setResendAvailableAt(Date.now() + phoneOtpResendDelayMs)
      setMessage(formatMessage(t('A verification code was sent to {phoneNumber}.'), { phoneNumber: normalizedPhone }))
    } catch (sendError) {
      setError(phoneErrorMessage(sendError, t))
    } finally {
      requestInFlight.current = false
      setBusy(false)
    }
  }

  async function completeSignIn(user) {
    if (requestInFlight.current) return
    requestInFlight.current = true
    setBusy(true)
    onAuthAttempt(true)
    setError('')
    try {
      await onSuccess(user)
      onClose()
      setConfirmation(null)
      setVerifiedUser(null)
      setVerificationCode('')
      setMessage('')
      verifier.current?.clear()
      verifier.current = null
    } catch (completionError) {
      setError(completionError instanceof Error
        ? completionError.message
        : t('Google Identity Platform could not complete authentication. Check the project configuration and try again.'))
    } finally {
      onAuthAttempt(false)
      requestInFlight.current = false
      setBusy(false)
    }
  }

  async function completeCustomerRegistration(event) {
    event.preventDefault()
    if (!registrationUser || requestInFlight.current) return
    const normalizedFirstName = firstName.trim()
    const normalizedLastName = lastName.trim()
    if (!normalizedFirstName || !normalizedLastName) {
      setError(t('Enter both your first and last name.'))
      return
    }

    requestInFlight.current = true
    setBusy(true)
    onAuthAttempt(true)
    setError('')
    try {
      if (!onSignUp) throw new Error(t('Customer registration is unavailable.'))
      await onSignUp(registrationUser, {
        firstName: normalizedFirstName,
        lastName: normalizedLastName,
      })
      onClose()
      setConfirmation(null)
      setVerifiedUser(null)
      setRegistrationRequired(false)
      setVerificationCode('')
      setMessage('')
      verifier.current?.clear()
      verifier.current = null
    } catch (registrationError) {
      setError(registrationError instanceof Error
        ? registrationError.message
        : t('Could not create your customer account.'))
    } finally {
      onAuthAttempt(false)
      requestInFlight.current = false
      setBusy(false)
    }
  }

  async function verifyCode(event) {
    event.preventDefault()
    if (!confirmation || !verificationCode.trim() || requestInFlight.current) return
    requestInFlight.current = true
    setBusy(true)
    setError('')
    setMessage('')
    onAuthAttempt(true)
    let phoneVerified = false
    try {
      const credential = await confirmation.confirm(verificationCode.trim())
      const signedInUser = credential.user
      if (!signedInUser.phoneNumber) {
        throw new Error(t('Identity Platform did not return a verified phone number. Try signing in again.'))
      }
      const token = await signedInUser.getIdTokenResult(true)
      phoneVerified = true
      setVerifiedUser(signedInUser)
      verifier.current?.clear()
      verifier.current = null
      if (token.claims.store_role == null) {
        setRegistrationRequired(true)
        if (signupMode) {
          const customerProfile = {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
          }
          if (!customerProfile.firstName || !customerProfile.lastName || !onSignUp) {
            setMessage(t('Phone number verified. Complete your profile to create your customer account.'))
            return
          }
          await onSignUp(signedInUser, customerProfile)
          onClose()
          setConfirmation(null)
          setVerifiedUser(null)
          setRegistrationRequired(false)
          setVerificationCode('')
          setMessage('')
          return
        }
        setMessage(t('Phone number verified. Complete your profile to create your customer account.'))
        return
      }
      setMessage(t('Phone number verified.'))
      await onSuccess(signedInUser)
      onClose()
      setConfirmation(null)
      setVerifiedUser(null)
      setRegistrationRequired(false)
      setVerificationCode('')
      setMessage('')
    } catch (verifyError) {
      setError(phoneVerified
        ? verifyError instanceof Error ? verifyError.message : t('Could not complete customer sign-in.')
        : phoneErrorMessage(verifyError, t))
    } finally {
      onAuthAttempt(false)
      requestInFlight.current = false
      setBusy(false)
    }
  }

  async function retrySignIn(event) {
    event.preventDefault()
    if (verifiedUser) await completeSignIn(verifiedUser)
  }

  async function resumeSignIn(event) {
    event.preventDefault()
    if (hasPendingPhoneSession && pendingPhoneRole === 'customer') await completeSignIn(pendingUser)
  }

  async function useDifferentNumber() {
    if (!identityPlatformAuth || requestInFlight.current) return
    requestInFlight.current = true
    setBusy(true)
    setError('')
    try {
      await signOut(identityPlatformAuth)
      setPendingAccountInfo(null)
      setVerifiedUser(null)
      setRegistrationRequired(false)
      setFirstName('')
      setLastName('')
      setConfirmation(null)
      setVerificationCode('')
      setResendAvailableAt(0)
      setMessage('')
    } catch (signOutError) {
      setError(phoneErrorMessage(signOutError, t))
    } finally {
      requestInFlight.current = false
      setBusy(false)
    }
  }

  function handleDialogBack() {
    if (busy) return
    if (confirmation && !verifiedUser) {
      setConfirmation(null)
      setVerificationCode('')
      setResendAvailableAt(0)
      setMessage('')
      setError('')
      return
    }
    onClose()
  }

  const variantClassName = variant === 'berry'
    ? ' is-berry'
    : variant === 'customer-login' ? ' is-customer-login' : ''

  return <div className={`phone-verification-backdrop${variantClassName}`} onMouseDown={(event) => {
    if (!busy && event.target === event.currentTarget) onClose()
  }}>
    <section className="phone-verification-dialog" role="dialog" aria-modal="true" aria-labelledby="phone-otp-signin-title">
      {variant === 'customer-login' ? <div className="phone-signin-topbar">
        <button className="phone-signin-back" type="button" onClick={handleDialogBack} aria-label={t('Back')} disabled={busy} autoFocus>
          <ArrowLeft size={22} aria-hidden="true" />
        </button>
        <div className="phone-signin-brand" aria-label="MedVaidya">
          <span className="phone-signin-brand-mark">M</span>
          <strong>MedVaidya</strong>
        </div>
        <button className="phone-signin-close" type="button" onClick={onClose} aria-label={t('Close phone sign-in')} disabled={busy}>
          <X size={22} aria-hidden="true" />
        </button>
      </div> : <button className="phone-verification-close" type="button" onClick={onClose} aria-label={t('Close phone sign-in')} disabled={busy}>×</button>}
      {variant === 'customer-login' && <div className="phone-signin-illustration" aria-hidden="true">
        <div className="phone-signin-illustration-orbit phone-signin-illustration-orbit-one" />
        <div className="phone-signin-illustration-orbit phone-signin-illustration-orbit-two" />
        <div className="phone-signin-illustration-store"><Store size={32} /></div>
        <div className="phone-signin-illustration-heart"><HeartPulse size={25} /></div>
        <div className="phone-signin-illustration-pill"><Pill size={21} /></div>
        <div className="phone-signin-illustration-pin"><MapPin size={21} /></div>
      </div>}
      {variant === 'customer-login' && <div
        className="phone-signin-progress"
        role="progressbar"
        aria-label={confirmation ? t('One-time code') : t('Phone number')}
        aria-valuemin={1}
        aria-valuemax={2}
        aria-valuenow={confirmation ? 2 : 1}
      >
        <span className={!confirmation ? 'is-current' : 'is-complete'} />
        <span className={confirmation ? 'is-current' : ''} />
      </div>}
      {variant !== 'customer-login' && <p className="phone-verification-eyebrow">{t('SECURE SIGN IN')}</p>}
      <h2 id="phone-otp-signin-title">{confirmation
        ? t('Verify your phone number')
        : registrationUser || collectSignupDetails
          ? t('Create customer account')
          : variant === 'customer-login' ? t('Sign in to your account') : t('Sign in with phone OTP')}</h2>
      {sessionError && !error && <p className="phone-verification-error" role="alert">{sessionError}</p>}
      {registrationUser ? <form onSubmit={completeCustomerRegistration}>
        <p className="phone-verification-message" role="status">{registrationMessage}</p>
        <label htmlFor="phone-otp-first-name">{t('First name')}</label>
        <input
          id="phone-otp-first-name"
          type="text"
          autoComplete="given-name"
          maxLength={100}
          autoFocus
          value={firstName}
          onChange={(event) => setFirstName(event.target.value)}
          disabled={busy}
          required
        />
        <label htmlFor="phone-otp-last-name">{t('Last name')}</label>
        <input
          id="phone-otp-last-name"
          type="text"
          autoComplete="family-name"
          maxLength={100}
          value={lastName}
          onChange={(event) => setLastName(event.target.value)}
          disabled={busy}
          required
        />
        {error && <p className="phone-verification-error" role="alert">{error}</p>}
        <button className="phone-verification-submit" type="submit" disabled={busy || !firstName.trim() || !lastName.trim()}>
          <span>{busy ? t('Please wait…') : t('Create customer account')}</span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form> : hasPendingPhoneSession ? <form onSubmit={resumeSignIn}>
        {pendingPhoneRoleLoading ? <p className="phone-verification-message" role="status">{t('Checking your account…')}</p> : <>
          <p className="phone-verification-message" role="status">{pendingPhoneRole === 'customer' ? t('Phone number verified.') : t('This phone number is assigned to a different account type.')}</p>
          {pendingPhoneRole === 'customer' && <button className="phone-verification-submit" type="submit" disabled={busy}>
            {busy ? t('Please wait…') : t('Continue')}
          </button>}
          {pendingPhoneRole !== 'customer' && <button className="phone-verification-resend" type="button" onClick={useDifferentNumber} disabled={busy}>{t('Use another number')}</button>}
        </>}
        {error && <p className="phone-verification-error" role="alert">{error}</p>}
      </form> : <form noValidate={variant === 'customer-login'} onSubmit={verifiedUser ? retrySignIn : confirmation ? verifyCode : sendCode}>
        {collectSignupDetails && <>
          <label htmlFor="phone-otp-first-name">{t('First name')}</label>
          <input
            id="phone-otp-first-name"
            type="text"
            autoComplete="given-name"
            maxLength={100}
            autoFocus
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            disabled={busy}
            required
          />
          <label htmlFor="phone-otp-last-name">{t('Last name')}</label>
          <input
            id="phone-otp-last-name"
            type="text"
            autoComplete="family-name"
            maxLength={100}
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            disabled={busy}
            required
          />
        </>}
        <CountryPhoneField
          id="phone-otp-signin"
          countryCode={phoneCountry}
          onCountryChange={setPhoneCountry}
          phoneNumber={phoneNumber}
          onPhoneChange={setPhoneNumber}
          t={t}
          disabled={busy || Boolean(confirmation) || !identityConfigured}
          compact={variant === 'customer-login'}
        />
        {confirmation && !verifiedUser && <>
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
        <button className="phone-verification-submit" type="submit" disabled={busy || !identityConfigured || (!confirmation && !verifiedUser && !hasValidPhoneNumber) || (collectSignupDetails && !hasValidCustomerName) || (confirmation && !verifiedUser && !verificationCode.trim())}>
          <span>{busy ? t('Please wait…') : !identityConfigured ? t('Unavailable') : verifiedUser ? t('Continue') : confirmation ? t('Verify and sign in') : signupMode ? t('Send verification code') : t('Continue')}</span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        {confirmation && !verifiedUser && <button className="phone-verification-resend" type="button" onClick={resendCode} disabled={busy || resendSeconds > 0}>
          {resendSeconds > 0 ? formatMessage(t('Resend code in {seconds}s'), { seconds: resendSeconds }) : t('Resend code')}
        </button>}
        {variant === 'customer-login' && !confirmation && !verifiedUser && !hasPendingPhoneSession && <button
          className="phone-otp-signin-link"
          type="button"
          onClick={() => {
            setSignupMode((current) => !current)
            setFirstName('')
            setLastName('')
            setError('')
            setMessage('')
          }}
          disabled={busy}
        >
          {signupMode ? t('Already have an account? Sign in') : t('New to MedVaidya? Create account')}
        </button>}
      </form>}
      {!identityConfigured && <p className="phone-verification-error" role="alert">{t('Secure phone sign-in is unavailable until Google Identity Platform is configured.')}</p>}
      {onContinueAsMock && <div className="phone-verification-demo">
        <button className="phone-verification-resend" type="button" onClick={onContinueAsMock} disabled={busy}>{t('Continue as mock customer')}</button>
      </div>}
      <p className="phone-verification-policy">
        {t('By signing in you agree to our')}{' '}
        <a href="/legal.html#terms">{t('Terms and conditions')}</a>{' '}
        {t('and')}{' '}
        <a href="/legal.html#privacy">{t('Privacy Policy')}</a>.
      </p>
    </section>
  </div>
}
