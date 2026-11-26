// QR drawing data, from the encoder in the barcode library the app already ships. Loaded only when needed.
import { QRCodeDecoderErrorCorrectionLevel, QRCodeEncoder } from "@zxing/library";

/** Rows of true (dark) and false (light) modules. */
export function qrModules(text: string): boolean[][] {
  const matrix = QRCodeEncoder.encode(text, QRCodeDecoderErrorCorrectionLevel.M).getMatrix();
  return Array.from({ length: matrix.getHeight() }, (_, y) => Array.from({ length: matrix.getWidth() }, (_, x) => matrix.get(x, y) === 1));
}
