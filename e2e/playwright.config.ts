import { defineConfig, devices } from '@playwright/test';
import { APPRENANT_URL, EDITOR_URL, EXTERNAL, PB_URL } from './tests/env';

/**
 * E2E harness: an isolated PocketBase (fresh DB, real migrations) + both front-ends
 * in Vite dev mode, wired to it. Ports are offset from the dev defaults so a running
 * dev stack (8092 / 5174 / 8443) is left untouched.
 */

const reuse = !process.env.CI;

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
  },
  projects: [
    {
      name: 'api',
      testMatch: /rules\.spec\.ts/,
    },
    {
      name: 'desktop-chrome',
      testMatch: /editor\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chrome',
      testMatch: /apprenant\.spec\.ts/,
      use: { ...devices['Pixel 7'] },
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
    },
    {
      command: 'pnpm --dir ../editor exec vite --host 127.0.0.1 --port 5184 --strictPort',
      url: EDITOR_URL,
      reuseExistingServer: reuse,
      timeout: 120_000,
      env: { VITE_POCKETBASE_URL: PB_URL },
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
