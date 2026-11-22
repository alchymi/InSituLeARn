import { defineConfig, devices } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import base from './playwright.config';
import { makeQrVideo } from './scripts/make-qr-video';
import { OUT_DIR } from './tutorials/recorder';
import { BROWSER_LOCALE } from './tutorials/lang';

/**
 * Tutorial capture (pnpm tutorials:capture): same isolated harness as the e2e suite, with a
 * fresh database, but the editor shows a neutral public URL in links / QR codes (the learner
 * app only reads the PATH of a scanned QR code, so scanning still works).
 * Chapters run in order: editor → learner (fake camera) → admin.
 * TUTO_LANG=en captures the English version (browser locale en-GB, see tutorials/lang.ts).
 */
export const TUTO_PUBLIC_URL = 'https://ar.example.com';
const camera = join(OUT_DIR, 'camera.y4m');
mkdirSync(OUT_DIR, { recursive: true });
if (!existsSync(camera)) makeQrVideo('https://ar.example.com/', camera); // replaced before each scan

const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25 };

export default defineConfig({
  ...base,
  testDir: './tutorials',
  testMatch: /\.tuto\.ts$/,
  retries: 0,
  timeout: 15 * 60_000,
  reporter: 'list',
  use: { ...base.use, trace: 'off', locale: BROWSER_LOCALE, actionTimeout: 30_000, navigationTimeout: 60_000 },
  expect: { timeout: 30_000 },
  projects: [
    { name: 'tuto-editor', testMatch: /editor\.tuto\.ts/, use: desktop },
    {
      name: 'tuto-learner',
      testMatch: /learner\.tuto\.ts/,
      dependencies: ['tuto-editor'],
      use: {
        ...devices['Pixel 7'],
        permissions: ['camera'],
        launchOptions: {
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${camera}`],
        },
      },
    },
    { name: 'tuto-admin', testMatch: /admin\.tuto\.ts/, dependencies: ['tuto-learner'], use: desktop },
  ],
  webServer: Array.isArray(base.webServer)
    ? base.webServer.map((server) => server.url?.includes(':5184')
      ? { ...server, reuseExistingServer: false, env: { ...server.env, VITE_PUBLIC_APP_URL: TUTO_PUBLIC_URL } }
      : { ...server, reuseExistingServer: false })
    : base.webServer,
});
