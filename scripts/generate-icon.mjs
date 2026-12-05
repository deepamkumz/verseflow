import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

const rootDir = path.resolve(import.meta.dirname, '..');
const buildDir = path.join(rootDir, 'build');
fs.mkdirSync(buildDir, { recursive: true });

// Simple 5x7 pixel bitmap font for 'V' and 'F'
const GLYPH_V = [
  '10001',
  '10001',
  '10001',
  '10001',
  '01010',
  '01010',
  '00100'
];

const GLYPH_F = [
  '11111',
  '10000',
  '10000',
  '11110',
  '10000',
  '10000',
  '10000'
];

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.23;

  const isInsideRoundedRect = (x, y) => {
    const cx = Math.max(radius, Math.min(size - 1 - radius, x));
    const cy = Math.max(radius, Math.min(size - 1 - radius, y));
    return Math.hypot(x - cx, y - cy) <= radius;
  };

  // Sample VF glyphs cleanly
  const sampleGlyph = (nx, ny) => {
    // V spans x: 0.16..0.48, y: 0.25..0.75
    if (nx >= 0.16 && nx <= 0.48 && ny >= 0.26 && ny <= 0.74) {
      const gx = Math.min(4, Math.floor(((nx - 0.16) / 0.32) * 5));
      const gy = Math.min(6, Math.floor(((ny - 0.26) / 0.48) * 7));
      if (GLYPH_V[gy][gx] === '1') return true;
    }
    // F spans x: 0.54..0.84, y: 0.26..0.74
    if (nx >= 0.54 && nx <= 0.84 && ny >= 0.26 && ny <= 0.74) {
      const gx = Math.min(4, Math.floor(((nx - 0.54) / 0.30) * 5));
      const gy = Math.min(6, Math.floor(((ny - 0.26) / 0.48) * 7));
      if (GLYPH_F[gy][gx] === '1') return true;
    }
    return false;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      if (!isInsideRoundedRect(x, y)) {
        rgba[idx + 3] = 0;
        continue;
      }

      const nx = x / size;
      const ny = y / size;

      // Rich dark violet -> cyan diagonal backdrop
      const t = (nx + ny) * 0.5;
      let r = Math.round(18 + t * 24);
      let g = Math.round(14 + t * 20);
      let b = Math.round(34 + t * 44);

      // Subtle glowing border ring
      const edgeDist = Math.min(x, y, size - 1 - x, size - 1 - y);
      const isBorder = edgeDist <= Math.max(1, size * 0.045);

      if (sampleGlyph(nx, ny)) {
        // Crisp luminous gradient on VF monogram
        r = Math.round(235 - nx * 45);
        g = Math.round(240 + nx * 15);
        b = 255;
      } else if (isBorder) {
        r = Math.round(139 - nx * 80);
        g = Math.round(92 + nx * 96);
        b = Math.round(246 - nx * 8);
      }

      rgba[idx + 0] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  const rawRows = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    rawRows[rowStart] = 0; // filter none
    rgba.copy(rawRows, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(rawRows);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function buildIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICON
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const dirEntries = [];
  const bodies = [];

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    bodies.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...bodies]);
}

const png16 = renderIconPng(16);
const png32 = renderIconPng(32);
const png48 = renderIconPng(48);
const png256 = renderIconPng(256);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
fs.writeFileSync(
  path.join(buildDir, 'icon.ico'),
  buildIcoFromPngs([
    { size: 16, png: png16 },
    { size: 32, png: png32 },
    { size: 48, png: png48 },
    { size: 256, png: png256 }
  ])
);

console.log('Generated build/icon.png and build/icon.ico');
