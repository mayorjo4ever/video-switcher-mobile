#!/usr/bin/env bash
# Usage: check-app.sh <simulator .app>. Opens the app on a simulated iPhone.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
app=$1
id=com.mayorjo4ever.videoswitchermobile
phone=$(xcrun simctl list devices available -j | node -e '
  const all = JSON.parse(require("fs").readFileSync(0)).devices;
  const ios = Object.keys(all).filter((r) => r.includes("iOS") && all[r].some((d) => d.name.startsWith("iPhone")));
  ios.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  console.log(all[ios.at(-1)].find((d) => d.name.startsWith("iPhone")).udid);')
xcrun simctl boot "$phone"
xcrun simctl bootstatus "$phone" -b > /dev/null
xcrun simctl install "$phone" "$app" || { echo "::error title=Install::The app did not install"; exit 1; }
xcrun simctl privacy "$phone" grant camera $id
xcrun simctl privacy "$phone" grant microphone $id

# Starts the app and prints its process number.
start() { xcrun simctl launch --terminate-running-process "$phone" $id | grep -oE '[0-9]+$'; }
crash_report() { cat ~/Library/Logs/DiagnosticReports/videoswitchermobile*.ips 2>/dev/null | grep -E '"(reason|type|symbol)"' | head -c 2500 | tr '\n' '|'; }

pid=$(start)
sleep 20
if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
  echo "::error title=Start::The app closed after opening: $(crash_report)"
  exit 1
fi
xcrun simctl io "$phone" screenshot screen.png > /dev/null
words=$(swift "$here/read-screen.swift" screen.png)
echo "::notice title=Screen::$words"
grep -qi "pairing" <<< "$words" || { echo "::error title=Screen::The scan screen is not showing"; exit 1; }

# The network address rather than localhost, because iOS treats them differently.
address=$(ipconfig getifaddr en0 || ipconfig getifaddr en1)
EXPO_PUBLIC_CHECK_URL="ws://$address:8099" npx expo export:embed --platform ios --dev false --reset-cache \
  --entry-file .github/scripts/ios/pairing-check.ts --bundle-output pairing.jsbundle || exit 1
cp pairing.jsbundle "$app/main.jsbundle"
codesign --force --sign - "$app"
xcrun simctl install "$phone" "$app"

node "$here/desktop-stand-in.js" 8099 90 &
desktop=$!
sleep 1
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-first-run \
  --user-data-dir="$(mktemp -d)" --disable-features=WebRtcHideLocalIpsWithMdns "http://$address:8099" > /dev/null 2>&1 &
chrome=$!
sleep 3
start > /dev/null
wait $desktop
result=$?
[ $result = 0 ] || echo "::error title=Crash::$(crash_report)"
kill $chrome
xcrun simctl shutdown "$phone"
exit $result
