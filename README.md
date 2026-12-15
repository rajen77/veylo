# Veylo
[![veylo](https://snapcraft.io/veylo/badge.svg)](https://snapcraft.io/veylo)
[![veylo](https://snapcraft.io/veylo/trending.svg?name=0)](https://snapcraft.io/veylo)

A lightweight desktop client for streaming services on Linux — Disney+,
Netflix, Max, Apple TV+, Prime Video, SkyShowtime, Crunchyroll, Pluto TV, Tubi,
Peacock, Paramount+, Canal+, Rakuten Viki, KOCOWA+, Youku, Bilibili, sweet.tv,
Kanopy, Stremio, YouTube, YouTube Music and Plex — built on
[Electron for Content Security](https://github.com/castlabs/electron-releases)
(castLabs' Electron fork) so that protected playback works through Widevine.

> **Unofficial.** This client is not endorsed by, sponsored by, or connected to
> Disney, Netflix, Warner Bros. Discovery, Apple, Amazon, Paramount, NBCUniversal,
> Fox, Canal+, Rakuten, KOCOWA, Alibaba, Bilibili, sweet.tv, Kanopy, OverDrive,
> Stremio, Google, Plex, or their parent companies. "Disney+", "Netflix", "Max",
> "Apple TV+", "Prime Video", "SkyShowtime", "Crunchyroll", "Pluto TV", "Tubi",
> "Peacock", "Paramount+", "Canal+", "Rakuten Viki", "KOCOWA+", "Youku",
> "Bilibili", "sweet.tv", "Kanopy", "Stremio", "YouTube", "YouTube Music" and
> "Plex" are trademarks of their respective owners. The
> client renders each service's own web player; it does not bypass DRM or
> reverse engineer any streaming service.

## Why a dedicated client

Browsers keep a full multi-process engine, extension machinery, and history
service alive around a single site. This client loads only the streaming
service you pick, which cuts the resident memory and background CPU that a
browser spends on everything else.

## Features

- A startup chooser for the streaming service, a menu entry to switch between
  them, and an option to open the last used one automatically
- Each service keeps its own session, so sign-ins stay separate
- Interface in English, Hungarian and German: it follows the system language,
  and the Language menu overrides it — for the interface and for the browser's
  own language (`Accept-Language`, `navigator.language`), so the services offer
  their content in that language too (see [Translations](#translations))
- Widevine playback through castLabs Electron (`SW_SECURE_DECODE`)
- VA-API hardware video decoding, including the NVIDIA shim path
- MPRIS integration, so media keys and desktop widgets control playback
- Tray icon with a show/hide toggle
- Fullscreen and picture-in-picture
- A built-in title bar with window controls, including a fullscreen button
- Window state is remembered: windowed, maximized or fullscreen, the position
  and size, and which monitor it was on
- Single-instance lock, so a second launch focuses the running window
- Flatpak packaging, an Ubuntu PPA and an update check against the GitHub releases (override with `VEYLO_UPDATE_FEED`)
- Favorite services, custom ordering and optional hiding of region-restricted services (see [Regional availability](#regional-availability))
- Optional Patreon support for the independent developer, available from the chooser and About dialog
- Anonymous usage statistics — on by default, opt out any time (see [Telemetry](#telemetry))

Choose System, Light or Dark under **Appearance** in the service chooser.
This changes Veylo's chooser, title bar and application menu without changing
the streaming websites. Confirmation and system dialogs use the desktop's
native styling.
Close the chooser with its close button or Escape. While arranging services,
Escape finishes arranging first.

## Telemetry

Veylo sends **anonymous usage statistics** to help improve the software. It
is **on by default**: the first run explains what is sent and how to turn it
off, and the choice is stored locally so you are asked only once. You can opt
out at any time.

### What is collected

Only the following client fields leave your machine, or are derived by the collector:

| Field | Example | Purpose |
| --- | --- | --- |
| Installation identifier | `1a9244ec-…` | A random UUID that counts each installation once |
| Application version | `1.2.0` | Which releases are in use |
| Operating system and version | `Ubuntu 26.04` | Which platforms to support |
| Architecture | `x64` | Which builds matter |
| Features used | `app:start,service:switch` | Which parts are worth maintaining |
| Error categories | `NetworkError` | Which failures are common |
| Session length | `5-30 minutes` | A coarse bucket, never an exact duration |
| Approximate country | `Hungary` | Derived by the collector from the connection |

### What is never collected

- File names, file paths or directory names
- Command-line arguments and flag values
- Environment variable names and values
- Hostname or precise IP address
- Username, email address or any other personal identifier
- Anything you type into the application

The identifier is a random UUID generated on first run. It is **not** derived
from hardware, and it cannot be linked to your identity. The collector is
operated by the project itself — no third-party analytics service is involved —
and it is configured not to log client IP addresses. The collector uses the
connection address transiently to derive a two-letter country code; the IP
address itself is not retained.

Veylo also requests that same approximate country from the project-owned
region endpoint before showing the provider picker. This call is used only for
regional availability, is not sent to third-party geolocation services and does
not create a usage event.

### Turning it on or off

Telemetry is enabled by default. To turn it off, use any of:

```bash
veylo --disable-telemetry         # saves the opt-out
```

or the **Send anonymous usage statistics** switch in the service chooser, or by
setting `enabled = false` in `~/.config/veylo/telemetry.conf`.

To turn it back on:

```bash
veylo --enable-telemetry          # saves the opt-in
```

### Opt-out signals

These environment variables **always win**, even if you previously enabled
telemetry, and they are re-checked on every start:

```bash
export DO_NOT_TRACK=1             # the cross-project standard
export NO_ANALYTICS=1
export VEYLO_NO_TELEMETRY=1       # Veylo-specific
```

### How it is sent

Transmission is asynchronous and fire-and-forget: it runs off the main thread,
never delays startup or shutdown, and never shows an error. Requests time out
after 3 seconds and are silently discarded if they fail. The payload is a
simple `key:value` list sent over HTTPS.

The collector is operated by the project itself — no third-party analytics
service is involved. Its source lives in [`server/`](./server), which is kept
out of the application packages and out of version control; see
[`server/README.md`](./server/README.md) for how to run your own instance.

### Statistics

The collected data is **not published**. It is visible only to the project
maintainer, through the token-protected dashboard that ships with the
collector:

```
https://<collector-host>/?token=<dashboard-token>
```

The dashboard shows installation counts, active installations, events, a daily
series, the version and platform breakdown, the most-used features and the
error categories. The token is generated on the server and never leaves it.

The maintainer's own machines are excluded from the user-facing numbers. They
are marked with `veylo --telemetry-owner` (or `VEYLO_TELEMETRY_OWNER=1`) and the
collector splits them into a separate `audience`, which the dashboard can show
on its own.

## Supported services

| Service | Presented as | Notes |
| --- | --- | --- |
| Disney+ | Windows Chrome | Rejects Electron/Linux clients and serves them low resolutions |
| Netflix | Linux Chrome | Verifies the user agent's platform against the Widevine CDM's claim; a Windows spoof breaks playback (E100) |
| Max (HBO) | Linux Chrome | Plays on Linux as-is |
| Apple TV+ | Windows Chrome | Refuses to play on a Linux identity; hardware-secure Widevine requests are downgraded to software-secure (see `src/eme.js`) |
| Prime Video | Linux Chrome | Plays on Linux as-is; sign-in happens on the regional `amazon.*` domains, which the allowlist covers |
| SkyShowtime | Linux Chrome | Plays on Linux as-is; 22 European countries |
| Crunchyroll | Linux Chrome | Plays on Linux as-is |
| Pluto TV | Linux Chrome | Plays on Linux as-is; free, ad-supported; 30 countries |
| Tubi | Linux Chrome | Plays on Linux as-is; free, ad-supported; 12 countries, the EU excluded |
| Peacock | Windows Chrome | Refuses Linux clients; US and five US territories only |
| Paramount+ | Windows Chrome | Refuses Linux clients; 29 countries (Hungary included) |
| Canal+ | Linux Chrome | Plays on Linux as-is; France, Poland, Switzerland, Hungary, Czechia, Slovakia, the French overseas territories and French-speaking Africa |
| Rakuten Viki | Windows Chrome | Refuses Linux clients; available in most countries |
| KOCOWA+ | Linux Chrome | Plays on Linux as-is; the Americas, Europe and Oceania |
| Youku | Linux Chrome | Plays on Linux as-is; the international site, offered without a country filter |
| Bilibili | Linux Chrome | Plays on Linux as-is; offered without a country filter |
| sweet.tv | Linux Chrome | Plays on Linux as-is; 19 markets in Central, Eastern and South-Eastern Europe |
| Kanopy | Linux Chrome | Plays on Linux as-is; free with a participating library card or university login; offered without a country filter |
| Stremio | Linux Chrome | No DRM; browses the addon catalogue and plays direct-link streams. Torrent and P2P playback needs the separate Stremio Service, which the allowlist does not reach |
| YouTube | Linux Chrome | Experimental; Google sign-in and playback have not been verified |
| YouTube Music | Linux Chrome | Experimental; Google sign-in and audio playback have not been verified; available in [listed regions](https://support.google.com/youtubemusic/answer/6313540) |
| Plex | Linux Chrome | Experimental; sign-in, free content and personal media servers have not been verified |

Switch services in the current menu order with `Ctrl+Shift+1`…`Ctrl+Shift+9`,
followed by `Ctrl+Shift+A`, `Ctrl+Shift+B` and so on. The letters I, P and R
are reserved for existing shortcuts. You can also launch one directly, skipping
the chooser:

```bash
veylo --service=netflix
```

Each service keeps its own session partition, so sign-ins never mix. The
per-service platform identity is documented in `src/services.js` and
`src/user-agent.js`.

Google may refuse sign-in from embedded browsers. Plex content availability varies by
country, and its own server access may depend on the server's network and
security settings. YouTube Music availability is marked using Google's published locations
(Russia is temporarily unavailable; South Korea requires a paid membership).
Canal+ availability is marked using the app's rollout markets; the catalogue
differs between France, Poland, Switzerland, Hungary, Czechia, Slovakia and the
African territories, and a local subscription may be required.
Rakuten Viki is offered in most countries, but individual titles are licensed
per region, so the catalogue still varies by country.
KOCOWA+ is offered in the Americas, Europe and Oceania; South Korea, Japan and
the rest of Asia are excluded, and the catalogue is licensed per region.
Youku is the international site (`youku.tv`), which is offered without a country
filter; the mainland Chinese catalogue on `youku.com` is not reachable from
outside China, and individual titles are still licensed per region.
Bilibili is offered without a country filter; the site is reachable worldwide,
but licensed anime and premium titles are still restricted per region.
sweet.tv availability is marked using the markets the site publishes localised
storefronts for; the catalogue and the language options differ between them, and
a local subscription may be required.
Kanopy is offered without a country filter; it is free with a participating
public library card or university login, so the catalogue depends on the
institution you sign in through.
Stremio is offered without a country filter. It serves no DRM-protected content,
so it plays without Widevine. Its addons supply media from arbitrary hosts, which
the allowlist cannot cover: browsing the catalogue and playing direct-link
streams (such as the YouTube and public-domain addons) works, while torrent and
P2P playback needs the separate Stremio Service running on `127.0.0.1:11470`,
which this client does not reach.
YouTube and Plex are offered without a country filter; that does not guarantee
that every title or feature is available everywhere.

### Regional availability

Some services only license their catalogue to certain countries and answer
anything else with a location screen. At startup the client resolves the
country from its own IP address (one request to a geolocation endpoint, see
`src/region.js`). All services are shown by default; those not listed in the
detected country are marked, and opening them requires confirmation each time,
including on automatic startup or through `--service`. When the country cannot
be determined, restricted services are marked as unknown instead. A system-wide
VPN may be needed; Veylo does not provide one, and VPNs may be blocked.
The country is detected once per launch, so restart Veylo after connecting or
disconnecting a VPN to refresh the availability labels.

Select **Arrange** in the chooser to show the star and arrow buttons; mark
favorites and change their order, then select **Done - save** to save. Favorites
appear first; the arrows reorder services within their group. Closing the chooser
also saves any unfinished arrangement.
The chooser and Streaming Service menu can hide or show services unavailable
in the detected country (including those whose availability is unknown).
Preferences are saved locally. The chooser automatically sizes itself for the
full list and arrangement controls, widening when needed. It scrolls if the
content cannot fit on the display.
Open the chooser again via Streaming Service → Choose and arrange services.

Set `VEYLO_REGION=<ISO 3166-1 alpha-2>` (for example `VEYLO_REGION=US`) to pin
the country without the lookup.

## Requirements

- Linux, x86_64 or aarch64 — castLabs publishes Electron builds for both
- A desktop session, X11 or Wayland (Chromium selects the backend itself)
- Node.js 20 or newer when building from source
- A Widevine CDM — supplied by the castLabs build and fetched on first run

Some services stream DRM-protected content. For those, expect up to 720p
through the software-secure L3 path; higher resolutions may require a
hardware-secure path that this configuration does not provide.

## Distribution support

The client is not tied to any one distribution. Nothing in the application code
reads a distribution-specific path; the only per-distribution knowledge is where
VA-API drivers live, and that list is discovered at runtime rather than
hardcoded (see [docs/NVIDIA.md](./docs/NVIDIA.md)).

| Way to install | Fedora / openSUSE | Debian / Ubuntu | Arch | Anything else |
| --- | --- | --- | --- | --- |
| Flatpak | yes | yes | yes | yes — the most portable option |
| Snap | yes | yes | yes | yes — what Ubuntu Software installs |
| AppImage | yes | yes | yes | yes — single file, no root |
| Ubuntu PPA (`apt`) | no | yes — Ubuntu 22.04 and later | no | no |
| Native package | `rpm` | `deb` | `pacman` | `tar.xz` |
| Build from source | yes | yes | yes | yes |

The build produces every format at once:

```bash
npm run dist:all
```

Individual formats have their own scripts — `dist` (AppImage + tar.xz),
`dist:deb`, `dist:rpm`, `dist:pacman`, `dist:snap` — and `npm run flatpak`
builds the Flatpak. Snap specifics live in [docs/SNAP.md](./docs/SNAP.md).
The Ubuntu PPA is published for Ubuntu 22.04 and later — see
[Installing from the Ubuntu PPA](#installing-from-the-ubuntu-ppa) — and its
source-package preparation process is documented in [docs/PPA.md](./docs/PPA.md).
GitHub releases include `SHA256SUMS` for verifying each attached package.

**AppImage carries its own copy of each library**, so it does not depend on the
distribution's package versions. That makes it the most reliable choice on a
distribution the project has not been tested against, and it needs no root.
Flatpak is the better choice when you want stronger isolation and automatic
updates.

Distributions using a musl libc (Alpine) are **not** supported. Electron
requires glibc, which is a limitation of the runtime rather than of this client.

## Known playback bug in the Electron build (error 83)

Disney+ may fail with **error code 83**. Inside the player this is an audio
decoder failure, not a DRM or account problem:

```text
PipelineStatus::DECODER_ERROR_NOT_SUPPORTED: audio decoder initialization
failed with DecoderStatus::Codes::kUnsupportedConfig
```

Disney+ streams Dolby Digital Plus (`ec-3`) audio, but castLabs' Electron ships
a `libffmpeg.so` with no AC-3 or E-AC-3 decoder. The build nevertheless reports
that it *can* play Dolby:

| Capability query | Chrome 155 | castLabs Electron |
| --- | --- | --- |
| `MediaSource.isTypeSupported('audio/mp4; codecs="ec-3"')` | `false` | `true` |
| `audio.canPlayType('audio/mp4; codecs="ec-3"')` | `""` | `"probably"` |

Disney+ trusts those answers, serves `ec-3`, and playback then dies. The client
corrects the reported capabilities so Disney+ selects AAC instead, which the
build can decode. Only codec queries are affected; no media stream is altered
and the DRM path is untouched. See `src/codecs.js`.

## Running from source

```bash
npm install
npm start
```

`npm install` downloads the castLabs Electron build and fetches the Widevine
CDM. Start with diagnostics when something does not work:

```bash
npm run start:debug
```

## Window behaviour

The window is frameless and draws its own title bar, which carries the menu,
fullscreen, minimize, maximize and close buttons. The strip is part of the page
rather than a native title bar, so it cannot cover the service's own header;
the page is asked to leave the strip's height empty instead.

- **Fullscreen** is available from the title bar button, from View ▸ Fullscreen
  in the menu, and with <kbd>F11</kbd> or <kbd>Alt</kbd>+<kbd>Return</kbd>. In
  fullscreen the strip hides itself and reappears when the pointer reaches the
  top edge, so the button that entered fullscreen can also leave it.
- **Dragging** the strip moves the window, and double-clicking it toggles
  maximize. Right-clicking it opens the application menu.
- **Closing** the window quits the client. The tray icon can still show the
  window again while it is running.
- **Window state is remembered** between runs: whether the window was windowed,
  maximized or fullscreen, its position and size, and which monitor it was on.
  The service chooser opens on the monitor where the chooser or player was last
  closed, and a chosen service opens on the chooser's current monitor. If the
  saved monitor is disconnected, the primary monitor is used. Window placement
  can be restricted by Wayland compositors.
  Player state is also saved during use; the chooser's monitor is saved when
  it closes. The state is stored in
  `~/.var/app/io.github.veylo.Client/config/veylo/window-state.json`
  under Flatpak, or `~/.config/veylo/window-state.json`
  otherwise. Deleting that file resets the window to its defaults.

## Installing from the Ubuntu PPA

On Ubuntu 22.04 (jammy) and later, install Veylo from the
[`ppa:rajen77/veylo`](https://launchpad.net/~rajen77/+archive/ubuntu/veylo)
archive. The PPA carries amd64 packages for 22.04, 24.04, 26.04 and 26.10:

```bash
sudo add-apt-repository ppa:rajen77/veylo
sudo apt update
sudo apt install veylo
```

`add-apt-repository` fetches the archive's signing key, so no manual key
import is needed. Afterwards `apt` keeps the client up to date together with
the rest of the system:

```bash
sudo apt update && sudo apt upgrade
```

The package installs the application, its desktop entry and its icon, and
pulls in the runtime libraries Electron needs. The Widevine CDM is fetched on
first run, as with every other installation method. To remove it again:

```bash
sudo apt remove veylo
sudo add-apt-repository --remove ppa:rajen77/veylo
```

## Installing as a Flatpak

```bash
npm run flatpak
flatpak run io.github.veylo.Client
```

No root privileges are needed; the app is installed to the user installation.
See [docs/FLATPAK.md](./docs/FLATPAK.md) for the sandbox decisions that the
manifest encodes.

## Hardware video decoding

Without a VA-API driver, playback is decoded on the CPU. On NVIDIA this needs
the `nvidia-vaapi-driver` shim:

```bash
sudo apt install nvidia-vaapi-driver libva2 vainfo
```

The client detects the shim, wires libva to it, and warns when it is missing.
Details and troubleshooting: [docs/NVIDIA.md](./docs/NVIDIA.md).

Inside Flatpak the equivalent is the VA-API extension:

```bash
flatpak install flathub org.freedesktop.Platform.VAAPI.nvidia
```

## The process sandbox

Chromium's sandbox needs either user namespaces or a setuid `chrome-sandbox`
helper, and a few common setups provide neither:

- Ubuntu 24.04 and later set
  `kernel.apparmor_restrict_unprivileged_userns=1`, which denies namespace
  creation to unconfined processes.
- An unpacked Electron build ships `chrome-sandbox` without the setuid bit, so
  the fallback helper cannot be used either.

When neither route exists, Chromium's zygote cannot start and no window ever
appears. The launcher detects this before starting the binary and reports it:

```text
[launcher] Chromium process sandbox is unavailable (apparmor-userns-restricted); starting without it.
[launcher] To re-enable it: sudo chown root:root /path/to/chrome-sandbox && sudo chmod 4755 /path/to/chrome-sandbox
```

Preferred fix — give the helper the permissions it expects, which preserves the
sandbox:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

Set `VEYLO_FORCE_SANDBOX=1` to require the sandbox and refuse to fall back, or
`VEYLO_DISABLE_SANDBOX=1` to disable it explicitly.

Inside Flatpak the sandboxing story is different and is covered in
[docs/FLATPAK.md](./docs/FLATPAK.md).

## Logs

Diagnostics go to stderr and, when `VEYLO_LOG_FILE` is set, to that file. Inside
Flatpak output is redirected there by default because the sandbox wrapper does
not preserve stdout:

```bash
tail -f ~/.var/app/io.github.veylo.Client/.local/state/veylo/client.log
```

If you start the app from a terminal, Chromium also emits D-Bus messages such as
the following. They come from the bundled Chromium build probing services it
does not find in the sandbox and have no effect on playback:

```text
ERROR:dbus/bus.cc:406] Failed to connect to the bus: Failed to connect to
socket /run/dbus/system_bus_socket: No such file or directory
ERROR:dbus/object_proxy.cc:572] Failed to call method:
org.freedesktop.DBus.Properties.GetAll: object_path= /org/freedesktop/UPower/devices/DisplayDevice
```

To silence them, either redirect stderr or launch through the desktop entry
(`flatpak run io.github.veylo.Client`), which does not attach a
terminal.

## Building installers

```bash
npm run dist:all   # every format: AppImage, deb, rpm, pacman, tar.xz, snap
npm run pack       # unpacked directory
```

## Project layout

```text
src/          application code (main process, plus the preload that draws the title bar)
locales/      interface strings, one JSON file per language
scripts/      launcher, icon generation, packaging hooks, Flatpak build
test/         unit tests (`npm test`, node's built-in test runner)
flatpak/      manifest, desktop entry, metainfo, vendored npm sources
debian/       Debian/Ubuntu packaging for the PPA
docs/         Flatpak, Snap, PPA and NVIDIA notes
etc/          local notes and the telemetry specification (not shipped)
server/       telemetry collector (operator-side, not shipped, not in Git)
```

## Translations

Every user-visible string lives in [`locales/`](./locales), one JSON file per
language, with `en.json` as the base language. The files are picked up
automatically, so adding a language means copying `en.json`, translating the
values and dropping the file back in — no code change. See
[`locales/README.md`](./locales/README.md) for the steps.

## License

MIT — see [LICENSE](./LICENSE), as also declared in `package.json`.
