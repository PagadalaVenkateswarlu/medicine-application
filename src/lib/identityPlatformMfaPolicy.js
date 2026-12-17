function firebaseSignInClaims(claims) {
  const firebase = claims?.firebase
  return firebase && typeof firebase === 'object' ? firebase : {}
}

export function getRequiredMfaStatus(role, claims, enrolledFactors = []) {
  const firebaseClaims = firebaseSignInClaims(claims)
  const factors = Array.isArray(enrolledFactors) ? enrolledFactors : []
  const hasMfaClaim = Boolean(
    firebaseClaims.sign_in_second_factor
    || firebaseClaims.second_factor_identifier,
  )

  if (role === 'platform_admin') {
    if (hasMfaClaim) return 'verified'
    return factors.length ? 'complete-sign-in' : 'enroll'
  }

  if (role !== 'owner' && role !== 'staff') return 'not-required'
  if (firebaseClaims.sign_in_second_factor === 'totp') return 'verified'
  if (factors.some((factor) => factor?.factorId === 'totp')) {
    return 'complete-sign-in'
  }
  return 'enroll'
}
