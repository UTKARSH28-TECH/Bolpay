// Draws the PNG app icons from the same shapes as public/favicon.svg. Run: node scripts/make-icons.mjs
import { writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

const GREEN = [15, 118, 110];
// The three bars of the favicon in its 32 x 32 grid: x, top, bottom; 3 wide with round ends.
const BARS = [[9, 13, 19], [16, 8, 24], [23, 12, 20]];

/** `full` fills the whole square (for maskable and Apple icons) and shrinks the bars into the safe area. */
function pixel(x, y, full) {
  const inside = full || Math.hypot(Math.max(9 - x, 0, x - 23), Math.max(9 - y, 0, y - 23)) <= 9;
  if (!inside) return [0, 0, 0, 0];
  const k = full ? 0.72 : 1;
  const [gx, gy] = [(x - 16) / k + 16, (y - 16) / k + 16];
  const bar = BARS.some(([bx, top, bottom]) => Math.hypot(gx - bx, gy - Math.min(Math.max(gy, top), bottom)) <= 1.5);
  return bar ? [255, 255, 255, 255] : [...GREEN, 255];
}

function png(size, full) {
  const SAMPLES = 4;
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const [r, g, b, a] = pixel(((px + (sx + 0.5) / SAMPLES) * 32) / size, ((py + (sy + 0.5) / SAMPLES) * 32) / size, full);
          sum[0] += r * a;
          sum[1] += g * a;
          sum[2] += b * a;
          sum[3] += a;
        }
      }
      const at = py * (size * 4 + 1) + 1 + px * 4;
      for (let c = 0; c < 3; c++) rows[at + c] = sum[3] ? Math.round(sum[c] / sum[3]) : 0;
      rows[at + 3] = Math.round(sum[3] / SAMPLES ** 2);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

for (const [name, size, full] of [["icon-192", 192, false], ["icon-512", 512, false], ["icon-maskable-512", 512, true], ["apple-touch-icon", 180, true]]) {
  writeFileSync(new URL(`../public/${name}.png`, import.meta.url), png(size, full));
  console.log(`${name}.png`);
}
