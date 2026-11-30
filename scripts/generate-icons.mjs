import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
const SS = 4;
const MASTER = 512 * SS;

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  name.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return out;
}

function encodePng(width, height, rgba) {
  const out = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    out[row] = 0;
    rgba.copy ? rgba.copy(out, row + 1, y * width * 4, (y + 1) * width * 4) : out.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), row + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(out, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;

function sdRoundedRect(px, py, cx, cy, halfW, halfH, radius) {
  const dx = Math.abs(px - cx) - halfW + radius;
  const dy = Math.abs(py - cy) - halfH + radius;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - radius;
}

function drawPixel(data, index, r, g, b, a = 255) {
  const alpha = a / 255;
  if (alpha >= 0.999) {
    data[index] = r;
    data[index + 1] = g;
    data[index + 2] = b;
    data[index + 3] = 255;
    return;
  }
  const dstA = data[index + 3] / 255;
  const outA = alpha + dstA * (1 - alpha);
  if (outA <= 0) return;
  data[index] = Math.round((r * alpha + data[index] * dstA * (1 - alpha)) / outA);
  data[index + 1] = Math.round((g * alpha + data[index + 1] * dstA * (1 - alpha)) / outA);
  data[index + 2] = Math.round((b * alpha + data[index + 2] * dstA * (1 - alpha)) / outA);
  data[index + 3] = Math.round(outA * 255);
}

function draw() {
  const width = MASTER;
  const height = MASTER;
  const data = new Uint8ClampedArray(width * height * 4);
  const angle = (-8 * Math.PI) / 180;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const pageCx = 0.49;
  const pageCy = 0.515;
  const pageHalfW = 0.198;
  const pageHalfH = 0.273;
  const pageRadius = 0.045;

  for (let y = 0; y < height; y += 1) {
    const ny = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const nx = (x + 0.5) / width;
      const index = (y * width + x) * 4;
      const bgSd = sdRoundedRect(nx, ny, 0.5, 0.5, 0.5, 0.5, 0.225);
      if (bgSd > 0) continue;

      const t = clamp(ny);
      let r = mix(27, 11, t);
      let g = mix(31, 13, t);
      let b = mix(35, 15, t);
      const glow = Math.max(0, 1 - Math.hypot(nx - 0.79, ny - 0.16) / 0.62);
      const glowAlpha = glow * glow * 0.16;
      r = mix(r, 90, glowAlpha);
      g = mix(g, 205, glowAlpha);
      b = mix(b, 60, glowAlpha);
      const vignette = Math.max(0, Math.hypot(nx - 0.5, ny - 0.5) - 0.3);
      const shade = clamp(vignette * 0.9, 0, 0.22);
      r *= 1 - shade;
      g *= 1 - shade;
      b *= 1 - shade;
      let alpha = 1;
      if (bgSd > -0.004) {
        alpha = clamp((-bgSd) / 0.004);
      }
      drawPixel(data, index, Math.round(r), Math.round(g), Math.round(b), Math.round(alpha * 255));

      const dx = nx - pageCx;
      const dy = ny - pageCy;
      const u = dx * cos - dy * sin;
      const v = dx * sin + dy * cos;
      const shadowSd = sdRoundedRect(u, v, 0.012, 0.016, pageHalfW, pageHalfH, pageRadius);
      if (shadowSd > 0 && shadowSd < 0.05) {
        drawPixel(data, index, 0, 0, 0, Math.round(58 * clamp(1 - shadowSd / 0.05)));
      }
      const pageSd = sdRoundedRect(u, v, 0, 0, pageHalfW, pageHalfH, pageRadius);
      if (pageSd < 0) {
        const edge = clamp((-pageSd) / 0.005);
        drawPixel(data, index, 252, 252, 251, Math.round(255 * edge));
        const lineX0 = -0.145;
        const lineX1 = 0.02;
        if (v > 0.105 && v < 0.245) {
          const lineY = v < 0.12 ? 0.112 : v < 0.175 ? 0.167 : 0.222;
          if (v > lineY && v < lineY + 0.012 && u > lineX0 && u < lineX1) {
            drawPixel(data, index, 214, 219, 224, 255);
          }
        }
        const markLeft = 0.035;
        const markRight = 0.115;
        const notchTop = 0.125;
        if (u > markLeft && u < markRight && v > -pageHalfH + 0.008) {
          const notch = Math.abs(u - (markLeft + markRight) / 2) < (markRight - markLeft) / 2
            ? Math.max(0, (notchTop - v) / 0.075)
            : 0;
          if (v < notchTop - notch * 0.075 || v < notchTop - 0.075) {
            if (v < notchTop && Math.abs(u - (markLeft + markRight) / 2) < (markRight - markLeft) / 2 && v > notchTop - 0.075) {
              // notch cutout
            } else {
              drawPixel(data, index, 139, 228, 77, 255);
            }
          }
        }
      }
    }
  }
  return { data, width, height };
}

function downsample(source, sourceWidth, sourceHeight, size) {
  const out = Buffer.alloc(size * size * 4);
  const block = sourceWidth / size;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      const y0 = Math.floor(y * block);
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * block));
      const x0 = Math.floor(x * block);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * block));
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const index = (sy * sourceWidth + sx) * 4;
          const alpha = source[index + 3] / 255;
          r += source[index] * alpha;
          g += source[index + 1] * alpha;
          b += source[index + 2] * alpha;
          a += alpha;
          count += 1;
        }
      }
      const outIndex = (y * size + x) * 4;
      if (a > 0) {
        out[outIndex] = Math.round(r / a);
        out[outIndex + 1] = Math.round(g / a);
        out[outIndex + 2] = Math.round(b / a);
      }
      out[outIndex + 3] = Math.round((a / count) * 255);
    }
  }
  return out;
}

function encodeIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  const directory = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  entries.forEach(({ size, png }, index) => {
    const base = index * 16;
    directory[base] = size >= 256 ? 0 : size;
    directory[base + 1] = size >= 256 ? 0 : size;
    directory[base + 2] = 0;
    directory[base + 3] = 0;
    directory.writeUInt16LE(1, base + 4);
    directory.writeUInt16LE(32, base + 6);
    directory.writeUInt32LE(png.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += png.length;
  });
  return Buffer.concat([header, directory, ...entries.map((entry) => entry.png)]);
}

const { data, width, height } = draw();
await fs.mkdir(path.join('assets', 'icons'), { recursive: true });
for (const size of SIZES) {
  const rgba = downsample(data, width, height, size);
  const png = encodePng(size, size, rgba);
  await fs.writeFile(path.join('assets', 'icons', `${size}x${size}.png`), png);
}
const master512 = await fs.readFile(path.join('assets', 'icons', '512x512.png'));
await fs.writeFile(path.join('assets', 'icon.png'), master512);
const icoEntries = [];
for (const size of [16, 32, 48, 256]) {
  icoEntries.push({ size, png: await fs.readFile(path.join('assets', 'icons', `${size}x${size}.png`)) });
}
await fs.writeFile(path.join('assets', 'icon.ico'), encodeIco(icoEntries));
console.log('Icons written to assets/icons');
