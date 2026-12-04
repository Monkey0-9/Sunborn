#!/usr/bin/env bash
# Packages a self-contained Sunborn Desktop tarball for Linux / macOS.
set -euo pipefail

VERSION="${1:-1.0.0}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
OS_NAME="$(uname -s | tr '[:upper:]' '[:lower:]')"
ARCH_NAME="$(uname -m)"
STAGE_DIR="${PROJECT_ROOT}/target/dist/sunborn-desktop-${VERSION}-${OS_NAME}-${ARCH_NAME}"
OUT_TAR="${PROJECT_ROOT}/target/dist/sunborn-desktop-${VERSION}-${OS_NAME}-${ARCH_NAME}.tar.gz"

echo "=========================================================="
echo "  SUNBORN UNIX/MACOS DESKTOP PACKAGER (${OS_NAME}/${ARCH_NAME})"
echo "=========================================================="

(cd "${PROJECT_ROOT}" && cargo build --release -p sunborn-gateway)

rm -rf "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/bin"

cp "${PROJECT_ROOT}/target/release/sunborn-gateway" "${STAGE_DIR}/bin/sunborn-gateway"
chmod +x "${STAGE_DIR}/bin/sunborn-gateway"
cp "${SCRIPT_DIR}/sunborn-desktop.sh" "${STAGE_DIR}/sunborn-desktop.sh"
chmod +x "${STAGE_DIR}/sunborn-desktop.sh"
cp "${SCRIPT_DIR}/install-sunborn.sh" "${STAGE_DIR}/install-sunborn.sh"
chmod +x "${STAGE_DIR}/install-sunborn.sh"
cp "${PROJECT_ROOT}/LICENSE" "${STAGE_DIR}/LICENSE"

tar -C "${PROJECT_ROOT}/target/dist" -czf "${OUT_TAR}" "$(basename "${STAGE_DIR}")"
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${OUT_TAR}" > "${OUT_TAR}.sha256"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "${OUT_TAR}" > "${OUT_TAR}.sha256"
fi

echo "[+] Packaged: ${OUT_TAR}"
