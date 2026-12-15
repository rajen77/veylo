#!/usr/bin/env bash
# electron-builder's arm64 snap requires a build provider; reuse the amd64
# template and core20-compatible arm64 libraries instead. See docs/SNAP.md.
# Requires: curl, unzip, dpkg-deb, mksquashfs, unsquashfs (squashfs-tools),
# node. No root, no snapcraft, no build provider.

set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./package.json').version")
SEED="dist/veylo_${VERSION}_amd64.snap"
OUT="dist/snap/veylo_${VERSION}_arm64.snap"
WORK="dist/snap-build"

if [ ! -f "$SEED" ]; then
  echo "error: $SEED not found — build the amd64 snap first: npm run dist:snap" >&2
  exit 1
fi

# castLabs Electron reference, e.g. https://github.com/castlabs/electron-releases#v44.5.1+wvcus
REF=$(node -p "require('./package.json').devDependencies.electron")
TAG="${REF#*#}" # v44.5.1+wvcus
TAG_ENC=${TAG/+/%2B} # '+' is not allowed unescaped in the release asset path

mkdir -p "$WORK" dist/snap
# dist/snap/ is the upload batch: both architectures in one directory
cp -f "$SEED" "dist/snap/veylo_${VERSION}_amd64.snap"

# --- 1. castLabs Electron for linux-arm64 ----------------------------------
if [ ! -f "$WORK/electron-${TAG}-linux-arm64.zip" ]; then
  echo ">> downloading castLabs Electron ${TAG} (linux-arm64)"
  curl -fL --retry 3 -o "$WORK/electron-${TAG}-linux-arm64.zip" \
    "https://github.com/castlabs/electron-releases/releases/download/${TAG_ENC}/electron-${TAG}-linux-arm64.zip"
fi
EDIST="$WORK/electron-arm64-${TAG}"
ELECTRON_SHA=$(awk '/electron-v.*-linux-arm64.zip/ { found=1; next } found && /sha256:/ { print $2; exit }' flatpak/io.github.veylo.Client.yml)
if [[ ! "$ELECTRON_SHA" =~ ^[a-f0-9]{64}$ ]]; then
  echo "error: pinned arm64 Electron checksum is missing" >&2
  exit 1
fi
if [ ! -d "$EDIST/locales" ]; then
  echo ">> unpacking Electron dist"
  rm -rf "$EDIST"
  mkdir -p "$EDIST"
  unzip -q "$WORK/electron-${TAG}-linux-arm64.zip" -d "$EDIST"
fi
printf '%s  %s\n' "$ELECTRON_SHA" "$WORK/electron-${TAG}-linux-arm64.zip" | sha256sum --check

# --- 2. pack the application for arm64 --------------------------------------
echo ">> packing application (electron-builder --dir --arm64)"
rm -rf dist/linux-arm64-unpacked
npx electron-builder --linux dir --arm64 --publish never \
  -c.electronDist="$EDIST" -c.npmRebuild=false
APP=dist/linux-arm64-unpacked
if [ ! -x "$APP/veylo" ]; then
  echo "error: $APP/veylo missing after pack" >&2
  exit 1
fi

# --- 3. runtime libraries ---------------------------------------------------
# The amd64 template tar ships only x86_64 libraries, so the arm64
# equivalents come from Ubuntu focal (20.04), pinned per release.
PORTS=https://ports.ubuntu.com/ubuntu-ports
DEBS=(
  0486962198502bfd808a4645d453d3d9ee0916c29c4217355b61a3d206d77f4a\|pool/main/libb/libbsd/libbsd0_0.10.0-1_arm64.deb
  c3799b2138619a50a6ff5fdb7e606577fa5111a3549bd07a6f80289a62a68aa1\|pool/main/e/e2fsprogs/libcom-err2_1.45.5-2ubuntu1_arm64.deb
  b04b9461049d1bcfa9b2455d6218d0cdf63414ae17612d8c6cfb8cacaf4ae70b\|pool/main/d/dbus/libdbus-1-3_1.12.16-2ubuntu2_arm64.deb
  d1b5c8750b1ba09cfe97e6dea4afb5ad73bb464d89544d790892562b49d9de13\|pool/main/e/expat/libexpat1_2.2.9-1build1_arm64.deb
  e24a45844340d01b3ce5fd070654fbca61dd9e30ddd038e70b908424a880ad04\|pool/main/k/keyutils/libkeyutils1_1.6-6ubuntu1_arm64.deb
  9d6f0cd4f115b336d04e92305392efe7189d0c25c36ffbfb75e2a44358c2949b\|pool/main/libx/libxss/libxss1_1.2.3-1_arm64.deb
  a66ccdd695daa292cb57c77d1b9fcacd42c761a3a8fd5e1c4b917ddec944ee22\|pool/main/liba/libappindicator/libappindicator3-1_12.10.1+20.04.20200408.1-0ubuntu1_arm64.deb
  293eee889515ec28baab11abfd1cf48146d289c96263105f9f012f4793c2ca1e\|pool/main/libd/libdbusmenu/libdbusmenu-glib4_16.04.1+18.10.20180917-0ubuntu6_arm64.deb
  8005adc5da981510482a1c82528494826d3ac3f4aeb9b859bbf31fbaba9bda77\|pool/main/libd/libdbusmenu/libdbusmenu-gtk3-4_16.04.1+18.10.20180917-0ubuntu6_arm64.deb
  9e455996031d8c3c82bfcbe54b3aec62e72161cc9ad49030f66865bbb1fdfa2c\|pool/universe/libi/libindicator/libindicator3-7_16.10.0+18.04.20180321.1-0ubuntu4_arm64.deb
  b411dff72bde99e11be006cdea740336dfcb006759ae2d9b907104d0fb2659ab\|pool/main/n/nspr/libnspr4_4.25-1_arm64.deb
  4765e8c29a0f00c0a2066da60dd23bf16cd8decc0ba4f1f8dc14ca1274c00b2e\|pool/main/n/nss/libnss3_3.49.1-1ubuntu1_arm64.deb
)
DEBROOT="$WORK/debs/x"
echo ">> verifying arm64 runtime libraries (Ubuntu focal)"
mkdir -p "$WORK/debs"
for entry in "${DEBS[@]}"; do
  checksum="${entry%%|*}"
  f="${entry#*|}"
  b="$WORK/debs/$(basename "$f")"
  [ -f "$b" ] || curl -fL --retry 3 -o "$b" "$PORTS/$f"
  printf '%s  %s\n' "$checksum" "$b" | sha256sum --check
