#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "============================================================================"
echo "  SUNBORN - One-Click Docker Launcher (Full Stack)"
echo "============================================================================"

if ! command -v docker >/dev/null 2>&1; then
  echo "[ERROR] Docker is not installed. Install Docker Desktop or Docker Engine first."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "[ERROR] Docker daemon is not running. Please start Docker and try again."
  exit 1
fi

if command -v python3 >/dev/null 2>&1; then
  python3 scripts/docker_launch.py --up --open
elif command -v python >/dev/null 2>&1; then
  python scripts/docker_launch.py --up --open
else
  echo "[INFO] Starting full Sunborn stack with Docker Compose..."
  echo "[INFO] First run may take a few minutes to build the Rust gateway and Next.js UI."
  docker compose up -d --build
  echo ""
  echo "[SUCCESS] Sunborn is running!"
  echo "          Web Cockpit : http://localhost:3000"
  echo "          Gateway API : http://localhost:8080"
  echo "          Stop later  : docker compose down"
fi
