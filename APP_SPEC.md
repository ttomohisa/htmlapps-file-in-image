# File in Image — APP_SPEC.md

## 1. Product identity

- **Name:** File in Image
- **Japanese name:** 画像にファイルを埋め込む
- **Slug:** `file-in-image`
- **Current version:** v1.0.8
- **Repository:** `ttomohisa/htmlapps-file-in-image`
- **Purpose:** Hide one arbitrary file inside image pixels and recover the original bytes later without uploading either file.
- **Release artifacts:** `dist/index.html`, `dist/index.self-extract.html`, and generated repository-root `file-in-image.html`.

## 2. Stable release

v1.0.0 is the first stable release.

The compatibility format frozen during v0.9.0 is adopted unchanged:

- BKFI outer format version: **1**
- BKFC inner container version: **1**
- current embedding mode: **1** (adaptive)
- BKFI outer header: **80 bytes**
- BKFC fixed inner header: **48 bytes**

Version 0 images produced by v0.2.0–v0.8.0 remain readable.

Future binary changes that alter version 1 semantics require a new format version.

## 3. Supported input and output

Carrier image input:

- PNG
- JPEG
- WebP

Output:

- PNG only

Payload:

- one arbitrary file
- maximum 32 MiB

The output PNG must be preserved byte-for-byte at the image-content level. Resizing, cropping, filters, screenshots, JPEG/lossy WebP conversion, or social/messaging recompression can destroy the embedded data.

## 4. Stable BKFI outer header

All multi-byte integers are big-endian.

| Offset | Size | Field |
| ---: | ---: | --- |
| 0 | 4 | ASCII `BKFI` |
| 4 | 1 | format version |
| 5 | 1 | embedding mode |
| 6 | 1 | flags |
| 7 | 1 | KDF ID |
| 8 | 2 | header length |
| 10 | 2 | reserved |
| 12 | 4 | stored body length |
| 16 | 4 | PBKDF2 iterations |
| 20 | 16 | KDF salt |
| 36 | 12 | AES-GCM IV |
| 48 | 16 | placement salt |
| 64 | 16 | reserved |

Version 1 requirements:

- format version = `1`
- embedding mode = `1`
- header length = `80`
- offsets 10..11 = zero
- offsets 64..79 = zero
- unknown flag bits are rejected
- unencrypted output requires KDF ID, iteration count, salt, and IV to remain zero
- encrypted output uses PBKDF2-HMAC-SHA-256
- full BKFI header is AES-GCM AAD

Flags:

- bit 0: AES-GCM encrypted body
- bit 1: GZIP-compressed body

KDF IDs:

- 0: none
- 1: PBKDF2-HMAC-SHA-256

Decoder compatibility:

- BKFI v0 + mode 0
- BKFI v0 + mode 1
- BKFI v1 + mode 1

BKFI v1 + mode 0 is invalid.

## 5. Stable BKFC inner container

| Offset | Size | Field |
| ---: | ---: | --- |
| 0 | 4 | ASCII `BKFC` |
| 4 | 1 | container version |
| 5 | 1 | reserved |
| 6 | 2 | fixed header length |
| 8 | 2 | filename UTF-8 byte length |
| 10 | 2 | MIME UTF-8 byte length |
| 12 | 4 | original file size |
| 16 | 32 | SHA-256 of original bytes |
| 48 | variable | filename, MIME, original bytes |

Version 1 requirements:

- version = `1`
- reserved byte = zero
- fixed header length = `48`
- original payload ≤ 32 MiB
- exact encoded length must match
- filename and MIME must be valid UTF-8

BKFC version 0 remains readable.

## 6. Adaptive embedding

The stable placement semantics are unchanged from the v0.5.0 implementation:

- 8×8 blocks
- only fully opaque pixels are body-eligible
- first 214 fully opaque pixels store the BKFI header
- RGB LSB is masked before detail analysis
- luminance: `(77R + 150G + 29B) >> 8`
- integer Sobel scoring
- deterministic score comparison with lower block index tie-break
- candidate capacity grows to approximately 2× body bits when possible
- xoshiro128** deterministic ordering
- maximum 192 RGB slots buffered per block
- one LSB per RGB channel
- alpha is never modified

The placement-domain string remains:

```text
BKFI-placement-v0.5
```

Its historical name is intentionally retained because changing it would break compatibility.

## 7. Compression