done
if [ ! -f "$WORK/debs/.extracted" ]; then
  for entry in "${DEBS[@]}"; do
    f="${entry#*|}"
    b="$WORK/debs/$(basename "$f")"
    dpkg-deb -x "$b" "$DEBROOT"
  done
  touch "$WORK/debs/.extracted"
fi

# --- 4. assemble the snap root ----------------------------------------------
echo ">> assembling snap root"
STAGE="$WORK/root"
rm -rf dist/snap-build/root
mkdir -p "$STAGE"

# application files
cp -a "$APP/." "$STAGE/"
# not shipped in snaps: the Chromium setuid sandbox (snap confinement replaces
# it) and the flattened license texts electron-builder drops as well
rm -f "$STAGE/chrome-sandbox" "$STAGE/LICENSES.chromium.html" "$STAGE/LICENSE.electron.txt"
# The x86-only abstract-socket binding cannot serve confined snap D-Bus addresses.
rm -f "$STAGE/resources/app.asar.unpacked/node_modules/abstract-socket/build/Release/bindings.node"

# arch-independent files, byte-identical to the amd64 snap
unsquashfs -quiet -f -d "$STAGE" "$SEED" \
  command.sh desktop-init.sh desktop-common.sh desktop-gnome-specific.sh \
  data-dir gnome-platform meta >/dev/null
sed -i \
  -e 's/x86_64-linux-gnu/aarch64-linux-gnu/g' \
  -e 's/^  - amd64$/  - arm64/' \
  "$STAGE/meta/snap.yaml"

# runtime libraries, mirroring the x64 template layout (lib/ vs usr/lib)
X="$DEBROOT"
mkdir -p "$STAGE/lib/aarch64-linux-gnu" "$STAGE/usr/lib/aarch64-linux-gnu"
cp -a \
  "$X"/lib/aarch64-linux-gnu/libdbus-1.so.3* \
  "$X"/lib/aarch64-linux-gnu/libexpat.so.1* \
  "$X"/lib/aarch64-linux-gnu/libkeyutils.so.1* \
  "$X"/lib/aarch64-linux-gnu/libcom_err.so.2* \
  "$X"/usr/lib/aarch64-linux-gnu/libbsd.so.0* \
  "$STAGE/lib/aarch64-linux-gnu/"
cp -a \
  "$X"/usr/lib/aarch64-linux-gnu/libXss.so* \
  "$X"/usr/lib/aarch64-linux-gnu/libappindicator3.so* \
  "$X"/usr/lib/aarch64-linux-gnu/libdbusmenu-glib.so* \
  "$X"/usr/lib/aarch64-linux-gnu/libdbusmenu-gtk3.so* \
  "$X"/usr/lib/aarch64-linux-gnu/libindicator3.so* \
  "$X"/usr/lib/aarch64-linux-gnu/libfreebl3.so \
  "$X"/usr/lib/aarch64-linux-gnu/libfreeblpriv3.so \
  "$X"/usr/lib/aarch64-linux-gnu/libnspr4.so \
  "$X"/usr/lib/aarch64-linux-gnu/libnss3.so \
  "$X"/usr/lib/aarch64-linux-gnu/libnssutil3.so \
  "$X"/usr/lib/aarch64-linux-gnu/libplc4.so \
  "$X"/usr/lib/aarch64-linux-gnu/libplds4.so \
  "$X"/usr/lib/aarch64-linux-gnu/libsmime3.so \
  "$X"/usr/lib/aarch64-linux-gnu/libssl3.so \
  "$STAGE/usr/lib/aarch64-linux-gnu/"
cp -a "$X/usr/lib/aarch64-linux-gnu/nss" "$STAGE/usr/lib/aarch64-linux-gnu/"

chmod -R g-s "$STAGE" # no setgid bits in the image (same as electron-builder)

# --- 5. pack ----------------------------------------------------------------
echo ">> packing $OUT (mksquashfs, xz)"
mksquashfs "$STAGE" "$OUT" -no-progress -quiet -noappend \
  -comp xz -no-xattrs -no-fragments -all-root

# --- 6. verify --------------------------------------------------------------
echo ">> verifying"
rm -rf dist/snap-build/check
mkdir -p "$WORK/check"
unsquashfs -quiet -f -d "$WORK/check" "$OUT" veylo meta/snap.yaml >/dev/null
file -b "$WORK/check/veylo" | grep -q "aarch64" || {
  echo "error: veylo inside the snap is not aarch64" >&2
  exit 1
}
grep -q "  - arm64" "$WORK/check/meta/snap.yaml" || {
  echo "error: snap.yaml does not declare arm64" >&2
  exit 1
}
if unsquashfs -ll "$OUT" | grep -v "root/root" | grep -q .; then
  echo "error: image contains non-root owned entries" >&2
  exit 1
fi
rm -rf dist/snap-build/check

echo ">> done: $OUT"
ls -la dist/snap/
echo ">> upload with: snapcraft upload --release=stable $OUT"
