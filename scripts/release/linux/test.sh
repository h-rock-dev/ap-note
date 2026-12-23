#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
repo_root="$(cd -- "$script_dir/../../.." && pwd -P)"
output_dir="${AP_NOTE_RELEASE_OUT_DIR:-$repo_root/release/out}"
deb_file="$output_dir/AP-Note-Linux-amd64.deb"
rpm_file="$output_dir/AP-Note-Linux-x86_64.rpm"

if [[ -z "${DISPLAY:-}" ]]; then
  exec xvfb-run -a "$BASH" "$0" "$@"
fi

for command_name in dpkg-deb dpkg-query rpm desktop-file-validate xvfb-run timeout stat; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Test dependency is missing: $command_name" >&2
    exit 1
  fi
done
if [[ ! -f "$deb_file" || ! -f "$rpm_file" ]]; then
  echo "Build both Linux packages before running this test." >&2
  exit 1
fi
if [[ -z "${AP_NOTE_DATA_DIR:-}" || ! -d "$AP_NOTE_DATA_DIR" ]]; then
  echo "Set AP_NOTE_DATA_DIR to the prepared per-user fixture directory." >&2
  exit 1
fi
if [[ "${AP_NOTE_LAUNCHER_NO_BROWSER:-}" != 1 || \
      "${AP_NOTE_LAUNCHER_QUIT_AFTER_READY:-}" != 1 ]]; then
  echo "Set AP_NOTE_LAUNCHER_NO_BROWSER=1 and AP_NOTE_LAUNCHER_QUIT_AFTER_READY=1." >&2
  exit 1
fi

if dpkg-query -W ap-note >/dev/null 2>&1; then
  echo "Refusing to replace an existing ap-note package during the smoke test." >&2
  exit 1
fi
for path in /opt/ap-note /usr/bin/ap-note /usr/share/applications/ap-note.desktop \
  /usr/share/icons/hicolor/256x256/apps/ap-note.png; do
  if [[ -e "$path" || -L "$path" ]]; then
    echo "Refusing to replace an existing system file: $path" >&2
    exit 1
  fi
done

rpm -qpl "$rpm_file" | grep -Fx '/opt/ap-note/APNote' >/dev/null
rpm -qpl "$rpm_file" | grep -Fx '/opt/ap-note/chrome-sandbox' >/dev/null
rpm -qpl "$rpm_file" | grep -Fx '/usr/bin/ap-note' >/dev/null
rpm -qpl "$rpm_file" | grep -Fx '/usr/share/applications/ap-note.desktop' >/dev/null
rpm -qpl "$rpm_file" | grep -Fx '/usr/share/icons/hicolor/256x256/apps/ap-note.png' >/dev/null
rpm -qp --requires "$rpm_file" | grep -Fx 'gtk3' >/dev/null
rpm -qp --requires "$rpm_file" | grep -Fx 'nss' >/dev/null
rpm -qp --requires "$rpm_file" | grep -Fx 'libXScrnSaver' >/dev/null
rpm -qp --requires "$rpm_file" | grep -Fx 'polkit' >/dev/null
echo "RPM contents and runtime requirements verified."

test "$(dpkg-deb -f "$deb_file" Architecture)" = amd64
depends="$(dpkg-deb -f "$deb_file" Depends)"
for dependency in libgtk-3-0 libnss3 libxss1 libgbm1 pkexec; do
  grep -F "$dependency" <<<"$depends" >/dev/null
done
dpkg-deb --contents "$deb_file" | grep -F 'usr/share/applications/ap-note.desktop' >/dev/null
dpkg-deb --contents "$deb_file" | grep -F 'opt/ap-note/APNote' >/dev/null
dpkg-deb --contents "$deb_file" | grep -F 'usr/share/icons/hicolor/256x256/apps/ap-note.png' >/dev/null
echo "Debian architecture, runtime requirements and desktop files verified."

cleanup() {
  if dpkg-query -W ap-note >/dev/null 2>&1; then
    sudo dpkg --purge ap-note >/dev/null
  fi
}
trap cleanup EXIT INT TERM

sudo dpkg -i "$deb_file"
desktop-file-validate /usr/share/applications/ap-note.desktop
test -x /usr/bin/ap-note
test -x /opt/ap-note/APNote
test -f /opt/ap-note/resources/app/package.json
test "$(stat -c '%u:%g:%a' /opt/ap-note/chrome-sandbox)" = '0:0:4755'

version="$(dpkg-deb -f "$deb_file" Version)"
node "$repo_root/tests/update-pc-linux-smoke.mjs" "$deb_file" /opt/ap-note/APNote "$version"

timeout 90 /usr/bin/ap-note 2>&1 | tee "$output_dir/gui.log"
grep -F 'AP_NOTE_GUI_VERIFIED' "$output_dir/gui.log" >/dev/null
if curl --silent --show-error --fail --max-time 2 http://127.0.0.1:5173/ >/dev/null 2>&1; then
  echo "The launcher left its local server running." >&2
  exit 1
fi
test -d "$AP_NOTE_DATA_DIR"
sudo dpkg --purge ap-note
trap - EXIT INT TERM
for path in /opt/ap-note/APNote /opt/ap-note/chrome-sandbox /usr/bin/ap-note \
  /usr/share/applications/ap-note.desktop /usr/share/icons/hicolor/256x256/apps/ap-note.png; do
  if [[ -e "$path" || -L "$path" ]]; then
    echo "Package removal left a system file: $path" >&2
    exit 1
  fi
done
test -d "$AP_NOTE_DATA_DIR"
echo "Debian install, menu entry, GUI launch, server shutdown, data preservation and removal verified."
