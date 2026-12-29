#!/usr/bin/env bash
# Usage: check-camera-light.sh <test apk>. Needs a running emulator.
# Runs modules/camera-light's tests against the emulator's camera.
set -uo pipefail
adb install -g "$1" || exit 1
out=$(adb shell am instrument -w expo.modules.cameralight.test/androidx.test.runner.AndroidJUnitRunner)
echo "$out"
if ! grep -qE "^OK \([0-9]+ test" <<< "$out"; then
  echo "::error title=Camera light::$(grep -vE "at (org.junit|androidx.test|android.app)" <<< "$out" | head -c 3000 | tr '\n' '|')"
  exit 1
fi
echo "::notice title=Camera light::$(grep -E '^OK' <<< "$out")"
