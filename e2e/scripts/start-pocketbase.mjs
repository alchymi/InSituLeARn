#!/usr/bin/env node
/**
 * Start an isolated PocketBase for e2e tests.
 *
 * - Downloads the official PocketBase binary (same version as server/pocketbase/Dockerfile)
 *   into e2e/.pb/bin on first run.
 * - Wipes e2e/.pb/data so every run starts from an empty database.
 * - Applies the real migrations and hooks from server/pocketbase/pb_migrations + pb_hooks.
 *
 * Used by Playwright's `webServer` (see playwright.config.ts). No Docker required.
 */
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, rmSync, chmodSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PB_VERSION = process.env.PB_VERSION || '0.43.1';
// Since Oct 2026 PocketBase is released on its author's own host (GitHub repo archived).
const PB_DOWNLOAD = process.env.PB_DOWNLOAD || 'https://ganigeorgiev.com/meta/pocketbase/pocketbase/download';
const PORT = process.env.PB_TEST_PORT || '8099';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const binDir = join(root, '.pb', 'bin', PB_VERSION);
const dataDir = join(root, '.pb', 'data');
const migrationsDir = resolve(root, '..', 'server', 'pocketbase', 'pb_migrations');
const hooksDir = resolve(root, '..', 'server', 'pocketbase', 'pb_hooks');

const isWin = process.platform === 'win32';
const exe = join(binDir, isWin ? 'pocketbase.exe' : 'pocketbase');

function platformAsset() {
  const os = { win32: 'windows', linux: 'linux', darwin: 'darwin' }[process.platform];
  const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch];
  if (!os || !arch) throw new Error(`Unsupported platform ${process.platform}/${process.arch}`);
  return `pocketbase_${PB_VERSION}_${os}_${arch}.zip`;
}

async function ensureBinary() {
  if (existsSync(exe)) return;
  mkdirSync(binDir, { recursive: true });
  const asset = platformAsset();
  const url = `${PB_DOWNLOAD}/v${PB_VERSION}/${asset}`;
  console.log(`[pb] downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`);
  const zipPath = join(binDir, asset);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(zipPath));
  // Windows 10+ ships bsdtar, which reads zip. Call it by full path: a GNU tar from Git Bash
  // may come first in PATH and would parse "d:\..." as a remote host. Linux/macOS: unzip.
  const winTar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  if (isWin) execFileSync(winTar, ['-xf', zipPath, '-C', binDir], { stdio: 'inherit' });
  else execFileSync('unzip', ['-o', '-q', zipPath, '-d', binDir], { stdio: 'inherit' });
  rmSync(zipPath, { force: true });
  if (!isWin) chmodSync(exe, 0o755);
}

await ensureBinary();
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

// Dashboard admin (PocketBase "superuser") used by tests to configure auth providers, like a real admin would.
const adminEmail = process.env.PB_ADMIN_EMAIL || 'e2e-admin@e2e.test';
const adminPassword = process.env.PB_ADMIN_PASSWORD || 'e2e-admin-password';
// `superuser upsert` needs an initialized database: apply the migrations first.
execFileSync(exe, ['migrate', 'up', `--dir=${dataDir}`, `--migrationsDir=${migrationsDir}`, `--hooksDir=${hooksDir}`], { stdio: 'inherit' });
const out = execFileSync(exe, ['superuser', 'upsert', adminEmail, adminPassword, `--dir=${dataDir}`], { encoding: 'utf8' });
if (!/Successfully/i.test(out)) throw new Error(`superuser upsert failed: ${out}`);

console.log(`[pb] serving on http://127.0.0.1:${PORT} (data: ${dataDir})`);
const child = spawn(
  exe,
  // --automigrate=false: tests change collections (OAuth2 config) — never write migration files into the repo.
  ['serve', `--http=127.0.0.1:${PORT}`, `--dir=${dataDir}`, `--migrationsDir=${migrationsDir}`, `--hooksDir=${hooksDir}`, '--automigrate=false'],
  { stdio: 'inherit' }
);

const stop = () => { if (!child.killed) child.kill(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', stop);
child.on('exit', (code) => process.exit(code ?? 0));