The complete BKFC container is passed through native GZIP only when the compressed result is smaller.

If `CompressionStream('gzip')` is unavailable, new output remains uncompressed.

Extraction of GZIP data requires `DecompressionStream('gzip')`.

Decompression is size-limited to prevent unbounded expansion.

## 8. Password protection

Optional password protection uses:

- PBKDF2-HMAC-SHA-256
- 600,000 iterations for new output
- random 16-byte KDF salt
- AES-256-GCM
- random 12-byte IV
- 128-bit authentication tag
- complete BKFI header as AAD

Password text is encoded exactly as entered in UTF-8. It is not trimmed or Unicode-normalized.

Passwords are not persisted in localStorage or IndexedDB.

## 9. Generated-PNG verification

Save remains disabled until the actual generated PNG Blob passes the normal recovery pipeline:

1. decode the PNG Blob again;
2. parse BKFI from decoded pixels;
3. re-extract through the Worker;
4. derive/decrypt again if password protected;
5. GZIP-decompress when required;
6. parse BKFC;
7. verify SHA-256;
8. verify filename, MIME, and byte length.

A failed self-check leaves no saveable generated Blob in application state.

## 10. Worker and cancellation

CPU-heavy adaptive image analysis, embedding, and extraction run in an embedded Blob Worker.

- source image buffers are transferred rather than structured-cloned where appropriate
- embed mutates the transferred pixel buffer in place
- no full-image RGB-slot list
- active Worker can be terminated on Cancel
- generation tokens suppress stale results from non-abortable browser-native operations
- changing source/password state invalidates older output

### Independent Embed inputs and Clear selection

- Carrier and payload loads have independent monotonically increasing generations. Overlapping selection keeps both current inputs; replacing or clearing one rejects only that input's late result.
- Each input transitions from `empty` to `loading` to `ready` or `error`. Clear returns the input to `empty`; replacement enters `loading` immediately and drops its old preview, metadata, and selection.
- Each card has a localized **Clear selection** button, enabled while selected or loading and disabled while empty. It does not delete a disk file and is not secure memory erasure.
- Clear retains the other input, including its pending load, and all password settings. The custom PNG name is retained when the carrier remains selected; carrier replacement or removal resets it.
- Source selection and Clear advance the existing operation generation, terminate obsolete Worker work, invalidate generated PNG verification, and disable Save immediately. Late native/Worker results cannot restore stale Save.
- Clearing the carrier revokes its preview URL and removes its thumbnail reference. Clearing payload drops the selected payload/file/container references.
- Input-local loading labels and the shared loading summary remain accurate while either input is pending. An independent completion does not dismiss the other input's current error.
- Clear returns keyboard focus to that input's Choose button. Existing approximately 44 px button targets apply.

### Clear selection in Extract

- Enable **Clear selection** while the PNG is loading, selected, or being recovered, and after a failed selection. Disable it when Extract is empty.
- Clearing or replacing the PNG invalidates pending reads and recovery, releases the preview URL, resets the masked password field, and removes errors, progress, recovered bytes and filenames. Keep Extract and Save disabled until their prerequisites are met again.
- Clear returns focus to **Choose encoded PNG**. Late results cannot restore a cleared or superseded selection. Embed inputs, generated PNGs and files on disk are unaffected.

## 11. Mobile and accessibility

- Hide the informational page footer and local-processing badge at 820 CSS pixels and below. Show both above that breakpoint.
- Help first displays concise Embed/Extract instructions, local-processing privacy, and warnings that PNG conversion/editing may destroy the payload, an unencrypted payload can be recovered by a recipient, and the password is required again for recovery. Format/size and capacity, compression, placement, SHA-256 self-check, clear-selection behavior, AES-256-GCM, offline operation, and MIT/third-party attribution remain readable in native keyboard-accessible disclosure sections. Reopening Help resets its internal scroll and disclosure state.
- Keep the intro and embed headings available to assistive technology without showing duplicate titles. Show the fit result only when both files have loaded; omit the placeholder capacity prompt. On phones, show file picker actions without desktop drag-and-drop copy. Emphasize the filtered image/PNG picker; retain a separate, keyboard-accessible general file picker when the photo chooser cannot open an image.
- About this app (version, UTC build time, MIT license and notices) is the last item inside Help’s scrollable body and remains available at every width. Preserve its native details/summary, unique build-value IDs, and Japanese/English labels. Keyboard activation inside Help is not a backdrop click.
- Keep the existing “Fully local processing” translation of 完全ローカル処理; unrelated privacy/footer wording is unchanged.

