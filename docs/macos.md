# macOS (Apple Silicon)

Soothsayer targets Apple Silicon Macs (M1 and newer), running macOS 13 Ventura
or later. Releases contain native `arm64` Electron, SQLite, and process-helper
binaries. Intel Macs and Rosetta builds are not release targets.

## Install and update

Download `Soothsayer-macOS-arm64.dmg` from [GitHub Releases](https://github.com/navali-creations/soothsayer/releases/latest),
open it, and drag Soothsayer into Applications. Eject the disk image before
launching the installed copy.

By default, Mac releases are ad-hoc signed, without an Apple Developer certificate
or notarization. On first launch, macOS may block the app. After attempting to
open it, use **System Settings → Privacy & Security → Open Anyway** if you trust
the download. See [Apple's instructions](https://support.apple.com/en-us/102445).
Managed Macs may prevent this override.

Soothsayer checks for new versions and opens the release download page when an
update is available. Quit the old app and replace it in Applications. Native
automatic installation is enabled only for builds made with Apple signing.
Signing is optional; no Apple account is needed to build or publish the default
Mac artifacts.

Without a consistent Developer ID signature, macOS may ask for Keychain access
again after replacing the app, and open-at-login behavior needs verification on
the target Mac. [Electron documents these signing limitations](https://www.electronjs.org/docs/latest/tutorial/code-signing).

## Client logs and game detection

Select the game's `Client.txt` in the setup wizard. For Steam, use **Manage →
Browse local files**, then locate the game's logs folder. The file picker can
enter app bundles; **Command+Shift+G** also accepts hidden Library paths. Log
locations can differ between standalone, Steam, and custom game installations.

The native helper uses macOS `libproc` to identify executable paths in recognized
PoE app bundles. It does not inspect game memory or enumerate external window
titles, and does not request Accessibility or Screen Recording permission.
Launchers, crash reporters, and Wine clients are excluded. Both games have
separate process states. Tracking sessions can still be started when detection
is unavailable.

The overlay is configured to remain visible across Spaces, including fullscreen
Spaces. Real gameplay validation is still required for the native client's
fullscreen modes and actual deck-opening log records. Automated CI tests verify
the Mac helper, app startup, Dock restoration, overlay flags, and shutdown;
they do not launch Path of Exile.

## Develop and build

On an Apple Silicon Mac, install the pinned Node version, pnpm, Rust, and Xcode
Command Line Tools. Use the same development commands as other platforms.

```sh
pnpm install --frozen-lockfile
pnpm start
pnpm make --arch=arm64
```

Forge produces a DMG under `out/make/dmg/arm64/` and an update-compatible ZIP under
`out/make/zip/darwin/arm64/`. Both contain the native helper under
`Soothsayer.app/Contents/Resources/poe-process-helper/`. Mac packaging requires an
Apple Silicon macOS host; cross-packaging from Windows/Linux is rejected so a
helper for the wrong OS or architecture cannot be shipped accidentally.

The CI workflow runs on the `macos-15` Apple Silicon runner, tests Rust and both
Vitest suites, builds DMG/ZIP artifacts, smoke-tests the packaged app, and runs the existing Playwright runner
with temporary user profiles. Its artifacts are available without signing
secrets. The publish workflow includes Mac artifacts in normal version releases.

## Optional Developer ID signing

To remove the unidentified-developer installation step and enable Squirrel.Mac
automatic updates, add these GitHub Actions secrets:

| Secret | Value |
| --- | --- |
| `MAC_CERTIFICATE_BASE64` | Base64-encoded Developer ID Application `.p12`, including the private key |
| `MAC_CERTIFICATE_PASSWORD` | Password for the `.p12` |
| `MAC_SIGN_IDENTITY` | Full `Developer ID Application: … (TEAMID)` identity |
| `APPLE_API_KEY_BASE64` | Base64-encoded App Store Connect API `.p8` key |
| `APPLE_API_KEY_ID` | API key ID |
| `APPLE_API_ISSUER` | API issuer ID |

Then set the repository variable `MACOS_SIGNING_ENABLED=true`. The release job
imports the certificate into a temporary keychain, signs the bundle (including
SQLite and the Rust helper), notarizes and staples it, and checks its signatures
and Gatekeeper assessment before uploading. Missing credentials fail signed
builds instead of silently publishing an unsigned replacement. The temporary
keychain and credential files are removed even if the build fails.

For local signed builds, set `SOOTHSAYER_MAC_SIGN=true`, `MAC_SIGN_IDENTITY`,
`APPLE_API_KEY_PATH`, `APPLE_API_KEY_ID`, and `APPLE_API_ISSUER`; the certificate
must already be available in the local keychain. `APPLE_API_KEY_PATH` points to
the `.p8` file. Keep credentials outside the repository. See the
[Forge signing guide](https://www.electronforge.io/guides/code-signing/code-signing-macos).

## Before declaring native-client compatibility verified

- Confirm deck-opening and location messages from a real Mac `Client.txt` are
  parsed, including log rotation and session resume.
- Confirm the native client's app bundle and executable match the helper's
  classifier; unknown bundle layouts remain undetected rather than being
  guessed from a partial process name.
- Test Steam and standalone login callbacks, Keychain persistence, and opening
  a downloaded DMG on a clean Mac account.
- Test overlay visibility and input in windowed/fullscreen modes, multiple
  Spaces, Retina scaling, and disconnected external monitors.
- Verify a version-to-version manual replacement; for signed releases, also
  verify the Squirrel.Mac update path with two signed versions.
