#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -x ".venv/bin/python" ]]; then
  echo "FAIL: .venv is missing. Create it with Python 3.12:"
  echo "  uv venv --python 3.12 .venv"
  echo "  uv pip install --python .venv/bin/python -r backend/requirements-dev.txt"
  exit 1
fi

PYTHON_VERSION=$(".venv/bin/python" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
if [[ "$PYTHON_VERSION" != "3.12" && "$PYTHON_VERSION" != "3.13" && "$PYTHON_VERSION" != "3.11" ]]; then
  echo "FAIL: .venv uses Python $PYTHON_VERSION; Python 3.11+ is required."
  exit 1
fi

export PYTHONPATH="${PYTHONPATH:-}:backend"
export DATABASE_URL="${DATABASE_URL:-postgresql+psycopg://test:test@localhost:5432/medicine}"
export APP_ENV="${APP_ENV:-test}"
export GOOGLE_CLOUD_PROJECT="${GOOGLE_CLOUD_PROJECT:-test-project}"

if [[ "$#" -gt 0 ]]; then
  ".venv/bin/python" -m pytest "$@"
else
  ".venv/bin/python" -m pytest backend/tests --cov=backend/app --cov-fail-under=60
fi
