#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
repo_root="$(cd -- "$script_dir/../../.." && pwd -P)"
stage_dir="${AP_NOTE_RELEASE_STAGE_DIR:-$repo_root/release/stage}"
output_dir="${AP_NOTE_RELEASE_OUT_DIR:-$repo_root/release/out}"

if [[ ! -d "$stage_dir" ]]; then
  echo "Release stage is missing: $stage_dir" >&2
  exit 1
fi
stage_dir="$(cd -- "$stage_dir" && pwd -P)"
if [[ ! -x "$stage_dir/node" || ! -f "$stage_dir/scripts/desktop.mjs" || \
      ! -f "$stage_dir/scripts/launcher-linux.py" || \
      ! -f "$stage_dir/scripts/icons/ap-note.png" || \
      ! -f "$stage_dir/package.json" || ! -f "$stage_dir/LICENSE" || \
      ! -f "$stage_dir/NOTICE" || ! -f "$stage_dir/THIRD-PARTY-NOTICES.txt" ]]; then
  echo "Stage must include the application, Linux launcher, icon, package.json, LICENSE, NOTICE and THIRD-PARTY-NOTICES.txt." >&2
  exit 1
fi
if [[ ! -d "$stage_dir/node_modules" ]]; then
  echo "Stage is missing node_modules." >&2
  exit 1
fi
if [[ "$("$stage_dir/node" -p 'process.platform + ":" + process.arch')" != "linux:x64" ]]; then
  echo "The staged Node.js runtime must target Linux x86_64." >&2
  exit 1
fi

for command_name in dpkg-deb rpmbuild; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Build dependency is missing: $command_name" >&2
    exit 1
  fi
done

version="$(cd -- "$stage_dir" && ./node -p "JSON.parse(require('node:fs').readFileSync('package.json')).version")"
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
exec /usr/bin/python3 /opt/ap-note/scripts/launcher-linux.py \
  --root /opt/ap-note \
  --node /opt/ap-note/node \
  --icon /usr/share/icons/hicolor/256x256/apps/ap-note.png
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
  install -m 0644 "$stage_dir/scripts/icons/ap-note.png" \
    "$root/usr/share/icons/hicolor/256x256/apps/ap-note.png"
}

# Keep application files under /opt and user progress under the per-user data
# directory selected by the application. Package removal owns only /opt and
# these shared desktop files.
deb_root="$build_dir/deb-root"
mkdir -p "$deb_root/opt/ap-note" "$deb_root/usr/share/doc/ap-note" "$deb_root/DEBIAN"
cp -a "$stage_dir/." "$deb_root/opt/ap-note/"
chmod 0755 "$deb_root/opt/ap-note/node"
write_launcher_files "$deb_root"
install -m 0644 "$stage_dir/LICENSE" "$deb_root/usr/share/doc/ap-note/copyright"
install -m 0644 "$stage_dir/THIRD-PARTY-NOTICES.txt" \
  "$deb_root/usr/share/doc/ap-note/THIRD-PARTY-NOTICES.txt"
install -m 0644 "$stage_dir/NOTICE" "$deb_root/usr/share/doc/ap-note/NOTICE"
cat > "$deb_root/DEBIAN/control" <<CONTROL
Package: ap-note
Version: $version
Section: education
Priority: optional
Architecture: amd64
Maintainer: AP Note contributors <noreply@github.com>
Depends: python3 (>= 3.10), python3-tk
Description: Local AP certification exam practice notebook
 Study past questions, save progress locally, and optionally use Codex CLI.
CONTROL
dpkg-deb --root-owner-group --build -Zxz \
  "$deb_root" "$output_dir/AP-Note-Linux-amd64.deb"

rpm_top="$build_dir/rpmbuild"
mkdir -p "$rpm_top/BUILD" "$rpm_top/BUILDROOT" "$rpm_top/RPMS" \
  "$rpm_top/SOURCES" "$rpm_top/SPECS" "$rpm_top/SRPMS"
ln -s "$stage_dir" "$rpm_top/SOURCES/payload"
launcher_root="$build_dir/rpm-launcher"
write_launcher_files "$launcher_root"
cp "$launcher_root/usr/bin/ap-note" "$rpm_top/SOURCES/ap-note-launcher"
cp "$launcher_root/usr/share/applications/ap-note.desktop" "$rpm_top/SOURCES/ap-note.desktop"
cp "$launcher_root/usr/share/icons/hicolor/256x256/apps/ap-note.png" "$rpm_top/SOURCES/ap-note.png"
cp "$stage_dir/LICENSE" "$rpm_top/SOURCES/LICENSE"
cp "$stage_dir/NOTICE" "$rpm_top/SOURCES/NOTICE"
cp "$stage_dir/THIRD-PARTY-NOTICES.txt" "$rpm_top/SOURCES/THIRD-PARTY-NOTICES.txt"
cat > "$rpm_top/SPECS/ap-note.spec" <<'SPEC'
Name:           ap-note
Version:        @VERSION@
Release:        1
Summary:        Local AP certification exam practice notebook
License:        MIT
BuildArch:      x86_64
Requires:       python3 >= 3.10
Requires:       python3-tkinter
Source0:        payload
Source1:        ap-note-launcher
Source2:        ap-note.desktop
Source3:        ap-note.png
Source4:        LICENSE
Source5:        THIRD-PARTY-NOTICES.txt
Source6:        NOTICE

%description
Study past questions, save progress locally, and optionally use Codex CLI.

%prep

%build

%install
mkdir -p %{buildroot}/opt/ap-note
cp -a %{SOURCE0}/. %{buildroot}/opt/ap-note/
chmod 0755 %{buildroot}/opt/ap-note/node
install -D -m 0755 %{SOURCE1} %{buildroot}/usr/bin/ap-note
install -D -m 0644 %{SOURCE2} %{buildroot}/usr/share/applications/ap-note.desktop
install -D -m 0644 %{SOURCE3} %{buildroot}/usr/share/icons/hicolor/256x256/apps/ap-note.png
install -D -m 0644 %{SOURCE4} %{buildroot}/usr/share/licenses/ap-note/LICENSE
install -D -m 0644 %{SOURCE5} %{buildroot}/usr/share/doc/ap-note/THIRD-PARTY-NOTICES.txt
install -D -m 0644 %{SOURCE6} %{buildroot}/usr/share/doc/ap-note/NOTICE

%files
%defattr(-,root,root,-)
/opt/ap-note
/usr/bin/ap-note
/usr/share/applications/ap-note.desktop
/usr/share/icons/hicolor/256x256/apps/ap-note.png
%license /usr/share/licenses/ap-note/LICENSE
/usr/share/doc/ap-note/THIRD-PARTY-NOTICES.txt
/usr/share/doc/ap-note/NOTICE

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
