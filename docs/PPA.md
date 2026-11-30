# Ubuntu PPA packaging

The PPA accepts Debian source packages, not the `.deb` produced by
electron-builder. This process prepares amd64 source packages for
`ppa:rajen77/veylo` on Ubuntu
22.04 (jammy), 24.04 (noble), 26.04 (resolute) and 26.10 (stonking).
The PPA is published; users install it with:

```sh
sudo add-apt-repository ppa:rajen77/veylo
sudo apt update
sudo apt install veylo
```

## Prepare a source package

Use an isolated Ubuntu 22.04 amd64 build environment with Node.js 22.12 or
newer, npm, Git, Python 3, GCC, `make`, `dpkg-dev`, `xz-utils`, `unzip`
and the libraries needed to run Electron. The preparation step needs internet
access for npm packages and Electron headers. It installs dependencies into
its output directory, not into the checkout. Launchpad's subsequent Debian
build does not need internet access.

Download the amd64 castLabs Electron zip pinned in
[`flatpak/io.github.veylo.Client.yml`](../flatpak/io.github.veylo.Client.yml).
The script checks its SHA-256 against that manifest. Prepare a release from
a clean checkout at the matching `v<version>` tag, with a new version for new
application changes. The maintainer name and email are published in package
metadata and must match a real package maintainer.

```sh
DEBFULLNAME='Maintainer name' DEBEMAIL='maintainer@example.org' \
  ./scripts/prepare-ppa.sh /path/to/electron-linux-x64.zip /path/to/new-output-directory
```

For local testing of uncommitted changes, add `--snapshot` before the zip
path. Snapshots have a lower version than the release and must not be used
as releases. The output directory must not already exist. Preparation leaves
its files there on failure for diagnosis.

The script builds the `abstract-socket` native module against the pinned
Electron ABI on Ubuntu 22.04, verifies that Electron can load it, and places
the production npm dependencies and the prebuilt Electron runtime in the
source archive. The application JavaScript remains source code in the archive
and is copied into the package during the Debian build. Electron and dependency
license notices are retained. The Widevine CDM is not included.
The native build disables V8 deprecation annotations to work around an
[Electron header compatibility issue](https://github.com/electron/electron/issues/53284)
with GCC 11; this does not change the module's runtime behavior.

Each series has its own unsigned `.dsc` and `_source.changes`, while all four
share the same `.orig.tar.xz`. Keep that original archive unchanged for any
subsequent packaging revision of the same upstream version. Build and test the
binary package on every target release before publishing. The script does not
sign or upload anything; publication requires a Launchpad-registered signing
key and a separate explicit release step.
