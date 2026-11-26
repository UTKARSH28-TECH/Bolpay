// The real decoding library with the app's own settings, on SYNTHETIC barcode images.
// This shows the formats are decodable; it says nothing about a real camera, lighting or focus.
import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatOneDReader, RGBLuminanceSource } from "@zxing/library";
import bwipjs from "bwip-js";
import { describe, expect, test } from "vitest";
import { decodeHints, SUPPORTED_FORMATS } from "../scan/decoder.ts";

/** Draws the bar and space widths as a black-and-white image. */
function image(bcid: string, text: string) {
  const [symbol] = (bwipjs as any).raw({ bcid, text }) as Array<{ sbs: number[] }>;
  const module = 3;
  const quiet = 12;
  const modules = symbol.sbs.reduce((a, b) => a + b, 0) + quiet * 2;
  const width = Math.round(modules * module);
  const height = 80;
  const pixels = new Uint8ClampedArray(width * height).fill(255);
  let x = quiet;
  symbol.sbs.forEach((w, i) => {
    if (i % 2 === 0) {
      for (let px = Math.round(x * module); px < Math.round((x + w) * module); px++) {
        for (let y = 0; y < height; y++) pixels[y * width + px] = 0;
      }
    }
    x += w;
  });
  return new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels, width, height)));
}

const decode = (bcid: string, text: string) => {
  const hints = decodeHints() as Map<any, any>;
  const result = new MultiFormatOneDReader(hints).decode(image(bcid, text), hints);
  return { text: result.getText(), format: result.getBarcodeFormat() };
};

const SAMPLES: Array<[string, string, string, RegExp]> = [
  ["EAN-13", "ean13", "8901719100000", /^890171910000\d$/],
  ["EAN-8", "ean8", "9638507", /^9638507\d$/],
  ["UPC-A", "upca", "03600029145", /^0?03600029145\d$/],
  ["Code 128", "code128", "BP-12345", /^BP-12345$/],
  ["Code 39", "code39", "SHOP42", /^SHOP42$/]
];

describe("supported formats decode from synthetic images", () => {
  test("every listed format has a sample", () => {
    expect(SAMPLES.map((s) => s[0])).toEqual(SUPPORTED_FORMATS.map((f) => f.label));
  });

  test.each(SAMPLES)("%s", (label, bcid, input, expected) => {
    const { text, format } = decode(bcid, input);
    expect(text).toMatch(expected);
    const listed = SUPPORTED_FORMATS.find((f) => f.label === label)!.format;
    // A UPC-A symbol is also a valid EAN-13 with a leading zero; either reading is accepted.
    if (label !== "UPC-A") expect(format).toBe(listed);
  });

  test("the rotating 'try harder' mode stays off: it crashes the browser decoder", () => {
    expect(decodeHints().has(DecodeHintType.TRY_HARDER)).toBe(false);
  });

  // A known library defect. If this starts failing after an update, UPC-E can be offered.
  test("UPC-E is not offered, because the library rejects valid symbols", () => {
    const hints = new Map<any, any>([
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.UPC_E]],
      [DecodeHintType.TRY_HARDER, true]
    ]);
    for (const text of ["0123456", "0425261"]) {
      expect(() => new MultiFormatOneDReader(hints).decode(image("upce", text), hints)).toThrow();
    }
    expect(SUPPORTED_FORMATS.map((f) => f.label)).not.toContain("UPC-E");
  });
});
