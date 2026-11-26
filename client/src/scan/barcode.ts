// Barcode text typed by hand or decoded by the camera. The server normalizes again.

/** Spaces removed; null unless 3 to 64 printable characters remain. */
export function normalizeBarcode(raw: string): string | null {
  const code = raw.replace(/\s+/g, "");
  return /^[\x21-\x7e]{3,64}$/.test(code) ? code : null;
}
