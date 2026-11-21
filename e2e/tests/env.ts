import { fileURLToPath } from 'node:url';

/**
 * Default: an isolated local stack started by Playwright (ports offset from the dev
 * defaults 8092 / 5174 / 8443 so a running dev stack is untouched).
 *
 * Set E2E_PB_URL + E2E_EDITOR_URL + E2E_APPRENANT_URL to run the suite against an
 * already-running stack instead (e.g. the production Docker images). ⚠ The tests create
 * accounts and quests — point them at a staging / throwaway database, never real prod data.
 */
export const EXTERNAL = !!process.env.E2E_EDITOR_URL;
export const PB_URL = process.env.E2E_PB_URL ?? 'http://127.0.0.1:8099';
export const EDITOR_URL = process.env.E2E_EDITOR_URL ?? 'http://127.0.0.1:5184';
export const APPRENANT_URL = process.env.E2E_APPRENANT_URL ?? 'https://127.0.0.1:8453';

/** Fixed id of the QR spot shown by the fake camera (scanner.spec.ts). PocketBase ids: 15 × [a-z0-9]. */
export const SCANNER_SPOT_ID = 'e2eqrspot000001';

/** Mock OpenID Connect provider standing in for Authentik (scripts/mock-oidc.mjs). */
export const MOCK_OIDC_URL = 'http://127.0.0.1:8098';
/** PocketBase dashboard admin created by the harness (scripts/start-pocketbase.mjs). */
export const PB_ADMIN = { email: 'e2e-admin@e2e.test', password: 'e2e-admin-password' };
/** Given to PocketBase as INSITU_SUPERADMINS: these emails become super admins once verified. */
export const SUPERADMIN_EMAILS = ['boss@e2e.test', 'sso.boss@e2e.test'];

/** Fake camera file of the AR tracking test (ar.spec.ts), rewritten before each scan. */
export const AR_CAMERA_FILE = fileURLToPath(new URL('../.cache/ar-camera.y4m', import.meta.url));
