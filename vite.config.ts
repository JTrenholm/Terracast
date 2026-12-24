import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import {defineConfig} from 'vite';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Deterministically encodes a crisp, monochrome-friendly pixel-art Terracast dome + lantern/sprout
 * RGBA bitmap into a standards-compliant PNG buffer with maskable safe-zone padding.
 */
function buildTerracastIconPng(size: number): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const grid = 24;
  const setPixel = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const off = y * (size * 4 + 1) + 1 + x * 4;
    raw[off] = r;
    raw[off + 1] = g;
    raw[off + 2] = b;
    raw[off + 3] = a;
  };

  // Fill full-bleed dark moss-charcoal background (#131715) so Android maskable shapes never clip edges
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      setPixel(x, y, 0x13, 0x17, 0x15, 255);
    }
  }

  // Paint on a crisp 24x24 logical pixel grid inside the central 80% safe zone
  const margin = Math.round(size * 0.12);
  const inner = size - margin * 2;
  const fillCell = (gx: number, gy: number, hex: number) => {
    const r = (hex >> 16) & 0xff;
    const g = (hex >> 8) & 0xff;
    const b = hex & 0xff;
    const x0 = margin + Math.floor((gx * inner) / grid);
    const x1 = margin + Math.floor(((gx + 1) * inner) / grid);
    const y0 = margin + Math.floor((gy * inner) / grid);
    const y1 = margin + Math.floor(((gy + 1) * inner) / grid);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        setPixel(px, py, r, g, b, 255);
      }
    }
  };

  // Subtle dark-slate rounded card frame (#1B211E) + crisp rim (#EFECE4)
  for (let gy = 2; gy <= 21; gy++) {
    for (let gx = 2; gx <= 21; gx++) {
      const dx = gx - 11.5;
      const dy = gy - 11.5;
      if (Math.abs(dx) + Math.abs(dy) <= 17.5) {
        fillCell(gx, gy, 0x1b211e);
      }
    }
  }

  // Terrarium glass dome top cap
  for (let gx = 10; gx <= 13; gx++) fillCell(gx, 3, 0xefece4);
  for (let gx = 9; gx <= 14; gx++) fillCell(gx, 4, 0xcbd3c9);

  // Terrarium glass dome arch & walls (high contrast monochrome rim #EFECE4)
  const domeCoords: Array<[number, number]> = [
    [7, 5], [8, 5], [15, 5], [16, 5],
    [6, 6], [17, 6],
    [5, 7], [18, 7],
    [5, 8], [18, 8],
    [4, 9], [19, 9],
    [4, 10], [19, 10],
    [4, 11], [19, 11],
    [4, 12], [19, 12],
    [4, 13], [19, 13],
    [4, 14], [19, 14],
    [4, 15], [19, 15],
    [4, 16], [19, 16],
    [4, 17], [19, 17],
  ];
  for (const [gx, gy] of domeCoords) fillCell(gx, gy, 0xefece4);

  // Interior twilight sky stars / firefly glints
  fillCell(8, 8, 0xefece4);
  fillCell(15, 7, 0xe2a857);
  fillCell(16, 10, 0xefece4);

  // Glass highlight glint on upper-left dome
  fillCell(6, 9, 0x9aa49c);
  fillCell(6, 10, 0x9aa49c);
  fillCell(7, 7, 0x9aa49c);

  // Terrarium moss hill & soil base
  for (let gx = 5; gx <= 18; gx++) {
    fillCell(gx, 16, 0x7fb086);
    fillCell(gx, 17, 0x45584a);
    fillCell(gx, 18, 0x2f3b34);
  }
  for (let gx = 3; gx <= 20; gx++) {
    fillCell(gx, 19, 0xefece4);
    fillCell(gx, 20, 0x8f9a91);
  }

  // Pixel sprout on the right side of the moss hill (#7FB086 + bright tip #EFECE4)
  fillCell(14, 15, 0x7fb086);
  fillCell(14, 14, 0x7fb086);
  fillCell(14, 13, 0x7fb086);
  fillCell(13, 13, 0xefece4);
  fillCell(15, 12, 0xefece4);
  fillCell(15, 13, 0x7fb086);

  // Pixel lantern on the left side of the moss hill (warm amber #E2A857 + bright core #FFFDF6)
  fillCell(9, 12, 0xefece4);
  fillCell(8, 13, 0xe2a857);
  fillCell(9, 13, 0xfffdf6);
  fillCell(10, 13, 0xe2a857);
  fillCell(8, 14, 0xe2a857);
  fillCell(9, 14, 0xfffdf6);
  fillCell(10, 14, 0xe2a857);
  fillCell(8, 15, 0xefece4);
  fillCell(9, 15, 0xefece4);
  fillCell(10, 15, 0xefece4);

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, {level: 9});
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function writePwaPngIcons(targetDir: string): void {
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, {recursive: true});
  }
  for (const [name, size] of [
    ['icon-192.png', 192],
    ['icon-512.png', 512],
  ] as const) {
    const outPath = path.resolve(targetDir, name);
    fs.writeFileSync(outPath, buildTerracastIconPng(size));
  }
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'ensure-pwa-png-icons',
        buildStart(): void {
          writePwaPngIcons(path.resolve(__dirname, 'public'));
        },
        configureServer(): void {
          writePwaPngIcons(path.resolve(__dirname, 'public'));
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            writePwaPngIcons(distDir);
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
