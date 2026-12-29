#!/usr/bin/env node
/**
 * Pure zero-dependency Windows .ico generator for TRPG Desk Desktop v2.0.0.
 *
 * Renders a crisp dark sci-fi Starfield HUD d20 emblem across 4 standard
 * Windows icon resolutions:
 *   - 16x16, 32x32, 48x48 (32-bit BGRA DIB + AND mask for universal Win32/csc compatibility)
 *   - 256x256 (32-bit RGBA PNG frame for crisp Windows 10/11 hi-DPI taskbar & Explorer display)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ICO_PATH = path.resolve(__dirname, '../win-launcher/trpg-desk.ico');

// Precompute IEEE 802.3 CRC32 table for PNG chunk checksums
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(typeAscii, dataBuf) {
  const typeBuf = Buffer.from(typeAscii, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function encodeRgbaPng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const rawScanlines = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // filter type None
    rgba.copy(rawScanlines, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeRgbaDib(size, rgba) {
  const headerSize = 40;
  const xorSize = size * size * 4;
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andSize = andRowBytes * size;
  const buf = Buffer.alloc(headerSize + xorSize + andSize);

  // BITMAPINFOHEADER (height is doubled for XOR + AND masks in ICO format)
  buf.writeUInt32LE(headerSize, 0);
  buf.writeInt32LE(size, 4);
  buf.writeInt32LE(size * 2, 8);
  buf.writeUInt16LE(1, 12); // planes
  buf.writeUInt16LE(32, 14); // 32 bpp BGRA
  buf.writeUInt32LE(0, 16); // BI_RGB
  buf.writeUInt32LE(xorSize + andSize, 20);

  // Bottom-up BGRA scanlines
  let dst = headerSize;
  for (let y = size - 1; y >= 0; y -= 1) {
    for (let x = 0; x < size; x += 1) {
      const src = (y * size + x) * 4;
      const r = rgba[src];
      const g = rgba[src + 1];
      const b = rgba[src + 2];
      const a = rgba[src + 3];
      buf[dst] = b;
      buf[dst + 1] = g;
      buf[dst + 2] = r;
      buf[dst + 3] = a;
      dst += 4;
    }
  }

  // 1-bit AND mask (1 = transparent where alpha < 16)
  const andOffset = headerSize + xorSize;
  for (let y = 0; y < size; y += 1) {
    const srcY = size - 1 - y;
    const rowBase = andOffset + y * andRowBytes;
    for (let x = 0; x < size; x += 1) {
      const alpha = rgba[(srcY * size + x) * 4 + 3];
      if (alpha < 16) {
        const byteIndex = rowBase + (x >> 3);
        const bitMask = 0x80 >> (x & 7);
        buf[byteIndex] |= bitMask;
      }
    }
  }

  return buf;
}

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  let t = lenSq > 1e-9 ? (wx * vx + wy * vy) / lenSq : 0;
  t = clamp01(t);
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return Math.hypot(dx, dy);
}

function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect = ((yi > py) !== (yj > py))
      && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Renders the Starfield HUD d20 emblem in normalized [-1, 1] coordinates
 * with 2x2 supersampling for crisp edges at every icon resolution.
 */
