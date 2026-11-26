# BolPay — Barcode Scanning (Phase 5)

Related: [BARCODE_TEST.md](BARCODE_TEST.md), [API.md](API.md), [VOICE_POS.md](VOICE_POS.md)

**Tested so far:** automated tests, and a browser run with a simulated video of drawn barcodes. **Not yet tested with a real camera or a printed barcode.**

## Library

`@zxing/browser` 0.2.1 with `@zxing/library` 0.23.0: plain JavaScript, no files fetched from other servers, loaded only when a camera is first started. Frames are decoded in the browser and never uploaded.

## Formats

EAN-13, EAN-8, UPC-A, Code 128, Code 39. No QR or other 2D codes.

Two defects in these packages limit what is offered:

| Defect | Effect on BolPay |
|---|---|
| UPC-E checksum is checked against the wrong digits | **UPC-E is not supported.** Type the number instead |
| The browser package crashes when "try harder" rotates a frame | "Try harder" is off, so **hold barcodes roughly level**; vertical ones are not read |

Code 39 has no required check digit, so a damaged or badly framed label can be misread.

## Parts

| File | Role |
|---|---|
| `client/src/scan/camera.ts` | Opens one camera, decodes, reports torch and cameras, releases |
| `client/src/scan/useCamera.ts` | Lifecycle |
| `client/src/scan/gate.ts` | Duplicate suppression |
| `client/src/scan/useScanSession.ts` | Lookup and what happens next |
| `client/src/features/scan/`, `pages/ScanPage.tsx` | Screen |
| `server/routes/products.js` (`/lookup`), `services/barcode.js` | Lookup |

## Camera lifecycle
- Permission is requested only on **Start scanning**.
- One session at a time; switching camera closes the old one first.
- Stopped on: Stop, leaving the page, hiding the tab, and opening product registration.
- If permission arrives after you have stopped or left, the camera is closed immediately.
- The rear camera is preferred. A camera list appears when there is more than one; a torch button only if the camera reports a torch.
- Denied, missing, busy, insecure-address and broken-camera cases have their own message. Typing always works.
- Cameras need a secure context: `localhost` or HTTPS.

## Lookup

`GET /api/products/lookup?barcode=` searches the signed-in shop only and ignores deleted products. Spaces are removed. A 12-digit UPC-A and the same number with a leading zero (EAN-13) are treated as one; an exact match wins. Inactive products are returned flagged and cannot be added.

## Into the bill

Scanning uses the same bill as Voice POS (`voice/cart.ts`), so lines for one product merge.

| Case | Behaviour |
|---|---|
| Camera scan of a counted product | adds 1 |
| Product sold by kg, g, L or ml | asks how much |
| Typed barcode | shows the product; **Add to bill** adds it |
| Unknown barcode | nothing added: register (owner), search, type, scan again or cancel |
| Inactive product | explained, not added |
| Several products match | you choose |

While a question is open, further camera reads are ignored. Registration uses the Inventory product form with the barcode filled in; the new product is added only if you press **Add to bill**.

**Duplicates:** a code counts again only after it has been out of view for **1.5 seconds** (`SCAN_COOLDOWN_MS`). Holding a packet still never adds it twice. A different barcode is accepted at once. One lookup per code runs at a time. Typed entry is not subject to the delay.

**Stock:** scanning never changes or reserves stock. Exceeding the recorded stock warns and blocks checkout; stock is deducted when the sale is finalized.

## Limitations
- A bill holds at most 50 lines (checked when saving).
- A lookup needs the server; there is no offline scanning.
- USB or Bluetooth "keyboard" scanners can type into the barcode box, but each scan then needs **Add to bill**.