Stable UI requirements include:

- Group each workflow step and the result in a single card without an outer workspace frame or separate metric boxes. Keep form inputs and warnings distinct, and show metrics as compact rows on narrow screens. Keep a visible drop target on desktop.
- no horizontal scrolling at narrow smartphone widths
- The header language button shows the target language: `EN` in Japanese and `JA` in English. Its accessible name and matching tooltip are `英語に切り替え` / `Switch to Japanese`.
- The version is omitted from the header and shown as `vx.x.x` in About this app and the footer. Preserve the `完全ローカル処理` / `Fully local processing` badge wording.
- At widths up to 420 px, the app name may wrap without clipping. The existing language and Help controls must not shrink; wider-screen header styling is retained.
- Only a native-modal Help dialog locks both document scrolling elements; a non-modal dialog does not activate the lock. Its existing flex shell keeps the header separate from the internally scrolling body, including short viewports and bottom safe areas. Close, Esc, and backdrop dismissal restore normal page scrolling through the dialog state.
- approximately 44 px primary touch targets, including a Help close button at least 44 × 44 CSS pixels
- safe-area-aware header/footer/dialog layout
- 16 px mobile password/filename inputs
- stacked save forms keep filename fields at content height with a 44 px minimum input target
- at 820 px and below, show save feedback below the active result card, clear of the filename field and Save button
- long filename handling
- compact selected-file drop zones with replacement Drag & Drop
- accept PNG extraction inputs whose File MIME type is unknown/empty. For explicit non-PNG types, direct the user to a PNG created by File in Image. Keep the PNG/JPEG/WebP guidance for Embed.
- on protected PNG selection and authentication failure, focus the password field and keep it fully visible below the sticky header, including at 393 × 252. Select the rejected password for replacement.
- reject a declared BKFI body larger than available opaque-pixel capacity before allocating the extraction body
- invalidate active extraction when its password changes, clear previous recovered bytes before each retry, and revoke obsolete extract previews
- prefix Windows reserved device filenames and sanitize fallback download names before saving
- password show/hide controls
- accessible tabs with roving tabindex and Arrow/Home/End support
- `aria-busy`, status, progress labels, and result focus

## 12. Privacy and runtime network policy

- selected images, payloads, passwords, generated PNGs, and recovered bytes remain on the device
- runtime dependencies: zero
- no CDN/API/analytics/telemetry
- no user file upload
- `connect-src 'none'`
- Blob Worker permitted with `worker-src 'self' blob:`
- only language preference may be stored locally

## 13. Automated regression

`scripts/check-format-regression.mjs`, `scripts/check-selection-regression.mjs`, `scripts/check-header-regression.mjs`, and `scripts/check-layout-regression.mjs` are part of `scripts/check-repository.ps1`.

It verifies:

- BKFI/BKFC version 1 output
- version 0 decode compatibility
- future-version rejection
- reserved-field validation
- adaptive mode 1 Worker round-trip
- legacy mode 0 Worker decode

Selection regression runs the production application script with synthetic DOM, image/canvas, and Worker scheduling doubles. It covers independent overlaps, same-input replacement, Clear while selected/loading, error ownership, focus/localization, capacity/password validation, stale embedding/self-verification, and encrypted/unencrypted recovery. Native Web Crypto, GZIP, and unchanged Worker placement code run in these tests. They are source-level tests, not browser or native-PNG QA.

`scripts/check-header-regression.mjs` executes the complete production script against a synthetic DOM boundary. It checks the EN / JA action target, matching localized accessible name and tooltip, repeated real clicks, saved-language reload, denied storage, version parity in About this app and the footer, and unchanged local-processing badge. Run it directly, optionally passing either generated HTML variant. It does not claim browser layout coverage.

`scripts/check-layout-regression.mjs` checks CSS/markup contracts for the Help-only document lock, <=420 px title wrapping and nonshrinking controls, the existing bounded Help flex shell, 44 px controls, and unchanged shield/check privacy badge. Header regression also checks the bilingual Help scrolling explanation. Both scripts accept readable HTML or a self-extract wrapper and inspect the decoded application; the repository check runs them on source and, after building, root/readable/self-extract artifacts. These are not native geometry, wheel/touch, focus, or loaded-file acceptance tests.

