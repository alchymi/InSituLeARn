import { test, expect } from '@playwright/test';
import { EDITOR_URL } from './env';
import { loginEditor, newUser, seedExperience, uid } from './helpers';

test.describe('editor (back-office)', () => {
  test('redirects anonymous visitors to the login page', async ({ page }) => {
    await page.goto(EDITOR_URL);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /Connecte-toi/ })).toBeVisible();
  });

  test('register → create a quest → see it on the dashboard', async ({ page }) => {
    const email = `${uid('editor-')}@e2e.test`;
    const title = `Parcours sécurité ${uid()}`;

    await page.goto(`${EDITOR_URL}/login`);
    await page.getByRole('button', { name: 'Créer un compte' }).click();
    await page.getByLabel('Nom affiché').fill('Éditrice e2e');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Mot de passe').fill('e2e-password-123');
    await page.getByRole('button', { name: 'Créer le compte' }).click();

    await expect(page.getByRole('heading', { name: 'Mes quêtes' })).toBeVisible();
    await expect(page.getByText('Aucune quête pour le moment')).toBeVisible();

    await page.getByRole('button', { name: 'Nouvelle quête' }).click();
    await page.getByLabel('Titre de la quête').fill(title);
    await page.getByLabel('Titre de la quête').press('Enter');

    // Lands on the quest page (lazy-loaded route)
    await expect(page).toHaveURL(/\/quests\/[a-z0-9]+$/);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();

    // Back on the dashboard, the quest is listed as a draft
    await page.goto(EDITOR_URL);
    const card = page.getByRole('link', { name: new RegExp(title) });
    await expect(card).toBeVisible();
    await expect(card.getByText('draft')).toBeVisible();
  });

  test('add a YouTube video and an iframe to a spot', async ({ page }) => {
    const user = await newUser('media-editor');
    const seeded = await seedExperience(user, { published: false });
    await loginEditor(page, user);
    await page.goto(`${EDITOR_URL}/quests/${seeded.experience.id}/targets/${seeded.target.id}`);
    await expect(page.getByRole('heading', { name: 'Cible 1' })).toBeVisible();

    // Video from a YouTube watch link → provider detected, embeddable preview shown
    await page.getByRole('button', { name: 'Ajouter un contenu' }).click();
    await page.getByLabel('Type').selectOption('video');
    await page.getByLabel('Titre (optionnel)').fill('Geste de sécurité');
    await page.getByLabel('Lien de la vidéo').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await expect(page.getByTestId('video-provider')).toHaveText(/YouTube détecté/);
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByTestId('content-row').filter({ hasText: 'Geste de sécurité' })).toContainText('vidéo');

    // Iframe with an invalid URL is refused client-side, then accepted once fixed
    await page.getByRole('button', { name: 'Ajouter un contenu' }).click();
    await page.getByLabel('Type').selectOption('embed');
    await page.getByLabel('URL de la page à afficher').fill('javascript:alert(1)');
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByText('Indique une URL http(s) valide.')).toBeVisible();
    await page.getByLabel('URL de la page à afficher').fill('https://example.org/module');
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByTestId('content-row').filter({ hasText: 'example.org/module' })).toContainText('iframe');
  });

  test('login page does not pull the 3D / AR bundles', async ({ page }) => {
    const heavy: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      // Dev mode serves deps as /node_modules/.vite/deps/three.js, quill.js, … and mind-ar as-is.
      if (/mind-?ar|\bthree\b|quill|html2canvas/i.test(url)) heavy.push(url);
    });
    await page.goto(`${EDITOR_URL}/login`);
    await expect(page.getByRole('heading', { name: /Connecte-toi/ })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(heavy).toEqual([]);
  });
});
