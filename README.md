# File in Image

[![GitHub Pages](https://github.com/ttomohisa/htmlapps-file-in-image/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ttomohisa/htmlapps-file-in-image/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Single HTML](https://img.shields.io/badge/distribution-single%20HTML-0ea5e9)](https://ttomohisa.github.io/htmlapps-file-in-image/)

[日本語版 README](README.ja.md)

A browser-only tool that hides one arbitrary file inside image pixels and recovers it later from the generated PNG. No account or installation is required, and the selected image, payload, password, and recovered bytes stay on the device.

## 🚀 Live demo

### [Open File in Image on GitHub Pages](https://ttomohisa.github.io/htmlapps-file-in-image/)

GitHub Pages delivers the initial HTML. After it loads, image decoding, GZIP, encryption, adaptive embedding, generated-PNG verification, and recovery run locally in the browser. The app does not upload the selected files.

[![File in Image screenshot](assets/screenshot-en.png)](https://ttomohisa.github.io/htmlapps-file-in-image/)

## Features

The header language button shows its target (`EN` / `JA`) with a localized accessible name and tooltip. At widths of 820 px or less, the “Fully local processing” badge and footer are hidden. Help always includes the privacy explanation and app version.

- **Hide one arbitrary file inside an image** — Use a PNG, JPEG, or WebP carrier and save the result as PNG.
- **Clear a selection** — Remove one input in Embed or reset Extract, even while the file is loading.
- **Check real capacity before embedding** — Capacity is calculated from fully opaque RGB pixels and the actual prepared payload size.
- **Compress only when it helps** — The complete inner container is GZIP-compressed only when that makes it smaller.
- **Optional password protection** — Protect the embedded data, including the original filename, with PBKDF2-HMAC-SHA-256 and AES-256-GCM.
- **Prefer higher-detail image areas** — Adaptive 8×8 analysis prioritizes visually busy regions while keeping deterministic recovery.
- **Verify before Save** — The generated PNG is decoded again and the original file must be recovered and SHA-256 verified before Save is enabled.
- **Recover older File in Image output** — New PNGs use format version 1. PNGs created with v0.2.0–v0.8.0 (format version 0) can still be opened.
- **Private single-HTML operation** — Runtime dependencies are zero, `connect-src 'none'` blocks runtime network access, and Japanese/English UI is included.

## Quick start

### Use the web demo

Open the [GitHub Pages demo](https://ttomohisa.github.io/htmlapps-file-in-image/). No installation or account is required.

### Build a local single HTML

1. Download or clone this repository.
2. Run `build-standalone.bat` on Windows.
3. Open `dist/index.html`.
4. You can later open that generated file directly with `file://`.

The application has no third-party runtime package to download. The normal builder uses Windows PowerShell. Full repository verification also runs the format regression with Node.js 24.

## Usage

### Embed a file

1. Choose or drop a PNG, JPEG, or WebP carrier image.
2. Choose one payload file up to 32 MiB.
3. Confirm that the prepared payload fits the displayed capacity.
4. Optionally enable password protection and enter the password twice.
5. Select **Embed in image**.
6. Wait for the app to create the PNG and automatically recover the file from that generated PNG.
7. Edit the suggested PNG filename if needed, then save it.

After a file is selected, the picker becomes compact. You can still replace it with the **Change** button or by dropping another file onto the same area.

Use **Clear selection** below either picker to remove only that input, including while it is loading. The other input and password settings stay in place. Clearing or replacing either input invalidates the previous generated PNG, so embed again before saving. No original file is deleted. You can choose the image and payload in quick succession; their loading is independent.

### Recover a file

1. Switch to **Extract**.
2. Choose or drop the original PNG created by File in Image. JPEG and WebP are supported only as carrier images in Embed.
3. If the PNG is protected, the password field comes into view. After an incorrect password, type again to replace it.
4. Select **Extract file**.
5. The app verifies the embedded SHA-256 digest before enabling Save.
6. Edit the recovered filename if needed and save the file.

**Clear selection** returns focus to **Choose encoded PNG**. It stops any pending read or recovery and clears the preview, password, errors and recovered file. Files on your device and your work in Embed stay intact.

### Password visibility

Each password field has a show/hide button. Turning password protection off, or choosing another protected PNG on the Extract side, returns the field to masked display.

### Help and narrow screens

If an image does not open from the phone’s photo picker, use **Choose from files** instead.

At 820 px or less, the save confirmation appears below the result card so you can still edit the filename or save again.

Open Help with the question-mark button beside the language switcher. **About this app** shows the version, UTC build time, and license. The first screen shows short Embed/Extract instructions, privacy, and essential sharing warnings. Supported formats and encryption details have separate disclosure sections. Reopening Help resets scrolling and disclosures. The background page stays still while Help scrolls internally; Close, Esc, and the backdrop dismiss it. At widths up to 420 px, the app name may wrap while the language and Help buttons keep their existing size.

## What “adaptive embedding” means

File in Image scores 8×8 image blocks using LSB-independent luminance and an integer Sobel detail measure. Higher-detail blocks are preferred, then pixel/channel positions are deterministically shuffled.

This is intended to make one-bit RGB changes less visually obvious. It is **not** a robustness feature and does not make the embedded data survive image editing.

## Format compatibility

v1.0.1 writes the stable compatibility candidate frozen in v0.9.0:

- BKFI outer format version 1
- BKFC inner container version 1
- adaptive embedding mode 1
- 80-byte BKFI header
- 48-byte BKFC fixed header

The decoder also accepts File in Image version 0 output produced by v0.2.0–v0.8.0, including legacy sequential mode 0 and adaptive mode 1.

Detailed binary and algorithm rules are documented in [APP_SPEC.md](APP_SPEC.md).

## GitHub Pages

This repository includes a workflow that rebuilds and verifies the standalone HTML before publishing `dist` to GitHub Pages.

1. In **Settings → Pages**, set **Source** to **GitHub Actions**.
2. Push to `main`, or manually run **Deploy standalone app to GitHub Pages**.
3. The workflow runs PowerShell checks, Node.js 24 format regression, standalone/self-extract verification, and then deploys the verified `dist`.

## Development and build layout

Run `node scripts/check-header-regression.mjs` with Node.js to exercise the real app script for language detection, repeated toggles, saved-language reload, denied storage, version, and local-processing copy. Pass `dist/index.html` or `dist/index.self-extract.html` to check generated artifacts too. This source-level DOM-boundary test does not replace browser layout checks.

Run `node scripts/check-layout-regression.mjs` to check the Help-only document lock, narrow header rules, existing dialog scroll shell, touch targets, and privacy badge. It accepts either generated HTML variant, decoding the self-extract payload before checking its source. The standard repository check runs both header and layout regressions on source, the repository-root HTML, and both generated variants. These contracts do not establish native geometry, scrolling, focus, or loaded-file behavior; verify those separately in a browser.

```text
.
├─ src/index.template.html              # Application source template
├─ app.config.json                      # App metadata / version / build policy
├─ assets/favicon.svg                   # Canonical favicon + header icon
├─ dependencies.json                    # Runtime dependency declaration (empty)
├─ scripts/check-format-regression.mjs  # BKFI/BKFC + Worker compatibility regression
├─ scripts/check-repository.ps1         # Full repository verification
├─ build-standalone.bat                 # Windows build entry point
├─ build-standalone.ps1                 # Standalone/self-extract builder
└─ dist/                                # Generated release artifacts
```

Native-browser verification runs separately from the source-level checks: `node scripts/real-file-flow.browser.test.cjs` requires Playwright 1.58.2 and its Chromium browser. The PR preview workflow executes this test on the readable, self-extracting, and repository-root HTML outputs, exercising actual PNG downloads, byte-exact recovery, encrypted and wrong-password handling, malformed images, cancellation, phone layout, and runtime requests. It does not simulate a physical iOS/Android browser.

After a version-bumping PR is merged, the `main` Pages workflow rebuilds and reruns native-browser checks before creating the matching `vX.Y.Z` tag and GitHub Release. Each release contains two single HTML downloads and `SHA256SUMS.txt`. Existing releases are not overwritten; a pre-existing tag without a release requires manual review.

Run the complete repository verification:

```powershell
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-repository.ps1
```

The verification checks the build contract, format compatibility, standalone HTML, self-extract restoration, canonical favicon/app icon, and runtime network-blocking CSP.

## Privacy and runtime network protection

The generated HTML uses a Content Security Policy with:

```text
connect-src 'none'
worker-src 'self' blob:
```

Selected files and passwords are processed in browser memory. The app has no runtime CDN, API, analytics, telemetry, or third-party library dependency.

The GitHub Pages version needs the initial HTML request. For use without network access after download, open `dist/index.html` directly.

## Limitations

- One payload file is supported at a time.
- Payload size is limited to 32 MiB.
- Output is always PNG.
- Only fully opaque pixels are used for payload capacity.
- Resizing, cropping, filters, screenshots, JPEG/lossy WebP conversion, or social/messaging recompression can destroy the embedded data.
- Adaptive placement reduces visual concentration of changes; it does not make the payload undetectable or editing-resistant.
- Large/high-resolution images can use substantial memory because browser Canvas/ImageData is required.
- Creating GZIP output requires `CompressionStream`; recovering GZIP output requires `DecompressionStream`.
- Password-protected recovery requires Web Crypto support.
- If Blob Web Workers are unavailable, heavy adaptive image processing cannot run.

## Dependencies

The application has **no third-party runtime library dependencies**. It uses browser-native Canvas, Web Crypto, Compression Streams, Blob URLs, and Web Workers.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the repository notice policy.

## Contributing

Bug reports and feature proposals are welcome through GitHub Issues. See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidance.

## License

Copyright © 2026 ttomohisa

Licensed under the [MIT License](LICENSE).

## Version and licensing

In Help, open **About this app** for the version, UTC build time, full app license and source address. This works even in a saved HTML file with no connection. **Copy version info** copies only public build details. Input and filenames stay out of the clipboard.

## v1.0.6

Carrier, payload and extraction now uses the visible picker for keyboard input. Tab skips invisible controls. Enter or Space opens the picker once.

## v1.0.7

Keep the Clear selection button visible below the sticky header when moving backward with the keyboard.
