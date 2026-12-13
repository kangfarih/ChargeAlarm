#!/bin/bash
# Builds macos/dist/ChargeAlarm.app and macos/dist/ChargeAlarm.dmg
set -euo pipefail
cd "$(dirname "$0")"

rm -rf build dist
APP="dist/ChargeAlarm.app"
mkdir -p build/AppIcon.iconset build/dmg "$APP/Contents/MacOS" "$APP/Contents/Resources"

# Universal binary: Apple silicon and Intel, macOS 13 or later
for arch in arm64 x86_64; do
    swiftc -O -swift-version 5 -target "$arch-apple-macos13.0" Sources/*.swift -o "build/ChargeAlarm-$arch"
done
lipo -create build/ChargeAlarm-arm64 build/ChargeAlarm-x86_64 -output "$APP/Contents/MacOS/ChargeAlarm"

swift make-icon.swift build/AppIcon.iconset
iconutil -c icns build/AppIcon.iconset -o "$APP/Contents/Resources/AppIcon.icns"
cp Info.plist "$APP/Contents/Info.plist"
T=../shared/textures
cp "$T"/*.jpg "$T"/*.png "$T"/CREDITS.md "$APP/Contents/Resources/"

# Ad-hoc signature: fine on this Mac, not notarized for public distribution
codesign --force --sign - "$APP"

cp -R "$APP" build/dmg/
ln -s /Applications build/dmg/Applications
hdiutil create -volname ChargeAlarm -srcfolder build/dmg -ov -format UDZO dist/ChargeAlarm.dmg >/dev/null
echo "Built $APP and dist/ChargeAlarm.dmg"

# Signature for the in-app updater. Upload the .sig file with the DMG.
swift sign.swift sign dist/ChargeAlarm.dmg || echo "Upload without a .sig: the app will not install this build by itself"