GitHub validation and Pages deployment pin Node.js 24 before repository checks.

### Real Chromium file-flow integration

The PR preview and post-merge main-build workflows run `scripts/real-file-flow.browser.test.cjs` on actual browser-generated and downloaded PNGs. Checks cover all three HTML artifacts, PNG/JPEG/WebP carrier inputs, GZIP/incompressible/empty payload cases, byte-for-byte file recovery, password and wrong-password flows, missing PNG MIME, corrupted header/pixels, transparent and oversized inputs, cancellation, Japanese filenames, narrow layout, and absence of runtime HTTP requests. These are browser tests, unlike the synthetic selection/format harness. Real Safari/Firefox and physical mobile devices remain separate manual acceptance items.

### Automated tag and GitHub Release

A successful `main` deployment build is the release gate. On pushes to `main` (not manual workflow runs), if `app.config.json` contains numeric SemVer and `CHANGELOG.md` has the matching release heading, and the matching release/tag does not exist, create the `vX.Y.Z` Git tag at the verified commit and publish a GitHub Release. Attach the readable HTML, self-extracting HTML, and SHA-256 checksums. Duplicate releases are skipped; a tag without a release is a stop-and-review condition. Failed build/browser checks must not publish a release.

## 14. Release acceptance

Release artifacts must satisfy:

- repository check passes
- format, selection, header, and layout regressions pass
- native desktop/narrow/short-viewport Help checks cover outside-wheel page locking, internal last-item reachability, close/Esc/backdrop behavior, and focus return. Verify both languages and unclipped title at 320 px.
- check password focus after selection and retry, keyboard clearing, and unobstructed PNG and recovered file saves in Japanese and English on narrow screens
- main file flows and generated-file integrity remain separate release checks, not implied by empty-state/Help/header audit coverage
- readable standalone verification passes
- self-extract verification passes
- CSP blocks runtime network access
- favicon and app icon use the canonical `assets/favicon.svg`
- Japanese / English README are current
- desktop / mobile screenshots are current
- no new external runtime dependency
- no binary-format semantic change from v0.9.0 RC

## v1.0.2 icon consistency

- The canonical icon background and matching green details use `#16624f`.
- Background corner radii are exactly 25% of their corresponding width and height; existing bounds, padding, and foreground artwork are preserved.
- Header, favicon, and self-extract loader inherit the canonical `assets/favicon.svg`.

### Focused browser layout regression

The existing unprivileged PR preview job installs pinned test-only Playwright 1.58.2 outside the repository and runs Chromium against readable, decoded self-extract, and root-download pages in Japanese and English. Cover desktop, the 820/821 px badge and footer boundary, the 520/521 px compact header and Help layout, narrow/short Help, keyboard disclosure and dismissal, final build-field reachability, badge/page overflow, console errors, and unexpected runtime network requests. Preserve four bounded screenshots and failure evidence. These targeted layout checks do not replace the separate main-flow release acceptance tests.

## Offline application information

- Keep the app title, language switch and Help in the header. Use the desktop footer for the version, the app license and the configured GitHub link. At 820 CSS pixels or less hide the informational footer, preserving controls and operational notices.
- Finish Help with a collapsed **アプリ情報 / About this app** section. Show the same release version, a UTC build timestamp and the original license. Keep the source address readable offline. A repository link opens only at the user's request.
- Copy only the public app name, version, build time, variant and source revision when available. If clipboard access fails, offer the same text for manual copying. Never read the clipboard or include file paths or user input in this operation.
- Test both languages with a keyboard, a narrow viewport and a clean offline browser. Verify the last line of the license is reachable, Escape closes Help and keyboard focus returns to the trigger.
- Keep `src/app-info.json` aligned with `LICENSE`, the repository configuration and the actual distributed components. The builder reads these files locally through `scripts/expand-app-info.ps1`. Review the original attribution, license, notice, applicable source and distribution terms before changing a component or its recorded digest. Bundled text hashes use UTF-8 without BOM, trimmed and with LF line endings.

## v1.0.6 — Interaction requirements

Carrier, payload and extraction now uses the visible picker for keyboard input. Tab skips invisible controls. Enter or Space opens the picker once.

## v1.0.7 — Interaction requirements

Keep the Clear selection button visible below the sticky header when moving backward with the keyboard.
