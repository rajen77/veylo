#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: DEBFULLNAME='Name' DEBEMAIL='email' $0 [--snapshot] ELECTRON_ZIP OUTPUT_DIR" >&2
  exit 1
}

snapshot=false
if [[ "${1:-}" == "--snapshot" ]]; then
  snapshot=true
  shift
fi
[[ $# == 2 ]] || usage

root="$(cd "$(dirname "$0")/.." && pwd)"
zip="$(realpath -e "$1")"
output="$(realpath -m "$2")"
: "${DEBFULLNAME:?Set DEBFULLNAME to the public package maintainer name}"
: "${DEBEMAIL:?Set DEBEMAIL to the public package maintainer email}"
if [[ "$DEBFULLNAME" == *$'\n'* || "$DEBFULLNAME" == *'<'* || "$DEBFULLNAME" == *'>'* ||
      ! "$DEBEMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$ ]]; then
  echo "Invalid maintainer name or email." >&2
  exit 1
fi

if [[ "$(uname -m)" != x86_64 ]] || [[ ! -r /etc/os-release ]]; then
  echo "Prepare the package on Ubuntu 22.04 amd64." >&2
  exit 1
fi
# shellcheck source=/dev/null
. /etc/os-release
if [[ "$ID" != ubuntu || "$VERSION_ID" != 22.04 ]]; then
  echo "Prepare the package on Ubuntu 22.04 amd64 to preserve native module compatibility." >&2
  exit 1
fi

for cmd in node npm git make tar xz unzip sha256sum dpkg dpkg-buildpackage gcc g++; do
  command -v "$cmd" >/dev/null || { echo "Missing required command: $cmd" >&2; exit 1; }
done
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 22 || (major === 22 && minor < 12)) process.exit(1)' || {
  echo "Node.js 22.12 or newer is required by the pinned Electron package." >&2
  exit 1
}

version="$(node -p 'require(process.argv[1]).version' "$root/package.json")"
dpkg --validate-version "$version"
if "$snapshot"; then
  version="${version}~snapshot$(date -u +%Y%m%d%H%M%S)"
  echo "Preparing an unpublished snapshot: $version" >&2
else
  if [[ -n "$(git -C "$root" -c safe.directory="$root" status --porcelain)" ]] ||
     [[ "$(git -C "$root" -c safe.directory="$root" rev-parse HEAD)" != \
        "$(git -C "$root" -c safe.directory="$root" rev-parse "v${version}^{commit}")" ]]; then
    echo "Release builds require a clean checkout at tag v${version}. Use --snapshot only for testing." >&2
    exit 1
  fi
fi
dpkg --validate-version "$version"

manifest="$root/flatpak/io.github.veylo.Client.yml"
electron_version="$(node -p 'require(process.argv[1]).packages["node_modules/electron"].version' "$root/package-lock.json")"
if ! grep -Fq "electron-v${electron_version}-linux-x64.zip" "$manifest"; then
  echo "The Flatpak manifest does not pin the expected amd64 Electron archive." >&2
  exit 1
fi
expected="$(awk '/electron-v.*-linux-x64.zip/ { found=1; next } found && /sha256:/ { print $2; exit }' "$manifest")"
if [[ ! "$expected" =~ ^[a-f0-9]{64}$ ]]; then
  echo "The pinned Electron checksum is missing or invalid." >&2
  exit 1
fi
printf '%s  %s\n' "$expected" "$zip" | sha256sum --check

mkdir "$output"
source_dir="$output/veylo-$version"
mkdir -p "$source_dir/vendor/electron"
cp -a "$root/src" "$root/assets" "$root/locales" "$root/build" "$source_dir/"
cp -a "$root/package.json" "$root/package-lock.json" "$root/LICENSE" "$root/README.md" "$source_dir/"
unzip -q "$zip" -d "$source_dir/vendor/electron"
if find "$source_dir/vendor/electron" -iname '*widevine*' -print -quit | grep -q .; then
  echo "The Electron archive contains Widevine files; refusing to redistribute it." >&2
  exit 1
fi

cd "$source_dir"
npm ci --ignore-scripts
# GCC 11 rejects the combination of Electron's V8 deprecation and visibility attributes.
CC=gcc CXX=g++ CXXFLAGS="${CXXFLAGS:-} -UV8_DEPRECATION_WARNINGS" \
  node_modules/.bin/electron-rebuild --version "${electron_version%%+*}" \
  --module-dir "$source_dir" --only abstract-socket --build-from-source --force
npm prune --omit=dev --ignore-scripts
ELECTRON_RUN_AS_NODE=1 vendor/electron/electron -e \
  'require("./node_modules/abstract-socket"); require("./node_modules/mpris-service");'
mv node_modules vendor/node_modules

cd "$output"
tar -cJf "veylo_${version}.orig.tar.xz" "veylo-$version"
cp -a "$root/debian" "$source_dir/debian"
export DEBFULLNAME DEBEMAIL
node -e '
  const fs = require("node:fs");
  const file = process.argv[1];
  const content = fs.readFileSync(file, "utf8");
  const updated = content.replace(/^Maintainer: .*$/m, () =>
    `Maintainer: ${process.env.DEBFULLNAME} <${process.env.DEBEMAIL}>`);
  if (updated === content) throw new Error("Cannot update the package maintainer");
  fs.writeFileSync(file, updated);
' "$source_dir/debian/control"

for series in jammy noble resolute stonking; do
  cat > "$source_dir/debian/changelog" <<EOF
veylo (${version}-1ppa1~${series}1) ${series}; urgency=medium

  * Package Veylo for Ubuntu.

 -- ${DEBFULLNAME} <${DEBEMAIL}>  $(date -R)
EOF
  (cd "$source_dir" && dpkg-buildpackage -S -nc -d -us -uc -sa)
done

echo "Unsigned source packages are in $output. No packages were uploaded."
