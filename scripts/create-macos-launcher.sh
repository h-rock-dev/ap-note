#!/bin/bash

set -eu

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd -P)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd -P)"
PARENT_DIR="$(dirname "$PROJECT_DIR")"
APP_PATH="$PARENT_DIR/AP 演習ノート.app"
if [ "${1:-}" = --release ]; then
  APP_PATH="$PROJECT_DIR/release/mac/AP 演習ノート.app"
  mkdir -p "$PROJECT_DIR/release/mac"
  if [ -e "$APP_PATH" ]; then echo "既にビルド済みです: $APP_PATH" >&2; exit 1; fi
fi
TEMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ap-note-launcher.XXXXXX")"
TEMP_APP="$TEMP_DIR/AP 演習ノート.app"
ICON_PATH="$TEMP_APP/Contents/Resources/ap-note.icns"

cleanup() {
  /bin/rm -rf "$TEMP_DIR"
}
trap cleanup EXIT INT TERM HUP

/bin/mkdir -p "$TEMP_APP/Contents/MacOS" "$TEMP_APP/Contents/Resources"

/usr/bin/swiftc -parse-as-library -O -target "$(uname -m)-apple-macosx13.5" -module-cache-path "$TEMP_DIR/swift-cache" -framework AppKit -framework SwiftUI \
  "$SCRIPT_DIR/launcher-app.swift" \
  -o "$TEMP_APP/Contents/MacOS/APNoteLauncher"

cat > "$TEMP_DIR/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>ja</string>
  <key>CFBundleDisplayName</key><string>AP 演習ノート</string>
  <key>CFBundleExecutable</key><string>APNoteLauncher</string>
  <key>CFBundleIdentifier</key><string>jp.hrockdev.ap-note-launcher</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>AP 演習ノート</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.5</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>CFBundleIconFile</key><string>ap-note.icns</string>
</dict>
</plist>
PLIST

/usr/bin/swiftc -module-cache-path "$TEMP_DIR/swift-cache" "$SCRIPT_DIR/launcher-icon.swift" -framework AppKit -o "$TEMP_DIR/make-icon"
"$TEMP_DIR/make-icon" "$ICON_PATH" "$PROJECT_DIR/public/ap.svg"
if [ "${1:-}" = --release ]; then
  STAGE="$PROJECT_DIR/release/stage"
  VERSION="$("$STAGE/node" -p "require('./release/stage/package.json').version")"
  /usr/bin/plutil -replace CFBundleShortVersionString -string "$VERSION" "$TEMP_DIR/Info.plist"
  /usr/bin/plutil -replace CFBundleVersion -string "$VERSION" "$TEMP_DIR/Info.plist"
  /usr/bin/plutil -replace CFBundleIdentifier -string jp.hrockdev.ap-note "$TEMP_DIR/Info.plist"
  /bin/cp -cR "$STAGE" "$TEMP_APP/Contents/Resources/runtime"
  /usr/bin/codesign --force --sign - "$TEMP_APP"/Contents/Resources/runtime/node_modules/@napi-rs/canvas-darwin-*/*.node
else
  /usr/bin/plutil -insert APNoteGeneratedLauncher -bool YES "$TEMP_DIR/Info.plist"
  /usr/bin/plutil -insert APNoteProjectDirectory -string "$(basename "$PROJECT_DIR")" "$TEMP_DIR/Info.plist"
  /usr/bin/plutil -insert APNoteNodePath -string "$(node -p process.execPath)" "$TEMP_DIR/Info.plist"
fi
/bin/cp "$TEMP_DIR/Info.plist" "$TEMP_APP/Contents/Info.plist"
/usr/bin/codesign --force --sign - "$TEMP_APP"
/usr/bin/codesign --verify --strict --deep "$TEMP_APP"

if [ -e "$APP_PATH" ]; then
  if [ ! -f "$APP_PATH/Contents/Info.plist" ] || ! /usr/libexec/PlistBuddy -c 'Print :APNoteGeneratedLauncher' "$APP_PATH/Contents/Info.plist" >/dev/null 2>&1; then
    echo "既存の項目を上書きしません: $APP_PATH" >&2
    exit 1
  fi
  /usr/bin/ditto "$TEMP_APP" "$APP_PATH"
else
  /bin/mv "$TEMP_APP" "$APP_PATH"
fi

echo "Finderから起動できるアプリを作成しました: $APP_PATH"
