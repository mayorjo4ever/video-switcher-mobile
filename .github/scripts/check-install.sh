#!/usr/bin/env bash
# Usage: check-install.sh <apk>. Needs a running emulator.
set -uo pipefail
apk=$1
pkg=com.mayorjo4ever.videoswitchermobile
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)

"$tools/aapt2" dump badging "$apk" | grep -E "^(package|minSdkVersion|native-code)" | while read -r line; do
  echo "::notice title=APK::$line"
done
"$tools/apksigner" verify --verbose --print-certs "$apk" > signing.txt 2>&1
signed=$?
grep -E "^Verifies|SHA-256 digest|ERROR|DOES NOT" signing.txt | while read -r line; do
  echo "::notice title=Signing::$line"
done
[ $signed -eq 0 ] || { echo "::error title=Signing::The APK signature is not valid"; exit 1; }

result=$(adb install -g "$apk" 2>&1 | tail -1)
echo "::notice title=Install::$result"
[ "$result" = Success ] || { echo "::error title=Install::$result"; exit 1; }

adb logcat -c
adb shell am start -W -n "$pkg/.MainActivity"
sleep 15
if ! adb shell pidof "$pkg" > /dev/null; then
  crash=$(adb logcat -d | grep -E "AndroidRuntime|ReactNativeJS|FATAL" | head -15 | tr '\n' '|')
  echo "::error title=Start::The app closed after opening: $crash"
  exit 1
fi
echo "::notice title=Start::The app is still running 15 seconds after opening"

# With auto-rotate off, the screen must still turn with the phone: the camera
# picture sent to the desktop is turned to match it.
rotation() { adb shell dumpsys window | grep -oE 'mCurrentRotation=[A-Z_0-9]+' | head -1; }
adb shell settings put system accelerometer_rotation 0
adb emu sensor set acceleration 0:9.81:0
sleep 4
upright=$(rotation)
adb emu sensor set acceleration 9.81:0:0
sleep 4
sideways=$(rotation)
echo "::notice title=Rotation::upright $upright, sideways $sideways"
if [ -z "$sideways" ] || [ "$upright" = "$sideways" ]; then
  echo "::error title=Rotation::The screen did not turn with the phone (upright $upright, sideways $sideways)"
  exit 1
fi
