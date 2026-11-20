/**
 * Generate a Y4M video showing a QR code, used as Chromium's fake camera
 * (--use-file-for-fake-video-capture) to test the in-app QR scanner end to end.
 */
import QRCode from 'qrcode';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function makeQrVideo(text: string, outPath: string, { width = 640, height = 480, frames = 10 } = {}): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const quiet = 4;
  const scale = Math.floor(Math.min(width, height) * 0.8 / (n + quiet * 2));
  const total = (n + quiet * 2) * scale;
  const ox = Math.floor((width - total) / 2);
  const oy = Math.floor((height - total) / 2);

  // Luma plane: mid-grey background, white quiet zone, black modules
  const Y = Buffer.alloc(width * height, 128);
  for (let y = 0; y < total; y++) {
    for (let x = 0; x < total; x++) {
      const mx = Math.floor(x / scale) - quiet;
      const my = Math.floor(y / scale) - quiet;
      const dark = mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.get(my, mx);
      Y[(oy + y) * width + (ox + x)] = dark ? 16 : 235;
    }
  }
  const chroma = Buffer.alloc((width / 2) * (height / 2), 128);

  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Y, chroma, chroma]);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.concat([header, ...Array<Buffer>(frames).fill(frame)]));
  return outPath;
}
