// Barcode text as received from a scanner or typed by hand.

/** Spaces removed (printed numbers are often spaced); null unless 3 to 64 printable characters remain. */
export function normalizeBarcode(raw) {
  if (typeof raw !== "string" || raw.length > 100) return null;
  const code = raw.replace(/\s+/g, "");
  return /^[\x21-\x7e]{3,64}$/.test(code) ? code : null;
}

/** A 12-digit UPC-A and the same number as a 13-digit EAN with a leading zero are one barcode. */
export function barcodeVariants(code) {
  if (/^\d{12}$/.test(code)) return [code, `0${code}`];
  if (/^0\d{12}$/.test(code)) return [code, code.slice(1)];
  return [code];
}
