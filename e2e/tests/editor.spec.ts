import { test, expect } from '@playwright/test';
import { APPRENANT_URL, EDITOR_URL } from './env';
import { PDF_TINY, PNG_1x1, loginEditor, newLearner, newUser, seedExperience, seedQrQuest, uid } from './helpers';
import { text } from './locales';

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

  test('add documents to the spot\'s collectible info sheet (fiche)', async ({ page }) => {
    const user = await newUser('fiche-editor');
    const seeded = await seedExperience(user, { published: false });
    await loginEditor(page, user);
    await page.goto(`${EDITOR_URL}/quests/${seeded.experience.id}/targets/${seeded.target.id}`);

    const section = page.getByTestId('fiche-section');
    await section.getByRole('button', { name: 'Ajouter à la fiche' }).click();
    await section.getByLabel('Type').selectOption('document');
    await section.getByLabel('Titre (optionnel)').fill('Fiche technique');
    await section.getByLabel(/Fichier \(PDF, Word/).setInputFiles({ name: 'fiche-technique.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK\u0003\u0004 fake docx') });
    await section.getByRole('button', { name: 'Ajouter', exact: true }).click();
    const row = section.getByTestId('content-row').filter({ hasText: 'Fiche technique' });
    await expect(row).toContainText('document');
    await expect(row).toContainText('fiche_technique.docx'); // PocketBase normalizes the stored file name

    // Link instead of a file
    await section.getByRole('button', { name: 'Ajouter à la fiche' }).click();
    await section.getByLabel('Type').selectOption('document');
    await section.getByRole('radio', { name: 'Lien' }).click();
    await section.getByLabel('Lien du document').fill('https://intranet.example.org/notice.pdf');
    await section.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(section.getByTestId('content-row').filter({ hasText: 'notice.pdf' })).toBeVisible();

    const items = await user.pb.collection('ar_contents').getFullList({ filter: `target = "${seeded.target.id}" && placement = "fiche"`, sort: 'created' });
    expect(items.map((c) => [c.type, !!c.document, c.embedUrl])).toEqual([['document', true, ''], ['document', false, 'https://intranet.example.org/notice.pdf']]);
    // The AR contents list is unchanged (fiche items never go into the AR scene)
    await expect(page.getByTestId('content-row')).toHaveCount(3);
    await expect(section.getByTestId('content-row')).toHaveCount(2);
  });

  test('create a QR spot, get its stable QR code, print the sheet', async ({ page }) => {
    const user = await newUser('qr-editor');
    const seeded = await seedExperience(user, { published: false, title: 'Visite usine' });
    await loginEditor(page, user);
    await page.goto(`${EDITOR_URL}/quests/${seeded.experience.id}`);

    // Quest QR (stable /q/<id> URL, independent of the slug)
    await expect(page.getByTestId('qr-code').first()).toHaveAttribute('data-value', `${APPRENANT_URL}/q/${seeded.experience.id}`);

    await page.getByRole('button', { name: 'Ajouter un spot' }).click();
    await page.getByRole('radio', { name: 'QR code' }).click();
    await page.getByLabel('Nom du spot').fill('Quai de chargement');
    await page.getByRole('button', { name: 'Ajouter le spot' }).click();

    const card = page.getByTestId('spot-card').filter({ hasText: 'Quai de chargement' });
    await expect(card).toContainText('QR');
    await expect(card.getByTestId('qr-code')).toHaveAttribute('data-value', new RegExp(`^${APPRENANT_URL}/s/[a-z0-9]{15}$`));

    // Spot page: QR spots have no 3D layout view
    await card.click();
    await expect(page.getByRole('heading', { name: 'Contenus du spot' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Visuel' })).toHaveCount(0);

    // Printable sheet: quest card + one card per QR spot
    await page.goto(`${EDITOR_URL}/quests/${seeded.experience.id}/print`);
    await expect(page.getByTestId('print-card')).toHaveCount(2);
    await expect(page.getByTestId('print-card').nth(1)).toContainText('Quai de chargement');
  });

  test('a QR-only quest publishes without AR compilation', async ({ page }) => {
    const user = await newUser('qr-publisher');
    const { experience, spot } = await seedQrQuest(user, { published: false, title: 'Quête sans AR' });
    await loginEditor(page, user);
    await page.goto(`${EDITOR_URL}/quests/${experience.id}`);
    await page.getByTestId('publish-toggle').click();
    await expect(page.getByTestId('publish-toggle')).toHaveText('Dépublier');

    const published = await user.pb.collection('experiences').getOne(experience.id);
    expect(published.status).toBe('published');
    expect(published.compiledTargets).toBe('');
    expect(published.compiledTargetIds).toEqual([]);
    expect(spot.kind).toBe('qr');
  });

  test('warns when AR spots changed since publication', async ({ page }) => {
    const user = await newUser('stale-editor');
    // Published, but without a recorded compilation order (older publication)
    const seeded = await seedExperience(user, { published: true });
    await loginEditor(page, user);
    await page.goto(`${EDITOR_URL}/quests/${seeded.experience.id}`);
    await expect(page.getByTestId('ar-stale')).toContainText('republie');
  });

  test('author a quiz on a spot, then read the results', async ({ page }) => {
    const user = await newUser('quiz-editor');
    const { experience, spot } = await seedQrQuest(user, { title: 'Quête résultats', spotName: 'Poste 1' });
    await loginEditor(page, user);
    await page.goto(`${EDITOR_URL}/quests/${experience.id}/targets/${spot.id}`);

    await page.getByRole('button', { name: 'Ajouter un quiz à ce spot' }).click();
    const editor = page.getByTestId('quiz-editor');
    await editor.getByLabel('Titre du quiz').fill('Contrôle poste 1');
    await editor.getByLabel('Énoncé de la question 1').fill('Couleur du bouton d’arrêt ?');
    await editor.getByLabel('Réponse 1 de la question 1').fill('Rouge');
    // Only one answer filled in → validation error
    await editor.getByRole('button', { name: 'Enregistrer le quiz' }).click();
    await expect(editor.getByRole('alert')).toContainText('il faut au moins 2 réponses');
    await editor.getByLabel('Réponse 2 de la question 1').fill('Vert');
    await editor.getByLabel('Obligatoire pour terminer la quête').check();
    await editor.getByRole('button', { name: 'Enregistrer le quiz' }).click();
    await expect(editor.getByRole('button', { name: 'Enregistré ✓' })).toBeVisible();

    const [saved] = await user.pb.collection('quizzes').getFullList({ filter: `target = "${spot.id}"` });
    expect(saved.questions[0].choices.map((c: { text: string; correct: boolean }) => [c.text, c.correct])).toEqual([['Rouge', true], ['Vert', false]]);
    expect(saved.required).toBe(true);

    // A learner answers through the public route
    const learner = await newLearner();
    await learner.pb.send(`/api/insitu/quizzes/${saved.id}/attempts`, { method: 'POST', body: { answers: { [saved.questions[0].id]: [saved.questions[0].choices[0].id] } } });

    await page.goto(`${EDITOR_URL}/quests/${experience.id}/results`);
    await expect(page.getByTestId('stat-attempts')).toHaveText('1');
    await expect(page.getByTestId('learners-table')).toContainText(learner.code);
    await expect(page.getByTestId('quiz-stats')).toContainText('réussite 100 %');
    await expect(page.getByTestId('quiz-stats')).toContainText('obligatoire');
    // Quiz passed but the spot was never discovered → quest not completed
    await expect(page.getByTestId('learner-complete')).toHaveText('non');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV tentatives' }).click();
    expect((await download).suggestedFilename()).toMatch(/tentatives\.csv$/);
  });

  test('choose a learner template and brand colour with live preview', async ({ page }) => {
    const user = await newUser('brand-editor');
    const { experience } = await seedQrQuest(user, { published: false, title: 'Quête marquée' });
    await loginEditor(page, user);
    await page.goto(`${EDITOR_URL}/quests/${experience.id}`);

    const card = page.getByTestId('appearance-card');
    const preview = card.getByTestId('theme-preview');
    await expect(preview).toHaveAttribute('data-accent', '#3B82F6'); // default "Nuit"

    await card.getByRole('radio', { name: 'LIST' }).click();
    await expect(preview).toHaveAttribute('data-accent', '#111827');
    await expect(preview.getByTestId('preview-title')).toHaveCSS('font-family', /Bebas Neue/);
    await card.getByRole('radio', { name: 'Atelier' }).click();
    await expect(preview).toHaveAttribute('data-accent', '#F59E0B');
    await card.getByLabel('Couleur de marque').fill('#E11D48');
    await expect(preview).toHaveAttribute('data-accent', '#E11D48');
    await card.getByLabel('Nom de l\'organisation').fill('Atelier Formation Nord');
    await card.getByLabel('Nom de l\'organisation').blur();

    await expect.poll(async () => {
      const q = await user.pb.collection('experiences').getOne(experience.id);
      return [q.theme, q.brandColor, q.brandName];
    }).toEqual(['atelier', '#E11D48', 'Atelier Formation Nord']);
  });

  test('médiathèque: import files, list the files of my quests, reuse one in a content', async ({ page }) => {
    const user = await newUser('media-lib');
    const { experience, spot } = await seedQrQuest(user, {
      published: false, title: 'Quête médias', spotName: 'Atelier',
      contents: [
        { type: 'image', title: 'Schéma de la machine', file: { data: PNG_1x1, name: 'schema.png', type: 'image/png' } },
        { type: 'document', title: 'Notice', placement: 'fiche', document: { data: PDF_TINY, name: 'notice.pdf', type: 'application/pdf' } },
      ],
    });
    await loginEditor(page, user);
    await page.getByRole('link', { name: 'Médias', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Médiathèque' })).toBeVisible();

    // Files already used in my quests are listed, with where they are used
    const cards = page.getByTestId('media-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: 'Notice' })).toContainText('Quête médias › Atelier');
    await page.getByRole('button', { name: /^Documents · 1/ }).click();
    await expect(cards).toHaveCount(1);
    await page.getByRole('button', { name: /^Tous/ }).click();

    // Import into my library
    await page.getByLabel('Importer des fichiers').setInputFiles({ name: 'logo-labo.png', mimeType: 'image/png', buffer: PNG_1x1 });
    await expect(cards).toHaveCount(3);
    await page.getByRole('radio', { name: 'Ma bibliothèque' }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('logo-labo');

    // Reuse it in a new image content (copied into the content)
    await page.goto(`${EDITOR_URL}/quests/${experience.id}/targets/${spot.id}`);
    await page.getByRole('button', { name: 'Ajouter un contenu' }).click();
    await page.getByLabel('Type').selectOption('image');
    await page.getByLabel('Titre (optionnel)').fill('Logo du labo');
    await page.getByRole('button', { name: 'Choisir dans la médiathèque' }).click();
    const picker = page.getByTestId('media-picker');
    await expect(picker.getByRole('button', { name: /^Utiliser/ })).toHaveCount(2); // images only: library + schema
    await picker.getByRole('button', { name: 'Utiliser logo-labo' }).click();
    await expect(picker).toHaveCount(0);
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByTestId('content-row').filter({ hasText: 'Logo du labo' })).toBeVisible();
    const [created] = await user.pb.collection('ar_contents').getFullList({ filter: `title = "Logo du labo"` });
    expect(created.media).toMatch(/^logo_labo_\w{10}\.png$/);
  });

  test('paramètres: profile, defaults applied to new quests, password change', async ({ page }) => {
    const user = await newUser('settings');
    await loginEditor(page, user);
    await page.getByRole('link', { name: 'Paramètres' }).click();

    const profile = page.getByTestId('settings-profile');
    await profile.getByLabel('Nom affiché').fill('Claire Formatrice');
    await profile.getByRole('button', { name: 'Enregistrer le profil' }).click();
    await expect(profile.getByRole('status')).toHaveText('Profil enregistré.');
    await expect(page.locator('aside')).toContainText('Claire Formatrice');

    const defaults = page.getByTestId('settings-defaults');
    await defaults.getByLabel('Modèle apprenant').selectOption('list');
    await defaults.getByLabel('Nom de l’organisation').fill('Labo Démo');
    await defaults.getByLabel(/^Logo/).setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG_1x1 });
    await defaults.getByRole('button', { name: 'Enregistrer les valeurs par défaut' }).click();
    await expect(defaults.getByRole('status')).toContainText('prochaines quêtes');

    // A new quest picks up the defaults (logo copied)
    await page.getByRole('link', { name: 'Mes quêtes' }).click();
    await page.getByRole('button', { name: 'Nouvelle quête' }).click();
    await page.getByLabel('Titre de la quête').fill('Quête avec défauts');
    await page.getByLabel('Titre de la quête').press('Enter');
    await expect(page).toHaveURL(/\/quests\/[a-z0-9]+$/);
    const questId = page.url().split('/').pop()!;
    const quest = await user.pb.collection('experiences').getOne(questId);
    expect([quest.theme, quest.brandName, !!quest.logo]).toEqual(['list', 'Labo Démo', true]);

    // Password change: wrong current password refused, then OK, then usable to sign in
    await page.getByRole('link', { name: 'Paramètres' }).click();
    const pwd = page.getByTestId('settings-password');
    await pwd.getByLabel('Mot de passe actuel').fill('pas-le-bon-mdp');
    await pwd.getByLabel('Nouveau mot de passe').fill('nouveau-mdp-456');
    await pwd.getByLabel('Confirmation').fill('nouveau-mdp-456');
    await pwd.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await expect(pwd.getByRole('alert')).toHaveText('Mot de passe actuel incorrect.');
    await pwd.getByLabel('Mot de passe actuel').fill(user.password);
    await pwd.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await expect(pwd.getByRole('status')).toHaveText('Mot de passe modifié.');
    await expect(page.getByTestId('settings-linked')).toContainText('Aucun compte SSO lié');

    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await loginEditor(page, { ...user, password: 'nouveau-mdp-456' });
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

  test('the interface language (FR / DE / EN) is saved on the account and follows the editor to another browser', async ({ page, browser }) => {
    const user = await newUser('lang');
    // The login page has its own picker
    await page.goto(`${EDITOR_URL}/login`);
    await page.getByTestId('language-select').selectOption('en');
    await expect(page.getByRole('heading', { name: text('editor', 'en', 'auth.loginTitle') })).toBeVisible();
    await page.getByTestId('language-select').selectOption('fr');
    await loginEditor(page, user);

    await page.getByTestId('language-select').selectOption('de');
    await expect(page.getByRole('heading', { name: text('editor', 'de', 'common.myQuests') })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect.poll(async () => (await user.pb.collection('users').getOne(user.id)).language).toBe('de');

    // Another browser, in French: the account's language wins once signed in
    const other = await browser.newContext({ locale: 'fr-FR' });
    const page2 = await other.newPage();
    await page2.goto(`${EDITOR_URL}/login`);
    await page2.getByLabel('Email').fill(user.email);
    await page2.getByLabel('Mot de passe').fill(user.password);
    await page2.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page2.getByRole('heading', { name: text('editor', 'de', 'common.myQuests') })).toBeVisible();
    await other.close();
  });
});
