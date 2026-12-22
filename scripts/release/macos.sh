#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

bash scripts/create-macos-launcher.sh --release
mkdir -p release/out
ln -s /Applications release/mac/Applications
image="release/out/AP-Note-macOS-$(uname -m).dmg"
hdiutil create -volname "AP 演習ノート" -srcfolder release/mac -format UDZO -fs HFS+ "$image"
hdiutil verify "$image"

# Run the exact bundle from the read-only image. No installation into /Applications.
mount="$(mktemp -d)"
trap 'hdiutil detach "$mount" || true; rmdir "$mount"' EXIT
hdiutil attach -noautoopen -readonly -nobrowse -mountpoint "$mount" "$image"
app="$mount/AP 演習ノート.app"
codesign --verify --deep --strict "$app"
test -L "$mount/Applications"
node --input-type=module -e '
  import {execFileSync} from "node:child_process"
  execFileSync(process.argv[1],[],{timeout:60000,stdio:"inherit"})
' "$app/Contents/MacOS/APNoteLauncher"
echo "Verified the app and its startup and shutdown on the mounted DMG."
