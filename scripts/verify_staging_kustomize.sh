#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OVERLAY="$ROOT/deploy/overlays/staging"
LEGACY_OVERLAY="$ROOT/deploy/k8s/staging"

# Preserve support for deployments that still use the legacy staging path.
if [ -f "$LEGACY_OVERLAY/kustomization.yaml" ] && [ ! -d "$OVERLAY" ]; then
  OVERLAY="$LEGACY_OVERLAY"
fi

if ! command -v kubectl >/dev/null 2>&1; then
  echo "kubectl is required to verify staging Kustomize output." >&2
  exit 2
fi

OUTPUT="$(kubectl kustomize "$OVERLAY")"

if grep -Eq '__REQUIRED_[A-Z0-9_]+__|YOUR_[A-Z0-9_]+' <<<"$OUTPUT"; then
  echo "Staging Kustomize output contains unresolved placeholders." >&2
  exit 1
fi

if grep -Eq 'VITE_DEV_AUTH_BYPASS:\s*"?true"?|VITE_DEMO_BUILD:\s*"?true"?|VITE_LOCAL_DEMO_DATA:\s*"?true"?|DEV_AUTH_BYPASS:\s*"?true"?|VITE_APP_ENV:\s*"?production"?' <<<"$OUTPUT"; then
  echo "Staging Kustomize output enables a local dev/demo bypass flag." >&2
  exit 1
fi

if ! grep -Eq 'APP_ENV:\s*"?staging"?' <<<"$OUTPUT"; then
  echo "Staging Kustomize output must set APP_ENV to staging." >&2
  exit 1
fi

if grep -E 'ERASURE_EXECUTION_MODE:\s*"?enforce"?|ERASURE_EXECUTION_MODE[^0-9]*enforce' <<<"$OUTPUT" >/dev/null; then
  echo "Staging Kustomize output must not enable enforced erasure." >&2
  exit 1
fi

if grep -Eq '(^|[^a-z])(?:us-[a-z0-9-]+|europe-[a-z0-9-]+|asia-east[0-9]*|asia-northeast[0-9]*)' <<<"$OUTPUT"; then
  echo "Staging Kustomize output contains a non-asia-south1 region." >&2
  exit 1
fi

echo "Staging Kustomize policy checks passed."
