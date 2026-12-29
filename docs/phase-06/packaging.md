# Orbit Desktop Packaging & Distribution

## Configured Bundle Metadata (`apps/desktop/src-tauri/tauri.conf.json`)

- **Product Name**: `Orbit`
- **Identifier**: `com.lostgit.orbit`
- **Version**: `0.6.0`
- **Publisher**: `LostGit Solutions`
- **Window**: `1440×900` centered (`minWidth: 960`, `minHeight: 640`, resizable)
- **Targets**: `nsis`, `msi`, `dmg`, `appimage`, `deb`
- **Icons**: `32x32.png`, `128x128.png`, `icon.png` (`512×512`), `icon.ico` (multi-size `32/128/256`)
- **Security**: Strict CSP (`default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:`), minimal `core:default` capabilities (zero unrestricted filesystem/shell permissions).

## Current Build Status

- **No installers were generated on this workstation** because:
  1. Visual Studio C++ Build Tools (`link.exe`) are not installed.
  2. Transitive Tauri crate `cargo-platform@0.3.5` requires `rustc >= 1.97` (host has `rustc 1.94.1`).
- **Auto-Updates**: Intentionally unconfigured (`pending signing keys & hosting`). Zero signing keys are committed.

## Requirements for Production Releases

- **Windows**: MSVC Build Tools, `rustup update stable`, EV/OV Authenticode signing certificate.
- **macOS**: macOS runner, Apple Developer ID certificate, `notarytool` notarization.
- **Linux**: WebKitGTK/AppIndicator system libraries on Ubuntu/Fedora build runners.
