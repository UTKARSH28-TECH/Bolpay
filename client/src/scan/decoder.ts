// Which barcodes are read. Only these linear formats are enabled (no QR or other 2D codes).
//
// Two defects in the ZXing packages (library 0.23.0, browser 0.2.1) shape this file:
//  - TRY_HARDER must stay off. With it, any frame without a barcode is rotated, and the browser
//    package's rotation throws "Could not create a Canvas element", which ends scanning.
//    Barcodes therefore need to be held roughly level.
//  - UPC-E is not offered: its checksum is verified against the wrong digits, so valid symbols are
//    rejected (see decoder.test.tsx). The number can still be typed by hand.
import { BarcodeFormat, DecodeHintType } from "@zxing/library";

export const SUPPORTED_FORMATS = [
  { format: BarcodeFormat.EAN_13, label: "EAN-13" },
  { format: BarcodeFormat.EAN_8, label: "EAN-8" },
  { format: BarcodeFormat.UPC_A, label: "UPC-A" },
  { format: BarcodeFormat.CODE_128, label: "Code 128" },
  { format: BarcodeFormat.CODE_39, label: "Code 39" }
];

export const decodeHints = () => new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS.map((f) => f.format)]]);
