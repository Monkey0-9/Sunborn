#!/usr/bin/env bash
# Sunborn Local BYOK 1-Click Unix/macOS Desktop Launcher
# Launches sunborn-gateway in local loopback mode and opens /cockpit.

set -euo pipefail

PORT="${SUNBORN_PORT:-8080}"
NO_BROWSER=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port|-p)
      PORT="$2"
      shift 2
      ;;
    --no-browser)
      NO_BROWSER=1
      shift
      ;;
    *)
      shift
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LOCAL_BIN="${HOME}/.local/bin/sunborn-gateway"

if [[ -x "${LOCAL_BIN}" ]]; then
  BIN_PATH="${LOCAL_BIN}"
elif [[ -x "${PROJECT_ROOT}/target/release/sunborn-gateway" ]]; then
  BIN_PATH="${PROJECT_ROOT}/target/release/sunborn-gateway"
elif [[ -x "${PROJECT_ROOT}/target/debug/sunborn-gateway" ]]; then
  BIN_PATH="${PROJECT_ROOT}/target/debug/sunborn-gateway"
else
  echo "Error: sunborn-gateway binary not found. Run scripts/install-sunborn.sh first." >&2
  exit 1
fi

DATA_DIR="${HOME}/.local/share/sunborn"
mkdir -p "${DATA_DIR}"

export SUNBORN_ENV="local"
export SUNBORN_CACHE_BACKEND="memory"
export SUNBORN_VECTOR_BACKEND="memory"
export SUNBORN_DB_BACKEND="memory"
export SUNBORN_KMS_PROVIDER="local"
export SUNBORN_EXECUTION_STORE_PATH="${DATA_DIR}/execution.wal"
export SUNBORN_LEARNING_WAL_PATH="${DATA_DIR}/learning.wal"
export SUNBORN_LOCAL_CACHE_DIR="${DATA_DIR}/cache"

ARGS=("desktop" "--port" "${PORT}")
if [[ "${NO_BROWSER}" -eq 1 ]]; then
  ARGS+=("--no-browser")
fi

exec "${BIN_PATH}" "${ARGS[@]}"
