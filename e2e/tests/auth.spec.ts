import { test, expect } from '@playwright/test';
import { EDITOR_URL, EXTERNAL } from './env';
import { configureOidc, pbAdmin, setIdpIdentity, setSignupMode, uid } from './helpers';

/**
 * Provider-agnostic editor login. An OpenID Connect provider (mock standing in for
 * Authentik — scripts/mock-oidc.mjs) is enabled in PocketBase through its admin API,
 * exactly like an admin would in the dashboard. Nothing in the editor is provider-specific.
 */
test.describe('editor login: SSO (OIDC) and sign-up policy', () => {
  test.skip(EXTERNAL, 'configures the PocketBase instance (auth providers, settings)');

  test.beforeAll(async () => { await configureOidc(true); });
  test.afterAll(async () => {
    await configureOidc(false);
    await setSignupMode('open');
  });

  test('“Continuer avec Authentik” logs in through OIDC and creates the editor account', async ({ page }) => {
    const email = `${uid('sso-')}@e2e.test`;
    await setIdpIdentity({ sub: uid('sub-'), email, name: 'Éditrice SSO' });

    await page.goto(`${EDITOR_URL}/login`);
    await page.getByRole('button', { name: 'Continuer avec Authentik (test)' }).click();

    await expect(page.getByRole('heading', { name: 'Mes quêtes' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Éditrice SSO')).toBeVisible();

    const [user] = await (await pbAdmin()).collection('users').getFullList({ filter: `email = "${email}"` });
    expect(user.verified).toBe(true); // email verified by the identity provider
    expect(user.role).toBe('');
  });

  test('policy “sso”: no password sign-up offered, SSO still creates accounts', async ({ page }) => {
    await setSignupMode('sso');
    await page.goto(`${EDITOR_URL}/login`);
    await expect(page.getByRole('button', { name: 'Continuer avec Authentik (test)' })).toBeVisible();
    await expect(page.getByText('Ton compte est créé automatiquement via le SSO')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Créer un compte' })).toHaveCount(0);

    await setIdpIdentity({ sub: uid('sub-'), email: `${uid('sso2-')}@e2e.test`, name: 'Nouvel éditeur SSO' });
    await page.getByRole('button', { name: 'Continuer avec Authentik (test)' }).click();
    await expect(page.getByRole('heading', { name: 'Mes quêtes' })).toBeVisible({ timeout: 20_000 });
  });

  test('policy “closed”: an unknown SSO user is refused', async ({ page }) => {
    await setSignupMode('closed');
    const email = `${uid('stranger-')}@e2e.test`;
    await setIdpIdentity({ sub: uid('sub-'), email, name: 'Inconnu' });

    await page.goto(`${EDITOR_URL}/login`);
    await expect(page.getByText('Demande un accès à un administrateur')).toBeVisible();
    await page.getByRole('button', { name: 'Continuer avec Authentik (test)' }).click();
    await expect(page.getByRole('alert')).toContainText('Compte inconnu', { timeout: 20_000 });
    expect(await (await pbAdmin()).collection('users').getFullList({ filter: `email = "${email}"` })).toHaveLength(0);
  });

  test('a super admin listed in INSITU_SUPERADMINS gets the admin console on first SSO login', async ({ page }) => {
    await setSignupMode('open');
    await setIdpIdentity({ sub: uid('sub-'), email: 'sso.boss@e2e.test', name: 'Cheffe SSO' });

    await page.goto(`${EDITOR_URL}/login`);
    await page.getByRole('button', { name: 'Continuer avec Authentik (test)' }).click();
    await expect(page.getByRole('heading', { name: 'Mes quêtes' })).toBeVisible({ timeout: 20_000 });

    await page.getByRole('link', { name: 'Administration' }).click();
    await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible();
    await expect(page.getByTestId('admin-users')).toContainText('sso.boss@e2e.test');

    // Switch the sign-up policy from the console
    await page.getByRole('radio', { name: /SSO uniquement/ }).click();
    await expect(page.getByRole('radio', { name: /SSO uniquement/ })).toHaveAttribute('aria-checked', 'true');
    const settings = await (await pbAdmin()).collection('app_settings').getOne('insitusettings1');
    expect(settings.signupMode).toBe('sso');
  });

  test('a regular editor has no admin console', async ({ page }) => {
    await setSignupMode('open');
    await setIdpIdentity({ sub: uid('sub-'), email: `${uid('plain-')}@e2e.test`, name: 'Éditeur simple' });
    await page.goto(`${EDITOR_URL}/login`);
    await page.getByRole('button', { name: 'Continuer avec Authentik (test)' }).click();
    await expect(page.getByRole('heading', { name: 'Mes quêtes' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);
    await page.goto(`${EDITOR_URL}/admin`);
    await expect(page.getByRole('heading', { name: 'Mes quêtes' })).toBeVisible();
  });
});
