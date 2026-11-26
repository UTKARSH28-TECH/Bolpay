# BolPay — Barcode test checklist (real hardware)

**Status: none of the hardware checks below has been done.**

## Already covered automatically (camera mocked or simulated)
Start/stop and release, permission and camera errors, duplicate suppression, lookup states, shop isolation, adding to the shared bill, unknown barcode and registration, typed entry. Barcode decoding was checked on drawn images only. **None of this shows that a real camera reads a real packet.**

## Set up

**Computer with a webcam:** run `START_BOLPAY.bat`, open http://localhost:5173 in Chrome.

**Android phone (Chrome), no HTTPS needed:**
1. On the phone, turn on Developer options and USB debugging, then connect it by USB.
2. On the computer open `chrome://inspect/#devices`, choose **Port forwarding**, add port `5173` → `localhost:5173`, and enable it.
3. On the phone open `http://localhost:5173`.

Opening the computer's network address from the phone will not work: the camera needs `localhost` or HTTPS.

**Products to add:** take 4 or 5 real packets and add them under Inventory with the number printed under each barcode. Include one with stock 1, one with low stock (stock at or below its minimum) and one sold by kg. Keep one packet unregistered.

Mark each: ✔ works · ✘ fails (note what happened) · – not available.

## A. Camera
| Check | Computer | Phone |
|---|---|---|
| Open Scan & Sell: the camera is not on yet | | |
| Start scanning, allow permission | | |
| Live preview is shown, rear camera on the phone | | |
| Scan a barcode | | |
| Stop scanning: the camera light goes off | | |
| Start again | | |
| Leave the page: the camera light goes off | | |
| Switch tab or lock the phone: camera stops | | |
| Block the camera in site settings: clear message, typing works | | |
| Unplug or disable the webcam: clear message | | |
| Switch camera (if offered) | | |
| Torch button (only if the phone offers it) | | |

## B. Scanning products
| Check | Result |
|---|---|
| Registered product is added with price, unit and stock | |
| Hold the same packet still for 10 seconds: added once | |
| Move it away for 2 seconds and show it again: quantity 2 | |
| Scan several different products in a row | |
| Scan a product already in the bill: same line grows | |
| Low-stock product: stock is shown | |
| More than in stock: warning, and the sale cannot be saved | |
| kg product: asks how much | |
| Tilted about 20°, and held vertical (vertical is expected to fail) | |
| Small, glossy, crumpled and dim-light barcodes | |
| Time to read, typically: ______ seconds | |

## C. Unknown product
| Check | Result |
|---|---|
| Scan the unregistered packet: its number is shown, nothing added | |
| The number matches the one printed | |
| Register product: barcode is filled in; camera is off | |
| After saving: not in the bill until **Add to bill** | |
| It appears in Inventory and scans correctly | |

## D. Typed entry
| Check | Result |
|---|---|
| Type a registered number, press Enter: product shown | |
| Add to bill | |
| Type with spaces, as printed | |
| Unknown number | |
| Empty, and 2 characters: message, no search | |

## E. With voice and saving
| Check | Result |
|---|---|
| Add a product by voice, then scan another: one bill | |
| Scan the product you added by voice: same line | |
| Edit a quantity; remove a line | |
| Confirm & Save Sale | |
| Dashboard: recent transactions and totals include it | |
| Inventory: stock went down by the quantities sold | |

## F. Devices tried
| Device and browser | Date | Notes |
|---|---|---|
| Android Chrome (phone camera) | | |
| Desktop Chrome (webcam) | | |
