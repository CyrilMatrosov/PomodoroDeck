import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(__dirname, "../com.pomodorodesk.sdPlugin");

function writeAsset(relPath, content) {
  const fullPath = resolve(pluginRoot, relPath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content);
  console.log(`Generated ${relPath}`);
}

// 1. Category icon (monochrome white silhouette for Stream Deck sidebar)
const categoryIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" fill="none">
  <circle cx="14" cy="15.5" r="9.5" stroke="#D8D8D8" stroke-width="2.2"/>
  <path d="M14 6V3.5M14 6C12 4.2 9.8 4.4 9 5.5M14 6C16 4.2 18.2 4.4 19 5.5" stroke="#D8D8D8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M14 11V15.8L17.4 17.8" stroke="#D8D8D8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

// 2. Action icon (clean colored tomato timer icon for Stream Deck action list)
const actionIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" fill="none">
  <rect width="40" height="40" rx="9" fill="#18181B"/>
  <circle cx="20" cy="22" r="12" fill="#EF4444"/>
  <path d="M20 10V6.5" stroke="#22C55E" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M20 10C17.2 7.6 14 7.8 12.8 9.4M20 10C22.8 7.6 26 7.8 27.2 9.4" stroke="#22C55E" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M20 15.5V22.2L24.8 24.8" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

// 3. Default static key SVG (shown before plugin connects)
const keySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144" fill="none">
  <rect width="144" height="144" fill="#000000"/>
  <circle cx="72" cy="72" r="57" stroke="#242424" stroke-width="8"/>
  <circle cx="72" cy="72" r="57" stroke="#ef4444" stroke-width="8" stroke-linecap="round"/>
  <text x="72" y="46" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="1.4" fill="#f8abab">WORK</text>
  <text x="72" y="83" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="33" font-weight="700" fill="#ffffff">25:00</text>
  <circle cx="54" cy="106" r="3.6" fill="#3d3d3d"/>
  <circle cx="66" cy="106" r="3.6" fill="#3d3d3d"/>
  <circle cx="78" cy="106" r="3.6" fill="#3d3d3d"/>
  <circle cx="90" cy="106" r="3.6" fill="#3d3d3d"/>
</svg>
`;

writeAsset("imgs/plugin/category-icon.svg", categoryIconSvg);
writeAsset("imgs/actions/pomodoro/icon.svg", actionIconSvg);
writeAsset("imgs/actions/pomodoro/key.svg", keySvg);

// 4. Minimal CRC32 + PNG encoder for marketplace.png (288x288) and marketplace@2x.png (576x576)
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", deflateSync(raw)),
    makeChunk("IEND", Buffer.alloc(0))
  ]);
}

function blendPixel(buf, width, x, y, r, g, b, a) {
  if (a <= 0) return;
  const idx = (y * width + x) * 4;
  const alpha = Math.min(1, a);
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = 255;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderMarketplacePng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size / 288;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Subtle dark slate vertical gradient background
      const gy = y / size;
      rgba[idx] = Math.round(17 + gy * 10);
      rgba[idx + 1] = Math.round(19 + gy * 12);
      rgba[idx + 2] = Math.round(26 + gy * 14);
      rgba[idx + 3] = 255;

      const nx = x / s;
      const ny = y / s;

      // Outer subtle ring
      const dOuter = Math.abs(Math.hypot(nx - 144, ny - 154) - 96);
      if (dOuter < 9) {
        const cov = Math.max(0, Math.min(1, (8.5 - dOuter) / 1.5));
        blendPixel(rgba, size, x, y, 48, 56, 70, cov);
      }

      // Main tomato circle
      const dTomato = Math.hypot(nx - 144, ny - 154) - 78;
      if (dTomato < 1.5) {
        const cov = Math.max(0, Math.min(1, (0.75 - dTomato) / 1.5));
        const shade = Math.max(0, Math.min(1, (ny - 76) / 156));
        blendPixel(
          rgba,
          size,
          x,
          y,
          Math.round(244 - shade * 24),
          Math.round(76 - shade * 24),
          Math.round(76 - shade * 20),
          cov
        );
      }

      // Green stem + leaves
      const dStem = distToSegment(nx, ny, 144, 76, 144, 46);
      const dLeafL = distToSegment(nx, ny, 144, 72, 114, 58);
      const dLeafR = distToSegment(nx, ny, 144, 72, 174, 58);
      const dGreen = Math.min(dStem, dLeafL, dLeafR);
      if (dGreen < 9) {
        const cov = Math.max(0, Math.min(1, (8 - dGreen) / 1.5));
        blendPixel(rgba, size, x, y, 34, 197, 94, cov);
      }

      // Clock hands inside tomato
      const dHand1 = distToSegment(nx, ny, 144, 154, 144, 110);
      const dHand2 = distToSegment(nx, ny, 144, 154, 178, 172);
      const dCenter = Math.hypot(nx - 144, ny - 154);
      const dClock = Math.min(dHand1, dHand2, dCenter - 2);
      if (dClock < 8) {
        const cov = Math.max(0, Math.min(1, (7 - dClock) / 1.5));
        blendPixel(rgba, size, x, y, 255, 255, 255, cov);
      }
    }
  }

  return encodePng(size, size, rgba);
}

writeAsset("imgs/plugin/marketplace.png", renderMarketplacePng(288));
writeAsset("imgs/plugin/marketplace@2x.png", renderMarketplacePng(576));
