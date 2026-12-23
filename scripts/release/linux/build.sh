#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
repo_root="$(cd -- "$script_dir/../../.." && pwd -P)"
gui_dir="${AP_NOTE_RELEASE_GUI_DIR:-$repo_root/release/gui}"
output_dir="${AP_NOTE_RELEASE_OUT_DIR:-$repo_root/release/out}"

if [[ ! -d "$gui_dir" ]]; then
  echo "Electron GUI payload is missing: $gui_dir" >&2
  exit 1
fi
gui_dir="$(cd -- "$gui_dir" && pwd -P)"
app_dir="$gui_dir/resources/app"
if [[ ! -x "$gui_dir/APNote" || ! -x "$gui_dir/chrome-sandbox" || \
      ! -f "$app_dir/package.json" || ! -f "$app_dir/public/index.html" || \
      ! -f "$app_dir/gui/ap-note.png" || \
      ! -f "$app_dir/LICENSE" || ! -f "$app_dir/NOTICE" || \
      ! -f "$app_dir/THIRD-PARTY-NOTICES.txt" ]]; then
  echo "Electron payload must include APNote, chrome-sandbox and resources/app with the complete application." >&2
  exit 1
fi

for command_name in dpkg-deb rpmbuild; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Build dependency is missing: $command_name" >&2
    exit 1
  fi
done

version="$(cd -- "$app_dir" && node -p "JSON.parse(require('node:fs').readFileSync('package.json')).version")"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Unexpected package version: $version" >&2
  exit 1
fi
mkdir -p "$output_dir"
output_dir="$(cd -- "$output_dir" && pwd -P)"
build_dir="$(mktemp -d "${TMPDIR:-/tmp}/ap-note-linux-build.XXXXXXXX")"
trap 'rm -rf -- "$build_dir"' EXIT

write_launcher_files() {
  local root="$1"
  mkdir -p "$root/usr/bin" "$root/usr/share/applications" \
    "$root/usr/share/icons/hicolor/256x256/apps"
  cat > "$root/usr/bin/ap-note" <<'LAUNCHER'
#!/bin/sh
set -eu
exec /opt/ap-note/APNote "$@"
LAUNCHER
  chmod 0755 "$root/usr/bin/ap-note"
  cat > "$root/usr/share/applications/ap-note.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Version=1.0
Name=AP 演習ノート
Comment=応用情報技術者試験の過去問を学習します
Exec=/usr/bin/ap-note
TryExec=/usr/bin/ap-note
Icon=ap-note
Terminal=false
Categories=Education;
StartupNotify=true
DESKTOP
  install -m 0644 "$app_dir/gui/ap-note.png" \
    "$root/usr/share/icons/hicolor/256x256/apps/ap-note.png"
}

# Keep Electron and the unpacked app under /opt. Package removal owns only
# files from this payload and the desktop entry, leaving user data untouched.
deb_root="$build_dir/deb-root"
mkdir -p "$deb_root/opt/ap-note" "$deb_root/usr/share/doc/ap-note" "$deb_root/DEBIAN"
cp -a "$gui_dir/." "$deb_root/opt/ap-note/"
chmod 0755 "$deb_root/opt/ap-note" "$deb_root/opt/ap-note/APNote"
chmod 4755 "$deb_root/opt/ap-note/chrome-sandbox"
write_launcher_files "$deb_root"
install -m 0644 "$app_dir/LICENSE" "$deb_root/usr/share/doc/ap-note/copyright"
install -m 0644 "$app_dir/THIRD-PARTY-NOTICES.txt" \
  "$deb_root/usr/share/doc/ap-note/THIRD-PARTY-NOTICES.txt"
install -m 0644 "$app_dir/NOTICE" "$deb_root/usr/share/doc/ap-note/NOTICE"
cat > "$deb_root/DEBIAN/control" <<CONTROL
Package: ap-note
Version: $version
Section: education
Priority: optional
Architecture: amd64
Maintainer: AP Note contributors <noreply@github.com>
Depends: libgtk-3-0, libnss3, libxss1, libgbm1, libasound2 | libasound2t64, xdg-utils, pkexec | policykit-1
Description: Local AP certification exam practice notebook
 Study past questions, save progress locally, and optionally use Codex CLI.
CONTROL
dpkg-deb --root-owner-group --build -Zxz \
  "$deb_root" "$output_dir/AP-Note-Linux-amd64.deb"

