import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assertProductionBuildPolicy,
  assertProductionBundlePolicy,
} from './production-build-policy.mjs'

test('allows production builds when local-only flags are disabled', () => {
  assert.doesNotThrow(() => assertProductionBuildPolicy({
    VITE_DEV_AUTH_BYPASS: 'false',
    VITE_DEMO_BUILD: 'false',
    VITE_LOCAL_DEMO_DATA: 'false',
  }))
})

test('blocks production builds when any local-only flag is enabled', () => {
  for (const flag of ['VITE_DEV_AUTH_BYPASS', 'VITE_DEMO_BUILD', 'VITE_LOCAL_DEMO_DATA']) {
    assert.throws(
      () => assertProductionBuildPolicy({ [flag]: 'true' }),
      new RegExp(`${flag} must not be enabled`),
    )
  }
})

test('rejects production assets containing local-only fixture or dev-auth data', () => {
  for (const marker of [
    'localDemoWorkspace',
    'DEMO ONLY - Paracetamol 500 mg',
    'local-dev-owner-session',
  ]) {
    assert.throws(
      () => assertProductionBundlePolicy([{ path: 'assets/app.js', content: marker }]),
      /contains local-only fixture marker/,
    )
  }
})

test('allows production assets without local-only fixture or dev-auth data', () => {
  assert.doesNotThrow(() => assertProductionBundlePolicy([
    { path: 'assets/app.js', content: 'production API and identity client' },
  ]))
})
