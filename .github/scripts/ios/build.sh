#!/usr/bin/env bash
# Usage: build.sh <iphonesimulator|iphoneos>. Builds ios/, which `expo prebuild` made.
set -uo pipefail
xcodebuild -workspace ios/videoswitchermobile.xcworkspace -scheme videoswitchermobile \
  -configuration Release -sdk "$1" -destination "generic/platform=$([ "$1" = iphoneos ] && echo iOS || echo 'iOS Simulator')" \
  -derivedDataPath build ARCHS=arm64 CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO > "build-$1.log" 2>&1
code=$?
if [ $code != 0 ]; then
  grep -E "error:|error |BUILD FAILED" "build-$1.log" | sort -u | head -12 | while read -r line; do
    echo "::error title=Build $1::${line:0:700}"
  done
  tail -60 "build-$1.log"
fi
exit $code
