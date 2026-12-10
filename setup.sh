#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "============================================================================"
echo "  SUNBORN - One-Click Setup & Launcher"
echo "============================================================================"

if command -v docker >/dev/null 2>&1; then
  echo "[INFO] Docker detected. Launching full Sunborn stack with Docker..."
  exec bash "./start-docker.sh"
fi

if command -v cargo >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  echo "[INFO] Docker not found, but Rust + Node.js are installed."
  echo "[INFO] Launching Sunborn locally in zero-config in-memory mode..."
  exec bash "./scripts/start-all.sh"
fi

echo "[ERROR] Neither Docker nor (Rust + Node.js) was found on this machine."
echo ""
echo "  Easiest way (recommended for beginners):"
echo "    1. Install Docker Desktop / Docker Engine: https://www.docker.com/products/docker-desktop/"
echo "    2. Run: bash setup.sh"
echo ""
echo "  Alternative (local mode without Docker):"
echo "    1. Install Rust:    https://rustup.rs"
echo "    2. Install Node.js: https://nodejs.org (v20+)"
echo "    3. Run: bash setup.sh"
exit 1