function renderIconRgba(size) {
  const out = Buffer.alloc(size * size * 4);

  // Outer d20 hexagon vertices in normalized [-1, 1] space
  const outerR = 0.72;
  const hex = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (-Math.PI / 2) + (i * Math.PI) / 3;
    hex.push([Math.cos(angle) * outerR, Math.sin(angle) * outerR]);
  }

  // Inner equilateral triangle of the d20 top face
  const innerR = 0.40;
  const tri = [];
  for (let i = 0; i < 3; i += 1) {
    const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / 3;
    tri.push([Math.cos(angle) * innerR, Math.sin(angle) * innerR]);
  }

  // Build wireframe segments of the icosahedron projection
  const segments = [];
  for (let i = 0; i < 6; i += 1) {
    segments.push([hex[i], hex[(i + 1) % 6], 1.0]); // outer rim
  }
  for (let i = 0; i < 3; i += 1) {
    segments.push([tri[i], tri[(i + 1) % 3], 0.95]); // center triangle
    // Connect inner triangle vertices to outer hex vertices
    const h0 = hex[(i * 2) % 6];
    const hPrev = hex[(i * 2 + 5) % 6];
    const hNext = hex[(i * 2 + 1) % 6];
    segments.push([tri[i], h0, 0.8]);
    segments.push([tri[i], hPrev, 0.72]);
    segments.push([tri[i], hNext, 0.72]);
  }

  const lineThickness = size <= 20 ? 0.095 : (size <= 36 ? 0.068 : 0.046);
  const aaWidth = Math.max(0.018, 1.8 / size);
  const subOffsets = [-0.25, 0.25];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (const oy of subOffsets) {
        for (const ox of subOffsets) {
          const nx = (((x + 0.5 + ox) / size) * 2) - 1;
          const ny = (((y + 0.5 + oy) / size) * 2) - 1;

          // Rounded squircle badge boundary: |x|^4 + |y|^4 <= r^4
          const sqDist = Math.pow(Math.abs(nx) / 0.94, 4) + Math.pow(Math.abs(ny) / 0.94, 4);
          const badgeMask = 1 - smoothstep(0.92, 1.04, Math.pow(sqDist, 0.25));
          if (badgeMask <= 0.001) {
            continue;
          }

          const rad = Math.hypot(nx, ny);

          // Deep obsidian-navy Starfield background gradient (#050b16 -> #0d213f)
          const radialGlow = clamp01(1 - rad / 1.08);
          let r = 5 + radialGlow * 14;
          let g = 11 + radialGlow * 28;
          let b = 22 + radialGlow * 48;

          // Subtle outer HUD bezel ring
          const bezelDist = Math.abs(Math.pow(sqDist, 0.25) - 0.92);
          const bezel = 1 - smoothstep(0.0, 0.045, bezelDist);
          r += bezel * 28;
          g += bezel * 95;
          b += bezel * 138;

          // Fill translucent cyan-blue sheen inside d20 polygon
          if (pointInPolygon(nx, ny, hex)) {
            const facetBoost = pointInPolygon(nx, ny, tri) ? 1.55 : 1.0;
            r += 11 * facetBoost;
            g += 36 * facetBoost;
            b += 56 * facetBoost;
          }

          // Wireframe glow & crisp stroke
          let minWire = 9;
          let wireWeight = 1.0;
          for (const [p1, p2, w] of segments) {
            const d = distToSegment(nx, ny, p1[0], p1[1], p2[0], p2[1]);
            if (d < minWire) {
              minWire = d;
              wireWeight = w;
            }
          }

          const softHalo = (1 - smoothstep(0, lineThickness * 2.7, minWire)) * 0.42 * wireWeight;
          const coreLine = (1 - smoothstep(lineThickness * 0.55, lineThickness + aaWidth, minWire)) * wireWeight;

          // Starfield cyan (#58bde6 -> #a6ecff)
          r = r * (1 - coreLine) + (115 * coreLine) + (42 * softHalo);
          g = g * (1 - coreLine) + (214 * coreLine) + (135 * softHalo);
          b = b * (1 - coreLine) + (250 * coreLine) + (180 * softHalo);

          // Warm amber-gold core star / destiny pip at center (#f4b95f -> #fff0c2)
          const coreR = size <= 20 ? 0.145 : 0.115;
          const corePip = 1 - smoothstep(coreR * 0.55, coreR + aaWidth, rad);
          const coreAmbient = (1 - smoothstep(0, coreR * 3.1, rad)) * 0.55;
          r = r * (1 - corePip) + (252 * corePip) + (110 * coreAmbient);
          g = g * (1 - corePip) + (205 * corePip) + (72 * coreAmbient);
          b = b * (1 - corePip) + (118 * corePip) + (18 * coreAmbient);

          accR += Math.min(255, Math.max(0, r));
          accG += Math.min(255, Math.max(0, g));
          accB += Math.min(255, Math.max(0, b));
          accA += badgeMask * 255;
        }
      }

      const idx = (y * size + x) * 4;
      out[idx] = Math.round(accR / 4);
      out[idx + 1] = Math.round(accG / 4);
      out[idx + 2] = Math.round(accB / 4);
      out[idx + 3] = Math.round(accA / 4);
    }
  }

  return out;
}

export function generateTrpgDeskIco(outputPath = DEFAULT_ICO_PATH) {
  const specs = [
    { size: 16, format: 'dib' },
    { size: 32, format: 'dib' },
    { size: 48, format: 'dib' },
    { size: 256, format: 'png' },
  ];

  const frames = specs.map((spec) => {
    const rgba = renderIconRgba(spec.size);
    const data = spec.format === 'png'
      ? encodeRgbaPng(spec.size, rgba)
      : encodeRgbaDib(spec.size, rgba);
    return { size: spec.size, data };
  });

  const dirHeader = Buffer.alloc(6);
  dirHeader.writeUInt16LE(0, 0); // reserved
  dirHeader.writeUInt16LE(1, 2); // type 1 = ICO
  dirHeader.writeUInt16LE(frames.length, 4);

  const entriesBuf = Buffer.alloc(16 * frames.length);
  let offset = 6 + entriesBuf.length;

  frames.forEach((frame, index) => {
    const base = index * 16;
    entriesBuf[base] = frame.size === 256 ? 0 : frame.size; // width (0 means 256)
    entriesBuf[base + 1] = frame.size === 256 ? 0 : frame.size; // height
    entriesBuf[base + 2] = 0; // palette count
    entriesBuf[base + 3] = 0; // reserved
    entriesBuf.writeUInt16LE(1, base + 4); // color planes
    entriesBuf.writeUInt16LE(32, base + 6); // 32 bpp
    entriesBuf.writeUInt32LE(frame.data.length, base + 8);
    entriesBuf.writeUInt32LE(offset, base + 12);
    offset += frame.data.length;
  });

  const icoBuffer = Buffer.concat([
    dirHeader,
    entriesBuf,
    ...frames.map((f) => f.data),
  ]);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, icoBuffer);
  return {
    outputPath,
    bytes: icoBuffer.length,
    sizes: specs.map((s) => s.size),
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const customOut = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_ICO_PATH;
  const info = generateTrpgDeskIco(customOut);
  console.log(`[generate-icon] Wrote ${info.outputPath} (${info.bytes} bytes, sizes: ${info.sizes.join(', ')})`);
}
