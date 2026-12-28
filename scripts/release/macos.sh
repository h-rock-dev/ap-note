#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]]
mkdir -p release/out
ln -s /Applications release/gui/Applications
installer="$(node server/platform.mjs)"
image="release/out/$installer"
hdiutil create -volname "AP 演習ノート" -srcfolder release/gui -format UDZO -fs HFS+ "$image"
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
  const output=execFileSync(process.argv[1],[],{timeout:90000,encoding:"utf8",stdio:["ignore","pipe","inherit"]})
  console.log(output)
  if(!output.includes("AP_NOTE_GUI_VERIFIED"))throw Error("The study window did not render.")
' "$app/Contents/MacOS/AP 演習ノート"
echo "Verified the app and its startup and shutdown on the mounted DMG."
hdiutil detach "$mount"
rmdir "$mount"
trap - EXIT
node tests/update-mac.mjs "$(cd "$(dirname "$image")" && pwd -P)/$(basename "$image")"
