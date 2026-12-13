import { useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { apiRequest } from '../lib/api'
import { openClinicalDeepLink } from '../utils/platformNavigation'
import './MarketParityTools.css'

const CONSENT_NOTICE = 'market-parity-push-v1'
const DEVICE_KEY = 'med_push_device_id_v1'
const LOCAL_DEMO = import.meta.env.VITE_DEMO_BUILD === 'true'
  || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'

function getDeviceId() {
  let deviceId = localStorage.getItem(DEVICE_KEY)
  if (!deviceId) {
    deviceId = crypto.randomUUID()
    localStorage.setItem(DEVICE_KEY, deviceId)
  }
  return deviceId
}

export default function PushNotificationsOptIn({ isAuthenticated = false }) {
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const listeners = useRef([])
  const isNative = Capacitor.isNativePlatform()

  async function enable() {
    setError('')
    setStatus('')
    if (LOCAL_DEMO) {
      setStatus('Push registration is disabled in isolated demo mode.')
      return
    }
    if (!isNative) {
      setError('Push notifications require the installed iOS or Android app.')
      return
    }
    if (!isAuthenticated) {
      setError('Sign in with a verified customer account first.')
      return
    }
    try {
      const permission = await PushNotifications.checkPermissions()
      const result = permission.receive === 'granted'
        ? permission
        : await PushNotifications.requestPermissions()
      if (result.receive !== 'granted') throw new Error('Notification permission was not granted.')
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'push_notifications', granted: true, notice_version: CONSENT_NOTICE },
      })

      await Promise.all(listeners.current.map((listener) => listener.remove()))
      listeners.current = []
      const registrationListener = await PushNotifications.addListener('registration', async ({ value }) => {
        try {
          await apiRequest('/api/push/devices', {
            method: 'POST',
            body: {
              device_id: getDeviceId(),
              platform: Capacitor.getPlatform(),
              token: value,
              consent_confirmed: true,
            },
          })
          setStatus('This device is registered. Notifications contain generic, non-medical text.')
        } catch (registrationError) {
          setError(registrationError.message || 'Device registration failed.')
        }
      })
      const failureListener = await PushNotifications.addListener('registrationError', (event) => {
        setError(event.error || 'Native push registration failed.')
      })
      const actionListener = await PushNotifications.addListener(
        'pushNotificationActionPerformed',
        (event) => {
          const data = event.notification?.data || {}
          if (typeof data.tab === 'string' || typeof data.profile === 'string') {
            openClinicalDeepLink({
              tab: typeof data.tab === 'string' ? data.tab : '',
              profile: typeof data.profile === 'string' ? data.profile : '',
              route: ['/shop', '/cabinet', '/health-hub', '/account'].includes(data.route)
                ? data.route
                : '/health-hub',
            })
          }
        },
      )
      listeners.current.push(registrationListener, failureListener, actionListener)
      setStatus('Waiting for secure device registration…')
      await PushNotifications.register()
    } catch (registrationError) {
      await Promise.all(listeners.current.map((listener) => listener.remove()))
      listeners.current = []
      setError(registrationError.message || 'Could not enable push notifications.')
    }
  }

  async function disable() {
    setError('')
    setStatus('')
    try {
      if (isAuthenticated && !LOCAL_DEMO) {
        await apiRequest('/api/customer/consents', {
          method: 'PUT',
          body: { purpose: 'push_notifications', granted: false, notice_version: CONSENT_NOTICE },
        })
      }
      await Promise.all(listeners.current.map((listener) => listener.remove()))
      listeners.current = []
      setStatus('Push notification consent was revoked for this device.')
    } catch (revokeError) {
      setError(revokeError.message || 'Could not revoke push registration.')
    }
  }

  return (
    <section className="market-parity-card" aria-labelledby="push-opt-in-title">
      <h2 id="push-opt-in-title">Mobile Notifications</h2>
      <p className="market-parity-notice">
        Optional device registration. Notifications use generic text and never include medicine names, diagnoses, or report values.
      </p>
      <div className="market-parity-actions">
        <button type="button" onClick={enable}>Enable notifications</button>
        <button type="button" className="secondary" onClick={disable}>Revoke consent</button>
      </div>
      {status && <p className="market-parity-muted" role="status">{status}</p>}
      {error && <p className="market-parity-error" role="alert">{error}</p>}
    </section>
  )
}