rpm_top="$build_dir/rpmbuild"
mkdir -p "$rpm_top/BUILD" "$rpm_top/BUILDROOT" "$rpm_top/RPMS" \
  "$rpm_top/SOURCES" "$rpm_top/SPECS" "$rpm_top/SRPMS"
ln -s "$gui_dir" "$rpm_top/SOURCES/payload"
launcher_root="$build_dir/rpm-launcher"
write_launcher_files "$launcher_root"
cp "$launcher_root/usr/bin/ap-note" "$rpm_top/SOURCES/ap-note-launcher"
cp "$launcher_root/usr/share/applications/ap-note.desktop" "$rpm_top/SOURCES/ap-note.desktop"
cp "$app_dir/gui/ap-note.png" "$rpm_top/SOURCES/ap-note.png"
cp "$app_dir/LICENSE" "$rpm_top/SOURCES/LICENSE"
cp "$app_dir/NOTICE" "$rpm_top/SOURCES/NOTICE"
cp "$app_dir/THIRD-PARTY-NOTICES.txt" "$rpm_top/SOURCES/THIRD-PARTY-NOTICES.txt"
rpm_files="$rpm_top/SOURCES/files.list"
printf '%%defattr(-,root,root,-)\n' > "$rpm_files"
while IFS= read -r -d '' file; do
  relative="${file#"$gui_dir"/}"
  if [[ "$relative" == chrome-sandbox ]]; then
    printf '%%attr(4755,root,root) /opt/ap-note/chrome-sandbox\n' >> "$rpm_files"
  else
    printf '/opt/ap-note/%s\n' "$relative" >> "$rpm_files"
  fi
done < <(find "$gui_dir" \( -type f -o -type l \) -print0)
printf '%s\n' /usr/bin/ap-note /usr/share/applications/ap-note.desktop \
  /usr/share/icons/hicolor/256x256/apps/ap-note.png \
  /usr/share/licenses/ap-note/LICENSE /usr/share/doc/ap-note/THIRD-PARTY-NOTICES.txt \
  /usr/share/doc/ap-note/NOTICE >> "$rpm_files"
cat > "$rpm_top/SPECS/ap-note.spec" <<'SPEC'
Name:           ap-note
Version:        @VERSION@
Release:        1
Summary:        Local AP certification exam practice notebook
License:        MIT
BuildArch:      x86_64
Requires:       gtk3
Requires:       nss
Requires:       libXScrnSaver
Requires:       mesa-libgbm
Requires:       alsa-lib
Requires:       xdg-utils
Requires:       polkit
Source0:        payload
Source1:        ap-note-launcher
Source2:        ap-note.desktop
Source3:        ap-note.png
Source4:        LICENSE
Source5:        THIRD-PARTY-NOTICES.txt
Source6:        NOTICE
Source7:        files.list

%description
Study past questions, save progress locally, and optionally use Codex CLI.

%prep

%build

%install
mkdir -p %{buildroot}/opt/ap-note
cp -a %{SOURCE0}/. %{buildroot}/opt/ap-note/
chmod 0755 %{buildroot}/opt/ap-note %{buildroot}/opt/ap-note/APNote
install -D -m 0755 %{SOURCE1} %{buildroot}/usr/bin/ap-note
install -D -m 0644 %{SOURCE2} %{buildroot}/usr/share/applications/ap-note.desktop
install -D -m 0644 %{SOURCE3} %{buildroot}/usr/share/icons/hicolor/256x256/apps/ap-note.png
install -D -m 0644 %{SOURCE4} %{buildroot}/usr/share/licenses/ap-note/LICENSE
install -D -m 0644 %{SOURCE5} %{buildroot}/usr/share/doc/ap-note/THIRD-PARTY-NOTICES.txt
install -D -m 0644 %{SOURCE6} %{buildroot}/usr/share/doc/ap-note/NOTICE

%files -f %{SOURCE7}

SPEC
sed -i "s/@VERSION@/$version/g" "$rpm_top/SPECS/ap-note.spec"
rpmbuild -bb --define "_topdir $rpm_top" "$rpm_top/SPECS/ap-note.spec"
rpm_file="$rpm_top/RPMS/x86_64/ap-note-$version-1.x86_64.rpm"
if [[ ! -f "$rpm_file" ]]; then
  echo "RPM output is missing: $rpm_file" >&2
  exit 1
fi
cp "$rpm_file" "$output_dir/AP-Note-Linux-x86_64.rpm"

echo "Created $output_dir/AP-Note-Linux-amd64.deb"
echo "Created $output_dir/AP-Note-Linux-x86_64.rpm"
