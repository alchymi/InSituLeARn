/**
 * Y4M "camera" frame showing an image (an AR poster held in front of the phone), for Chromium's
 * --use-file-for-fake-video-capture. The image is decoded and composed by the browser itself
 * (no ffmpeg needed). Chromium reads the file when the camera starts: rewrite it between scans.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

export async function makeImageVideo(
  page: Page, imagePath: string, outPath: string,
  { width = 720, height = 1280, scale = 0.86, background = '#9a9da3' } = {},
): Promise<string> {
  const dataUrl = `data:image/png;base64,${readFileSync(imagePath).toString('base64')}`;
  const yuv = await page.evaluate(async ({ dataUrl, width, height, scale, background }) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    const w = width * scale;
    const h = (img.height * w) / img.width;
    ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
    const px = ctx.getImageData(0, 0, width, height).data;
    // BT.601, limited range, 4:2:0
    const out = new Uint8Array(width * height * 1.5);
    for (let i = 0, p = 0; i < width * height; i++, p += 4) {
      out[i] = 16 + (65.481 * px[p] + 128.553 * px[p + 1] + 24.966 * px[p + 2]) / 255;
    }
    const uOff = width * height;
    const vOff = uOff + (width * height) / 4;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        let r = 0, g = 0, b = 0;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const p = ((y + dy) * width + x + dx) * 4;
          r += px[p]; g += px[p + 1]; b += px[p + 2];
        }
        r /= 1020; g /= 1020; b /= 1020;
        const j = (y / 2) * (width / 2) + x / 2;
        out[uOff + j] = 128 - 37.797 * r - 74.203 * g + 112 * b;
        out[vOff + j] = 128 + 112 * r - 93.786 * g - 18.214 * b;
      }
    }
    let s = '';
    for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
    return btoa(s);
  }, { dataUrl, width, height, scale, background });
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(yuv, 'base64')]);
  writeFileSync(outPath, Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]));
  return outPath;
}
