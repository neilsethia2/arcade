#!/bin/bash
#
# Checks that a built "Safari Arcade.app" is complete before it is packaged.
# A build that compiles but is missing the web files, or has the wrong
# version, must fail loudly here rather than ship as a broken installer.
#
# Usage: scripts/verify-app.sh "<path to Safari Arcade.app>" <expected version>

set -euo pipefail

APP="${1:?Usage: verify-app.sh <path to .app> <expected version>}"
EXPECTED_VERSION="${2:?Usage: verify-app.sh <path to .app> <expected version>}"

PLIST_BUDDY=/usr/libexec/PlistBuddy

fail() {
  echo "::error::$1"
  echo "VERIFY FAILED: $1" >&2
  exit 1
}

pass() {
  echo "ok: $1"
}

[ -d "${APP}" ] || fail "App bundle not found at ${APP}"
pass "app bundle exists"

WEB="${APP}/Contents/Resources/web"
[ -f "${WEB}/index.html" ] || fail "index.html is missing from the app's Resources/web folder, so the app window would be empty"
ls "${WEB}/assets/"*.js >/dev/null 2>&1 || fail "the built JavaScript bundle is missing from the app's Resources/web/assets"
ls "${WEB}/assets/"*.css >/dev/null 2>&1 || fail "the built stylesheet is missing from the app's Resources/web/assets"
pass "the web app is packaged inside the Mac app"

plutil -lint "${APP}/Contents/Info.plist" >/dev/null || fail "the app's Info.plist is not valid"
pass "Info.plist is valid"

APP_VERSION=$("${PLIST_BUDDY}" -c "Print :CFBundleShortVersionString" "${APP}/Contents/Info.plist")
[ "${APP_VERSION}" = "${EXPECTED_VERSION}" ] || fail "app version is ${APP_VERSION}, expected ${EXPECTED_VERSION}"
pass "app reports version ${EXPECTED_VERSION}"

for leftover in "${APP}/Contents/PlugIns" "${WEB}/manifest.json" "${WEB}/background.js"; do
  [ ! -e "${leftover}" ] || fail "${leftover} is still in the app, but the Safari extension was removed"
done
pass "no Safari extension left inside the app"

EXECUTABLE="${APP}/Contents/MacOS/Safari Arcade"
[ -x "${EXECUTABLE}" ] || fail "app executable is missing"
ARCHS=$(lipo -archs "${EXECUTABLE}")
case "${ARCHS}" in
  *arm64*x86_64* | *x86_64*arm64*) pass "app is universal (${ARCHS})" ;;
  *) fail "app is not universal, it only contains: ${ARCHS}" ;;
esac

codesign --verify --deep --strict "${APP}" || fail "code signature does not verify"
pass "code signature verifies"

echo
echo "Signature details:"
codesign -dv "${APP}" 2>&1 | grep -E "^(Identifier|Signature|TeamIdentifier|Format)" || true
echo
echo "All checks passed for ${APP}"
