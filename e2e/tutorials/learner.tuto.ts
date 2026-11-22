/**
 * Tutorials, learner side — chapters 09 to 11, on a phone (Pixel 7) with a fake camera:
 * the camera file is rewritten before each scan (a printed QR code, then an AR poster).
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPRENANT_URL } from '../tests/env';
import { makeQrVideo } from '../scripts/make-qr-video';
import { makeImageVideo } from '../scripts/make-image-video';
import { OUT_DIR, Recorder, STATE_FILE, asset } from './recorder';
import { escapeRe, tx, ui, uiFmt } from './lang';

const CAMERA = join(OUT_DIR, 'camera.y4m');
const PUBLIC_URL = 'https://ar.example.com';

/**
 * Headless Chromium does not paint the camera <video> in screenshots: copy its current frame
 * into a canvas laid exactly over it (object-fit: cover, like MindAR), so the AR view shows
 * the poster behind the 3D contents.
 */
async function paintCamera(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    document.querySelectorAll('canvas[data-camera-copy]').forEach((c) => c.remove());
    const video = [...document.querySelectorAll('video')].find((v) => v.srcObject && v.videoWidth > 0);
    if (!video) return;
    const r = video.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    canvas.dataset.cameraCopy = '1';
    canvas.width = Math.round(r.width * devicePixelRatio);
    canvas.height = Math.round(r.height * devicePixelRatio);
    const cs = getComputedStyle(video);
    Object.assign(canvas.style, { position: 'absolute', left: `${video.offsetLeft}px`, top: `${video.offsetTop}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: cs.zIndex, pointerEvents: 'none' });
    const ctx = canvas.getContext('2d')!;
    const k = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const w = video.videoWidth * k, h = video.videoHeight * k;
    ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    video.parentElement!.insertBefore(canvas, video.nextSibling);
  });
}

test('tutorials · learner (chapters 09-11)', async ({ page }) => {
  const state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const { slug, spots } = state as { slug: string; spots: Record<string, string> };
  const sheet = page.getByTestId('spot-sheet');
  const back = () => page.getByRole('button', { name: ui('Retour') });
  const questTitle = () => page.getByRole('heading', { name: tx('Visite du laboratoire') });
  const closeSheet = ui('Fermer la fiche');
  const scanAgain = new RegExp(`${escapeRe(ui('Scanner'))}|${escapeRe(ui('Continuer le scan'))}`);
  /** "Voir la fiche · <spot>" button of the AR view (any spot: prefix only). */
  const seeSheet = (spot: string) => `${ui('Voir la fiche')} · ${tx(spot)}`;
  const seeAnySheet = new RegExp(`${escapeRe(ui('Voir la fiche'))} ·`);

  // ── 09 · Scanner un QR code ─────────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '09-apprenant-qr-code', title: 'Côté apprenant : scanner un QR code', summary: 'Ouvrir la quête, scanner un spot QR, lire la fiche et répondre au quiz.', device: 'mobile' });
    r.intro('Chapitre neuf : place à l’apprenant. Voici ce qu’il voit sur son téléphone.');
    await page.goto(`${APPRENANT_URL}/e/${slug}`);
    const title = questTitle();
    await expect(title).toBeVisible();
    await page.waitForTimeout(1500); // web fonts of the template
    await r.show('L’apprenant ouvre la quête en scannant son QR code, ou avec un simple lien. Pas d’application à installer : tout se passe dans le navigateur.', title);
    await r.show('Il voit sa progression et les spots qui restent à découvrir…', page.getByLabel(new RegExp(`${escapeRe(ui('Spot QR à découvrir'))}|${escapeRe(ui('Spot AR à découvrir'))}`)).first());
    await r.show('… et les fiches qu’il pourra collecter en chemin.', page.getByTestId('fiche-collection'));
    makeQrVideo(`${PUBLIC_URL}/s/${spots[tx('Accueil sécurité')]}`, CAMERA);
    await questTitle().scrollIntoViewIfNeeded();
    await r.click(page.getByRole('button', { name: ui('Scanner') }), 'Sur le terrain, il appuie sur « Scanner » et vise le QR code du spot. La première fois, le téléphone demande l’accès à la caméra. Le spot se débloque aussitôt, et sa fiche est collectée.', {
      waitFor: () => sheet.waitFor({ timeout: 120_000 }), settle: 900,
    });
    await r.show('La fiche du spot s’ouvre avec ses contenus : la carte info…', sheet.locator('[data-content-type="info"]'));
    await r.show('… et le message audio, à écouter d’un tap.', sheet.locator('[data-content-type="audio"]'));
    await r.show('Plus bas, la fiche collectée et ses documents. « Ouvrir » les affiche dans le navigateur, la flèche les télécharge sur le téléphone.', sheet.getByTestId('spot-fiche'));
    const quiz = page.getByTestId('quiz-panel');
    await r.show('Enfin, le quiz. Celui-ci est obligatoire pour terminer la quête.', quiz);
    await r.click(quiz.getByRole('button', { name: ui('Commencer le quiz') }), 'L’apprenant le commence…');
    await r.click(quiz.getByRole('radio', { name: tx('La douche de sécurité et le rince-œil') }), '… choisit sa réponse…');
    await r.click(quiz.getByRole('button', { name: ui('Question suivante') }), '… passe à la question suivante…');
    await quiz.getByRole('checkbox', { name: tx('Blouse fermée') }).click();
    await r.click(quiz.getByRole('checkbox', { name: tx('Lunettes de sécurité') }), '… coche toutes les bonnes réponses…');
    await r.click(quiz.getByRole('button', { name: ui('Valider mes réponses') }), '… et valide. La correction est faite par le serveur, instantanément.', {
      waitFor: () => page.getByTestId('quiz-result').waitFor(),
    });
    await r.show('Il voit son score et, pour chaque question, la réponse attendue et l’explication. Il peut recommencer : seul son meilleur score compte.', page.getByTestId('quiz-result'));
    await r.click(sheet.getByRole('button', { name: closeSheet }), 'Il referme la fiche et revient à l’accueil.', { settle: 200 });
    await back().click();
    await expect(page.getByTestId('quiz-summary')).toContainText('1 / 2');
    await page.waitForTimeout(800);
    await r.show('Un spot découvert sur quatre, un quiz obligatoire validé, et la première fiche rangée dans « Mes fiches ».', page.getByTestId('quiz-summary'));
    r.save();
  }

  // ── 10 · La réalité augmentée ───────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '10-apprenant-realite-augmentee', title: 'Côté apprenant : la réalité augmentée', summary: 'Viser une image, voir les contenus apparaître dessus, ouvrir la fiche du spot.', device: 'mobile' });
    r.intro('Chapitre dix : la réalité augmentée, vue par l’apprenant.');
    await makeImageVideo(page, asset('poster-microscope.png'), CAMERA);
    const found = page.getByRole('button', { name: seeAnySheet });
    await r.click(page.getByRole('button', { name: scanAgain }), 'Pour un spot AR, il appuie sur « Scanner »…', {
      waitFor: () => page.getByText(new RegExp(`${escapeRe(ui('Cadre une image ou un QR code'))}|${escapeRe(ui('Cadre une image cible'))}|${seeAnySheet.source}`)).first().waitFor({ timeout: 120_000 }), settle: 800,
    });
    let arWorked = true;
    try { await found.waitFor({ timeout: 120_000 }); } catch { arWorked = false; }
    if (arWorked) {
      await page.waitForTimeout(2500); // 3D model + text panel
      await paintCamera(page);
      await r.show('… et vise l’affiche, à trente ou quatre-vingts centimètres. L’image est reconnue : les contenus apparaissent dessus, en réalité augmentée.', null);
      await r.show('Il touche le modèle 3D ou l’icône de la page web pour les ouvrir en plein écran. Le bouton du bas ouvre la fiche du spot.', found);
      await r.click(found, 'Ouvrons la fiche du spot.', { waitFor: () => sheet.waitFor() });
    } else {
      // Headless browsers may not run the image tracker: unlock through the spot link instead
      await page.goto(`${APPRENANT_URL}/e/${slug}?spot=${spots[tx('Microscope électronique')]}`);
      await sheet.waitFor();
      await r.show('… et vise l’affiche, à trente ou quatre-vingts centimètres. Dès que l’image est reconnue, les contenus apparaissent dessus, et la fiche du spot s’ouvre d’un tap.', null);
    }
    await page.waitForTimeout(1500);
    await r.show('Dans la fiche, le modèle 3D se manipule du bout des doigts : on le fait tourner, on zoome en pinçant.', sheet.locator('[data-content-type="model3d"]'));
    await r.show('La page web s’affiche dans la fiche ; le bouton « Plein écran » l’agrandit.', sheet.locator('[data-content-type="embed"]'));
    await r.show('Et la fiche technique, collectée elle aussi.', sheet.getByTestId('spot-fiche'));
    await sheet.getByRole('button', { name: closeSheet }).click();
    if (await back().isVisible().catch(() => false)) await back().click();
    // Salle blanche: the video plays on the poster
    await makeImageVideo(page, asset('poster-salle-blanche.png'), CAMERA);
    await page.getByRole('button', { name: scanAgain }).click();
    let videoShown = true;
    try { await page.getByRole('button', { name: seeSheet('Salle blanche') }).waitFor({ timeout: 120_000 }); } catch { videoShown = false; }
    if (videoShown) {
      await page.waitForTimeout(2500);
      await paintCamera(page);
      await r.show('Sur l’affiche « Salle blanche », la vidéo s’affiche directement sur l’image : un tap la lance ou la met en pause. Elle s’arrête toute seule si l’apprenant détourne son téléphone.', null);
      await page.getByRole('button', { name: seeAnySheet }).click();
      await sheet.waitFor();
      await sheet.getByRole('button', { name: closeSheet }).click();
    } else {
      await page.goto(`${APPRENANT_URL}/e/${slug}?spot=${spots[tx('Salle blanche')]}`);
      await sheet.waitFor();
      await sheet.getByRole('button', { name: closeSheet }).click();
    }
    if (await back().isVisible().catch(() => false)) await back().click();
    r.save();
  }

  // ── 11 · Mes fiches et la carte apprenant ───────────────────────────────────────
  {
    const r = new Recorder(page, { id: '11-fiches-et-carte-apprenant', title: 'Mes fiches et la carte apprenant', summary: 'La collection de fiches et la carte qui garde la progression, sans compte.', device: 'mobile' });
    r.intro('Chapitre onze : la collection de fiches et la carte apprenant.');
    await page.goto(`${APPRENANT_URL}/e/${slug}`);
    await expect(page.getByTestId('fiche-collection')).toBeVisible();
    await page.waitForTimeout(1200);
    await r.show('Toutes les fiches collectées sont rangées dans « Mes fiches ». Celles des spots pas encore découverts restent masquées.', page.getByTestId('fiche-collection'));
    await r.click(page.getByRole('button', { name: uiFmt('Ouvrir la fiche collectée {{name}}', { name: tx('Accueil sécurité') }) }), 'Une fiche se rouvre à tout moment, même loin du terrain.', {
      waitFor: () => page.getByTestId('fiche-sheet').waitFor(),
    });
    await page.getByTestId('fiche-sheet').getByRole('button', { name: closeSheet }).click();
    await questTitle().scrollIntoViewIfNeeded();
    await r.click(page.getByTestId('learner-chip'), 'En haut à droite, le code de sa carte apprenant.', { waitFor: () => page.getByTestId('learner-card').waitFor() });
    await r.show('Sa progression est liée à cette carte, créée automatiquement à sa première découverte : un code, un QR code, et aucune donnée personnelle. Pas d’email, pas de mot de passe.', page.getByTestId('learner-card'));
    await r.show('Il peut l’enregistrer en image pour la garder, et changer le nom affiché.', page.getByRole('button', { name: ui('Enregistrer ma carte (image)') }));
    await r.show('La carte garde aussi toutes ses fiches, quête par quête.', page.getByTestId('my-fiches'));
    await r.show('Sur un autre téléphone, il scanne sa carte ou saisit son code : il retrouve sa progression, ses fiches et ses résultats.', page.getByText(ui('J\'ai déjà une carte')));
    r.save();
  }
});
