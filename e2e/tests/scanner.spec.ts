import { test, expect } from '@playwright/test';
import { APPRENANT_URL, EXTERNAL, SCANNER_SPOT_ID } from './env';
import { newUser, seedQrQuest } from './helpers';

/**
 * Runs with a fake camera that films the QR code of spot SCANNER_SPOT_ID
 * (see playwright.config.ts → project "mobile-camera").
 */
test.describe('in-app QR scanner', () => {
  test.skip(EXTERNAL, 'relies on a fixed spot id in a fresh database');

  test('scanning a printed QR code unlocks the spot and opens its sheet', async ({ page }) => {
    const author = await newUser('scanner');
    const { experience } = await seedQrQuest(author, {
      spotId: SCANNER_SPOT_ID,
      spotName: 'Poste de soudure',
      contents: [{ type: 'text', title: 'Avant de souder', body: 'Vérifie la ventilation.' }],
    });

    await page.goto(`${APPRENANT_URL}/e/${experience.slug}`);
    await page.getByRole('button', { name: 'Scanner' }).click();
    await expect(page.getByTestId('qr-camera')).toBeVisible();

    const sheet = page.getByTestId('spot-sheet');
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    await expect(sheet.getByRole('heading', { name: 'Poste de soudure' })).toBeVisible();
    await expect(sheet.getByText('Vérifie la ventilation.')).toBeVisible();

    // Closing the sheet while the camera still sees the code must not reopen it immediately
    await sheet.getByRole('button', { name: 'Fermer la fiche' }).click();
    await page.waitForTimeout(3000);
    await expect(sheet).toBeHidden();

    // Back on the landing: spot counted as discovered
    await page.getByRole('button', { name: 'Retour' }).click();
    await expect(page.getByRole('button', { name: 'Ouvrir la fiche Poste de soudure' })).toBeVisible();
  });
});
