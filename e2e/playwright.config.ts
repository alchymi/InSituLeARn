import { defineConfig, devices } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPRENANT_URL, AR_CAMERA_FILE, EDITOR_URL, EXTERNAL, MOCK_OIDC_URL, PB_ADMIN, PB_URL, SCANNER_SPOT_ID, SUPERADMIN_EMAILS } from './tests/env';
import { existsSync } from 'node:fs';
import { makeQrVideo } from './scripts/make-qr-video';

/**
 * E2E harness: an isolated PocketBase (fresh DB, real migrations) + both front-ends
 * in Vite dev mode, wired to it. Ports are offset from the dev defaults so a running
 * dev stack (8092 / 5174 / 8443) is left untouched.
 */

const reuse = !process.env.CI;

// Fake camera for the scanner test: a video of the QR code printed for a known spot.
const fakeCamera = makeQrVideo(`${APPRENANT_URL}/s/${SCANNER_SPOT_ID}`, join(dirname(fileURLToPath(import.meta.url)), '.cache', 'qr-spot.y4m'));
// AR test camera: placeholder until ar.spec.ts writes the poster frame before each scan.
if (!existsSync(AR_CAMERA_FILE)) makeQrVideo('placeholder', AR_CAMERA_FILE);

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    trace: 'retain-on-failure',
    ignoreHTTPSErrors: true, // apprenant dev server uses a self-signed cert
    // The apps follow the browser language (FR / DE / EN): tests locate elements by their French texts.
    locale: 'fr-FR',
  },
  projects: [
    {
      name: 'api',
      testMatch: /(rules|i18n)\.spec\.ts/,
    },
    {
      name: 'desktop-chrome',
      testMatch: /(editor|auth)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chrome',
      testMatch: /apprenant\.spec\.ts/,
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'mobile-ar',
      testMatch: /ar\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        permissions: ['camera'],
        launchOptions: {
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${AR_CAMERA_FILE}`],
        },
      },
    },
    {
      name: 'mobile-camera',
      testMatch: /scanner\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        permissions: ['camera'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            `--use-file-for-fake-video-capture=${fakeCamera}`,
          ],
        },
      },
    },
  ],
  webServer: EXTERNAL ? undefined : [
    {
      command: 'node scripts/start-pocketbase.mjs',
      url: `${PB_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
      env: {
        PB_TEST_PORT: new URL(PB_URL).port, // E2E_PB_URL may move it off 8099 (busy on some machines)
        PB_ADMIN_EMAIL: PB_ADMIN.email,
        PB_ADMIN_PASSWORD: PB_ADMIN.password,
        INSITU_SUPERADMINS: SUPERADMIN_EMAILS.join(','),
      },
    },
    {
      command: 'node scripts/mock-oidc.mjs',
      url: `${MOCK_OIDC_URL}/.well-known/openid-configuration`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: 'ignore',
    },
    {
      command: 'pnpm --dir ../editor exec vite --host 127.0.0.1 --port 5184 --strictPort',
      url: EDITOR_URL,
      reuseExistingServer: reuse,
      timeout: 120_000,
      env: { VITE_POCKETBASE_URL: PB_URL, VITE_PUBLIC_APP_URL: APPRENANT_URL },
    },
    {
      command: 'pnpm --dir ../apprenant exec vite --host 127.0.0.1 --port 8453 --strictPort',
      url: APPRENANT_URL,
      ignoreHTTPSErrors: true,
      reuseExistingServer: reuse,
      timeout: 120_000,
      env: { PB_PROXY_TARGET: PB_URL },
    },
  ],
});
