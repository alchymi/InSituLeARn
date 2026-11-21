import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPRENANT_URL, AR_CAMERA_FILE, EXTERNAL } from './env';
import { newUser, uid } from './helpers';
import { makeImageVideo } from '../scripts/make-image-video';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const POSTERS = { microscope: join(ROOT, 'tutorials/assets/poster-microscope.png'), salle: join(ROOT, 'tutorials/assets/poster-salle-blanche.png') };
/** MindAR targets compiled (by the editor) from the two posters above, in this order. */
const MIND = join(ROOT, 'fixtures/lab-posters.mind');

/**
 * Real image tracking: Chromium's fake camera shows a poster, MindAR recognizes it and the
 * contents are rendered. Then a second scan must start from a clean AR layer (MindAR's stop()
 * leaves its canvases in the container: the previous target's last frame used to stay on screen).
 */
test.describe('AR image tracking (fake camera)', () => {
  test.skip(EXTERNAL, 'needs the fake camera of the local harness');

  test('a poster is recognized, its contents shown; a new scan leaves no ghost of the previous one', async ({ page }) => {
    test.setTimeout(240_000);
    const author = await newUser('ar-author');
    const exp = await author.pb.collection('experiences').create({
      title: 'Quête AR', slug: uid('ar-'), status: 'published', isPublic: true, navigationMode: 'free', createdBy: author.id,
    });
    const spot = async (name: string, poster: string, order: number) => {
      const form = new FormData();
      form.append('experience', exp.id); form.append('name', name); form.append('kind', 'image');
      form.append('order', String(order)); form.append('isActive', 'true');
      form.append('sourceImage', new Blob([readFileSync(poster)], { type: 'image/png' }), 'poster.png');
      const t = await author.pb.collection('targets').create(form);
      await author.pb.collection('ar_contents').create({
        experience: exp.id, target: t.id, type: 'text', title: `Panneau ${name}`, body: 'Contenu AR', isVisible: true,
        positionY: 0.7, scaleX: 1, scaleY: 1, scaleZ: 1,
      });
      return t;
    };
    const microscope = await spot('Microscope', POSTERS.microscope, 0);
    const salle = await spot('Salle blanche', POSTERS.salle, 1);
    const mind = new FormData();
    mind.append('compiledTargets', new Blob([readFileSync(MIND)]), 'experience.mind');
    mind.append('compiledTargetIds', JSON.stringify([microscope.id, salle.id]));
    await author.pb.collection('experiences').update(exp.id, mind);

    await page.goto(`${APPRENANT_URL}/e/${exp.slug}`);
    await makeImageVideo(page, POSTERS.microscope, AR_CAMERA_FILE);
    await page.getByRole('button', { name: 'Scanner' }).click();
    await expect(page.getByRole('button', { name: /Voir la fiche · Microscope/ })).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('.ar-container canvas')).toHaveCount(1);

    await page.getByRole('button', { name: 'Retour' }).click();
    await expect(page.locator('.ar-container canvas')).toHaveCount(0); // AR layers removed with the session

    await makeImageVideo(page, POSTERS.salle, AR_CAMERA_FILE);
    await page.getByRole('button', { name: /Scanner|Continuer le scan/ }).click();
    await expect(page.getByRole('button', { name: /Voir la fiche · Salle blanche/ })).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('.ar-container canvas')).toHaveCount(1);
    await expect(page.getByTestId('quest-root')).toBeVisible();
  });
});
