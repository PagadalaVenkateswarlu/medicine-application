import assert from 'node:assert/strict'
import test from 'node:test'
import { getRequiredMfaStatus } from './identityPlatformMfaPolicy.js'

test('store roles require a TOTP claim even when another factor is enrolled', () => {
  assert.equal(getRequiredMfaStatus('owner', { firebase: { sign_in_second_factor: 'totp' } }), 'verified')
  assert.equal(
    getRequiredMfaStatus(
      'staff',
      { firebase: { sign_in_second_factor: 'phone' } },
      [{ factorId: 'totp' }],
    ),
    'complete-sign-in',
  )
})

test('store roles must enroll TOTP before accessing the workspace', () => {
  assert.equal(getRequiredMfaStatus('owner', { firebase: {} }, []), 'enroll')
  assert.equal(
    getRequiredMfaStatus('staff', { firebase: { sign_in_second_factor: 'phone' } }, [{ factorId: 'phone' }]),
    'enroll',
  )
})

test('platform administrators retain their existing any-factor MFA requirement', () => {
  assert.equal(
    getRequiredMfaStatus('platform_admin', { firebase: { sign_in_second_factor: 'phone' } }),
    'verified',
  )
  assert.equal(getRequiredMfaStatus('platform_admin', { firebase: {} }, []), 'enroll')
})
