import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function blendPixel(dst, idx, r, g, b, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  const inv = 1 - a;
  dst[idx] = Math.round(r * a + dst[idx] * inv);
  dst[idx + 1] = Math.round(g * a + dst[idx + 1] * inv);
  dst[idx + 2] = Math.round(b * a + dst[idx + 2] * inv);
  dst[idx + 3] = Math.min(255, Math.round(255 * (a + (dst[idx + 3] / 255) * inv)));
}

/**
 * Renders the original geometric Orbit mark (rounded dark badge, tilted orbital rings,
 * satellite dependency nodes, and violet central core) into crisp anti-aliased RGBA PNG.
 */
function createOrbitPng(size) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowLen = 1 + size * 4;
  const raw = Buffer.alloc(rowLen * size, 0);
  const cx = size / 2;
  const cy = size / 2;
  const corner = size * 0.22;
  const strokeW = Math.max(1.2, size * 0.055);

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * rowLen;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const px = rowStart + 1 + x * 4;
      const sx = x + 0.5;
      const sy = y + 0.5;

      // Rounded-rect background mask
      const qx = Math.max(0, Math.abs(sx - cx) - (size / 2 - corner));
      const qy = Math.max(0, Math.abs(sy - cy) - (size / 2 - corner));
      const distRect = Math.hypot(qx, qy) - corner;
      if (distRect > 0.5) continue;
      const bgAlpha = Math.max(0, Math.min(1, 0.5 - distRect));
      blendPixel(raw, px, 13, 13, 16, bgAlpha);

      // Subtle inner border
      if (distRect > -strokeW * 0.9 && distRect < 0.2) {
        blendPixel(raw, px, 63, 63, 70, 0.55 * bgAlpha);
      }

      const dx = sx - cx;
      const dy = sy - cy;

      // Tilted elliptical orbital path #1 (-30 deg)
      const a1 = -Math.PI / 6;
      const rx1 = (dx * Math.cos(a1) - dy * Math.sin(a1)) / (size * 0.34);
      const ry1 = (dx * Math.sin(a1) + dy * Math.cos(a1)) / (size * 0.17);
      const d1 = Math.abs(Math.hypot(rx1, ry1) - 1) * (size * 0.17);
      if (d1 < strokeW) {
        blendPixel(raw, px, 139, 92, 246, (1 - d1 / strokeW) * 0.92);
      }

      // Counter-tilted elliptical orbital path #2 (+35 deg)
      const a2 = Math.PI / 5;
      const rx2 = (dx * Math.cos(a2) - dy * Math.sin(a2)) / (size * 0.32);
      const ry2 = (dx * Math.sin(a2) + dy * Math.cos(a2)) / (size * 0.16);
      const d2 = Math.abs(Math.hypot(rx2, ry2) - 1) * (size * 0.16);
      if (d2 < strokeW * 0.85) {
        blendPixel(raw, px, 196, 181, 253, (1 - d2 / (strokeW * 0.85)) * 0.65);
      }

      // Satellite node
      const satDist = Math.hypot(dx - size * 0.22, dy + size * 0.12);
      const satR = Math.max(1.5, size * 0.055);
      if (satDist < satR + 0.8) {
        blendPixel(raw, px, 250, 250, 250, Math.min(1, satR + 0.5 - satDist));
      }

      // Central dependency node
      const coreDist = Math.hypot(dx, dy);
      const coreR = Math.max(2.2, size * 0.11);
      if (coreDist < coreR + 1) {
        blendPixel(raw, px, 139, 92, 246, Math.min(1, coreR + 0.6 - coreDist));
      }
      if (coreDist < coreR * 0.45) {
        blendPixel(raw, px, 250, 250, 250, Math.min(1, coreR * 0.45 + 0.5 - coreDist));
      }
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function createIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirBuffers = [];
  let offset = 6 + entries.length * 16;
  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...entries.map((e) => e.png)]);
}

const iconsDir = path.resolve(process.cwd(), "apps/desktop/src-tauri/icons");
fs.mkdirSync(iconsDir, { recursive: true });
const png32 = createOrbitPng(32);
const png128 = createOrbitPng(128);
const png256 = createOrbitPng(256);
const png512 = createOrbitPng(512);
const ico = createIco([
  { size: 32, png: png32 },
  { size: 128, png: png128 },
  { size: 256, png: png256 },
]);

fs.writeFileSync(path.join(iconsDir, "32x32.png"), png32);
fs.writeFileSync(path.join(iconsDir, "128x128.png"), png128);
fs.writeFileSync(path.join(iconsDir, "icon.png"), png512);
fs.writeFileSync(path.join(iconsDir, "icon.ico"), ico);
console.log("Generated crisp Orbit geometric desktop icons in", iconsDir);
