#!/usr/bin/env bash
# =================================================================
# Sunborn Enterprise Control Plane & Gateway Full-Stack Launcher
# =================================================================

set -euo pipefail
cd "$(dirname "$0")/.."

GATEWAY_PID=""
cleanup() {
  if [ -n "${GATEWAY_PID}" ] && kill -0 "${GATEWAY_PID}" 2>/dev/null; then
    echo -e "\nStopping Sunborn Gateway (PID: ${GATEWAY_PID})..."
    kill "${GATEWAY_PID}" 2>/dev/null || true
    wait "${GATEWAY_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

command -v cargo >/dev/null 2>&1 || { echo "Error: 'cargo' not found in PATH. Install Rust from https://rustup.rs" >&2; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Error: 'node' not found in PATH. Install Node.js 20+ from https://nodejs.org" >&2; exit 1; }

echo -e "\033[1;36m=================================================================\033[0m"
echo -e "\033[1;37m   SUNBORN ENTERPRISE CONTROL PLANE & SEMANTIC GATEWAY LAUNCHER  \033[0m"
echo -e "\033[1;36m=================================================================\033[0m"

echo -e "\n\033[1;33m[1/3] Checking Sunborn Gateway (Port 8080)...\033[0m"
if curl -fsS http://127.0.0.1:8080/health 2>/dev/null | grep -q "healthy"; then
  echo -e "\033[1;32m      Sunborn Gateway is already running at http://127.0.0.1:8080\033[0m"
else
  echo -e "\033[1;36m      Building Sunborn Gateway binary...\033[0m"
  cargo build --bin sunborn-gateway
  echo -e "\033[1;36m      Starting Sunborn Gateway Axum Server...\033[0m"
  export SUNBORN_ENV="development"
  export SUNBORN_CACHE_BACKEND="memory"
  export SUNBORN_VECTOR_BACKEND="memory"
  export SUNBORN_DB_BACKEND="memory"
  export SUNBORN_ADMIN_KEY="${SUNBORN_ADMIN_KEY:-admin-secret-dev-key}"
  cargo run --bin sunborn-gateway > /dev/null 2>&1 &
  GATEWAY_PID=$!
  echo "      Waiting for gateway to initialize (PID: $GATEWAY_PID)..."
  READY=0
  for _ in $(seq 1 120); do
    if ! kill -0 "$GATEWAY_PID" 2>/dev/null; then
      echo -e "\033[1;31m      Gateway process exited unexpectedly.\033[0m" >&2
      exit 1
    fi
    if curl -fsS http://127.0.0.1:8080/health 2>/dev/null | grep -q "healthy"; then
      echo -e "\033[1;32m      Gateway online!\033[0m"
      READY=1
      break
    fi
    sleep 0.5
  done
  if [ "$READY" -ne 1 ]; then
    echo -e "\033[1;33m      Warning: Gateway health check timed out. Continuing with standalone mode.\033[0m"
  fi
fi

echo -e "\n\033[1;33m[2/3] Checking Frontend Dependencies...\033[0m"
cd frontend
if [ ! -d "node_modules" ]; then
  echo -e "\033[1;36m      Installing node modules...\033[0m"
  npm ci || npm install
fi

echo -e "\n\033[1;33m[3/3] Starting Next.js Enterprise Control Plane...\033[0m"
echo -e "\033[1;32m  -> UI:      http://localhost:3000\033[0m"
echo -e "\033[1;32m  -> Gateway: http://127.0.0.1:8080\033[0m"
npm run dev
