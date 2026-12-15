# Changelog

## 1.2.0

- Fixed washed-out, oversaturated window colours on NVIDIA under X11 by using software compositing for the window surface while keeping GPU video decoding.
- Fixed Disney+ failing to load after a previous sign-in: the service redirects to an `http://` address, which is now upgraded to HTTPS instead of being blocked.
- Fixed the application menu opening slowly in packaged builds by reusing the menu window between openings.
- Fixed the service chooser and title bar ignoring the appearance setting: the chosen light, dark or system theme is now resolved explicitly and applied consistently.
- Removed the misleading "Region unknown" labels from the service chooser and menu when the region lookup fails.
- Added a search box, favourites-only filter and provider notes to the service chooser.
- The chooser now closes the preferences section while a service is selected, keeping the support row visible.
- An approximate country is now derived by the collector for the usage statistics, and the region lookup uses the project-owned endpoint.
- Prevented insecure network requests: the app now blocks non-HTTPS requests and secure websocket requests are allowed on allowlisted hosts.
- The application menu now honours the chosen theme and keeps its state after a service switch.
- Window bounds are clamped to the current display configuration, so a window restored from a disconnected monitor stays reachable.
- Added `SHA256SUMS` to GitHub releases and pinned the arm64 Electron checksums used by the snap build.

## 1.1.0

- Added anonymous usage statistics, **on by default** with a one-time first-run notice and an easy opt-out. Only an allowlisted set of fields is sent or derived by the collector (app version, OS and version, architecture, feature names, error categories, an approximate session length and country). It never sends or stores file names or paths, command-line arguments, environment variables, hostname, precise IP address, username or email address, or user content.
- Added `--enable-telemetry` / `--disable-telemetry` flags and a `--help` screen documenting them.
- Added a **Send anonymous usage statistics** switch to the service chooser.
- Telemetry honours `DO_NOT_TRACK=1`, `NO_ANALYTICS=1` and `VEYLO_NO_TELEMETRY=1`, which take precedence over the stored choice and are re-checked on every start.
- Transmission is asynchronous and fire-and-forget: it never blocks the app, times out after 3 seconds and fails silently.
- Added `--telemetry-owner` (or `VEYLO_TELEMETRY_OWNER=1`) to mark a machine as the maintainer's own, so it is excluded from the user-facing statistics.
- Added sweet.tv as a supported service, presented as Linux Chrome.
- Added Kanopy as a supported service, presented as Linux Chrome.
- Added Stremio as a supported service, presented as Linux Chrome.

## 1.0.0

- Added Canal+ (myCANAL) as a supported service, presented as Linux Chrome.
- Added Rakuten Viki as a supported service, presented as Windows Chrome.
- Added KOCOWA+ as a supported service, presented as Linux Chrome.
- Added Youku as a supported service, presented as Linux Chrome.
- Added Bilibili as a supported service, presented as Linux Chrome.

## 0.9.5

- Redesigned the service chooser with a GNOME/Adwaita-inspired look: lighter service cards, settings-style preference rows, refined switches and dropdowns, tighter spacing and a consistent system font stack.
- Added an Appearance setting (System, Light or Dark) to the chooser. It themes Veylo's chooser, title bar and application menu; the streaming websites are unchanged.
- The chooser now sizes itself to the full service list and arrangement controls, widening when needed and scrolling only when the content cannot fit the display.
- Added a close button to the chooser. Escape closes it, or finishes arranging first while arranging services.
- Replaced the native application menu with a themed popup, fixing the intermittently transparent menu on X11.
- Restyled the title bar with the shared design tokens and aligned it with the chooser.
- Prepared Ubuntu PPA packaging for 22.04, 24.04, 26.04 and 26.10 (amd64), published as `ppa:rajen77/veylo`.
- Reviewed and simplified code comments; comments are English-only and explain intent.
- Added regression tests for the menu popup and the chooser layout.

## 0.9.4

- Added optional Patreon support links to the service chooser and About dialog.
- Report invalid update feeds instead of silently ignoring a missing version.
- Honor explicitly configured libva driver paths when detecting NVIDIA decoding support.
- Fall back to the player's controls when direct playback fails, and log failures when no fallback is available.
- Keep the title bar in sync when its own insertion coincides with other page mutations.
- Reviewed and simplified code comments and added regression tests.

## 0.9.0

- Added favorite services and custom ordering, saved in the service chooser.
- Show all services by default, mark regional restrictions and ask for confirmation before opening an unavailable or unknown-region service. An optional filter hides these services; Veylo does not provide a VPN.
- Keep the chooser and player on the last-used monitor, including after moving the chooser to another display.
- Extended service shortcuts to `Ctrl+Shift+1`…`Ctrl+Shift+9`, then `Ctrl+Shift+A`, `B` and so on, skipping reserved letters.
- Added developer information and links to the About dialog.

## 0.8.0

- Added YouTube, YouTube Music and Plex.
- Extended media controls to audio playback and fixed the YouTube title bar and Plex page layout.

## 0.7.0

- Added Pluto TV and Tubi (both free, ad-supported).
- Regional availability: the chooser, the Service menu and `--service` only offer the services that stream in the country resolved from the client's IP (`VEYLO_REGION` pins it).
- Added Peacock (US only) and Paramount+ (29 countries), both presented as Windows Chrome because their help pages list no Linux browser.

## 0.6.0

- Update checks now default to the GitHub releases feed (`VEYLO_UPDATE_FEED` still overrides it).
- Deny-by-default permission policy: only fullscreen, the EME identifier and clipboard writes are granted.
- Sign-in popups are subject to the same navigation allowlist as the main window.
- `--service=<id>` launches a service directly; a second launch with the flag switches the running instance.
- `Ctrl+1`…`Ctrl+9` switch services; the launch window supports arrow keys and number keys.
- Fixed the Service menu marking the last entry instead of the active service.
- Renamed the SkyShowtime icon (`skyshotime.jpg` → `skyshowtime.jpg`).
- Tests for the services registry, permission policy, launch-window layout and CLI parsing; Dependabot and a tag-triggered release workflow.

## 0.5.0

- Added SkyShowtime and Crunchyroll.
- Provider icons converted from PNG to JPEG to reduce the package size.
- The launch window sizes itself to the number of services.

Earlier releases: see the [GitHub releases](https://github.com/rajen77/veylo/releases).
