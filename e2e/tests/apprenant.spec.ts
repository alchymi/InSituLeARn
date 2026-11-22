import { test, expect, devices } from '@playwright/test';
import { APPRENANT_URL, EXTERNAL } from './env';
import { MP3_TINY, PDF_TINY, newLearner, newUser, seedExperience, seedQrQuest, seedQuiz } from './helpers';
import { text } from './locales';

test.describe('apprenant (public WebAR app)', () => {
  test('home page renders', async ({ page }) => {
    await page.goto(APPRENANT_URL);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('unknown slug shows a friendly error', async ({ page }) => {
    await page.goto(`${APPRENANT_URL}/e/does-not-exist`);
    await expect(page.getByText('Quête indisponible')).toBeVisible();
    await expect(page.getByText(/n'existe pas ou n'est pas publique/)).toBeVisible();
  });

  test('a slug crafted as a filter injection does not leak drafts', async ({ page }) => {
    const author = await newUser('author');
    const draft = await seedExperience(author, { published: false, title: 'Brouillon secret' });
    const injected = encodeURIComponent(`x" || slug = "${draft.experience.slug}`);
    await page.goto(`${APPRENANT_URL}/e/${injected}`);
    await expect(page.getByText('Quête indisponible')).toBeVisible();
    await expect(page.getByText('Brouillon secret')).toHaveCount(0);
  });

  test('draft experiences are not reachable by slug', async ({ page }) => {
    const author = await newUser('author');
    const draft = await seedExperience(author, { published: false, title: 'Brouillon' });
    await page.goto(`${APPRENANT_URL}/e/${draft.experience.slug}`);
    await expect(page.getByText('Quête indisponible')).toBeVisible();
  });

  test('published experience shows its landing screen and prefetches the AR engine', async ({ page }) => {
    const author = await newUser('author');
    const seeded = await seedExperience(author, { published: true, title: 'Visite de l’atelier' });

    const arEngineRequested = page.waitForRequest((req) => /ArExperience/.test(req.url()));
    await page.goto(`${APPRENANT_URL}/e/${seeded.experience.slug}`);

    await expect(page.getByRole('heading', { name: 'Visite de l’atelier' })).toBeVisible();
    await expect(page.getByText('/ 1')).toBeVisible(); // 0 / 1 targets discovered
    await arEngineRequested; // engine is warmed up before the user taps "start"
    // MindAR's camera <video> has z-index:-2: the AR container must isolate it, or the themed
    // page background hides the camera feed (regression seen during the tutorial capture).
    await expect(page.locator('.ar-container')).toHaveCSS('isolation', 'isolate');
  });

  test('a printed QR link (/s/<spot>) opens the quest on that spot’s sheet, every content type readable', async ({ page }) => {
    const author = await newUser('qr-author');
    const { experience, spot } = await seedQrQuest(author, {
      title: 'Parcours atelier',
      spotName: 'Armoire électrique',
      contents: [
        { type: 'text', title: 'Consigne', body: 'Consigner avant toute intervention.' },
        { type: 'info', title: 'Rappel', body: '<h2>EPI</h2><p>Gants <strong>isolants</strong></p><img src=x onerror="window.__xss=1"><script>window.__xss=1</script>' },
        { type: 'video', title: 'Démonstration', embedUrl: 'https://youtu.be/dQw4w9WgXcQ' },
        { type: 'audio', title: 'Consigne audio', file: { data: MP3_TINY, name: 'consigne.mp3', type: 'audio/mpeg' } },
        { type: 'embed', title: 'Module', embedUrl: 'https://example.org/' },
      ],
    });

    await page.goto(`${APPRENANT_URL}/s/${spot.id}`);
    // Redirected to the quest; the ?spot= parameter is consumed
    await expect(page).toHaveURL(new RegExp(`/e/${experience.slug}$`));
    const sheet = page.getByTestId('spot-sheet');
    await expect(sheet.getByRole('heading', { name: 'Armoire électrique' })).toBeVisible();

    await expect(sheet.getByText('Consigner avant toute intervention.')).toBeVisible();
    await expect(sheet.locator('[data-content-type="info"] strong')).toHaveText('isolants');
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(sheet.locator('[data-content-type="video"] iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    await expect(sheet.locator('[data-content-type="audio"] audio')).toHaveAttribute('src', /consigne_\w+\.mp3$/);
    const embed = sheet.locator('[data-content-type="embed"] iframe');
    await expect(embed).toHaveAttribute('src', 'https://example.org/');
    await expect(embed).toHaveAttribute('sandbox', /allow-scripts/);
    expect(await embed.getAttribute('sandbox')).not.toContain('allow-top-navigation');

    // Close → landing shows the spot as discovered; it can be reopened from the grid
    await sheet.getByRole('button', { name: 'Fermer la fiche' }).click();
    await expect(page.getByRole('heading', { name: 'Parcours atelier' })).toBeVisible();
    await page.getByRole('button', { name: 'Ouvrir la fiche Armoire électrique' }).click();
    await expect(sheet).toBeVisible();
  });

  test('first discovery creates a learner card that restores progress on another device', async ({ page, browser }) => {
    const author = await newUser('card-author');
    const { experience, spot } = await seedQrQuest(author, { title: 'Quête carte', spotName: 'Spot carte' });

    // Device A: discover a spot → a card is created automatically
    await page.goto(`${APPRENANT_URL}/s/${spot.id}`);
    await page.getByTestId('spot-sheet').getByRole('button', { name: 'Fermer la fiche' }).click();
    const chip = page.getByTestId('learner-chip');
    await expect(chip).toHaveText(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    const code = (await chip.textContent())!.trim();

    await chip.click();
    await expect(page.getByTestId('learner-code')).toHaveText(code);
    await page.getByRole('button', { name: 'afficher' }).click();
    const secret = (await page.getByTestId('learner-secret').textContent())!.replace(/-/g, '');

    // Progress is on the server, attached to the card
    const progress = await author.pb.collection('learner_progress').getFullList({ filter: `experience = "${experience.id}"` });
    expect(progress).toHaveLength(1);
    expect(progress[0].discovered).toEqual([spot.id]);

    // Device B: open the card link (what scanning the card's QR does) → same card, same progress
    const deviceB = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true });
    const pageB = await deviceB.newPage();
    await pageB.goto(`${APPRENANT_URL}/carte#c=${code}&s=${secret}`);
    await expect(pageB).toHaveURL(/\/carte$/); // secret removed from the address bar
    await pageB.getByRole('button', { name: 'Utiliser' }).click();
    await expect(pageB.getByTestId('learner-code')).toHaveText(code);
    await pageB.goto(`${APPRENANT_URL}/e/${experience.slug}`);
    await expect(pageB.getByRole('button', { name: 'Ouvrir la fiche Spot carte' })).toBeVisible();

    // Deleting the card removes its server data
    await pageB.goto(`${APPRENANT_URL}/carte`);
    pageB.on('dialog', (d) => d.accept());
    await pageB.getByRole('button', { name: 'Supprimer ma carte' }).click();
    await expect(pageB.getByText('Pas encore de carte')).toBeVisible();
    expect(await author.pb.collection('learner_progress').getFullList({ filter: `experience = "${experience.id}"` })).toHaveLength(0);
    await deviceB.close();
  });

  test('required quiz after a spot: graded by the server, blocks completion until passed, best score kept', async ({ page }) => {
    const author = await newUser('quiz-author');
    const { experience, spot } = await seedQrQuest(author, { title: 'Quête quiz', spotName: 'Armoire' });
    await seedQuiz(author, experience.id, spot.id, undefined, { required: true });

    await page.goto(`${APPRENANT_URL}/s/${spot.id}`);
    const quiz = page.getByTestId('quiz-panel');
    await expect(quiz).toContainText('2 questions');
    await expect(quiz.getByTestId('quiz-requirement')).toHaveText('Obligatoire');
    await quiz.getByRole('button', { name: 'Commencer le quiz' }).click();

    // 1st attempt: q1 right, q2 incomplete
    await quiz.getByRole('radio', { name: 'On consigne' }).click();
    await quiz.getByRole('button', { name: 'Question suivante' }).click();
    await expect(quiz.getByText('Plusieurs réponses possibles')).toBeVisible();
    await quiz.getByRole('checkbox', { name: 'Gants isolants' }).click();
    await quiz.getByRole('button', { name: 'Valider mes réponses' }).click();
    const result = page.getByTestId('quiz-result');
    await expect(result).toContainText('50 %');
    await expect(result).toContainText('il faut 60 % pour valider');
    await expect(result).toContainText('Réponse attendue : Gants isolants, Écran facial');
    await expect(result).toContainText('Toujours consigner d’abord.');

    // The only spot is discovered, but the required quiz is failed → quest not completed yet
    await page.getByTestId('spot-sheet').getByRole('button', { name: 'Fermer la fiche' }).click();
    await expect(page.getByTestId('quiz-summary')).toContainText('Quiz obligatoires : 0 / 1');
    await expect(page.getByText('Complétée')).toHaveCount(0);

    // Retake from the spot tile: everything right
    await page.getByRole('button', { name: 'Ouvrir la fiche Armoire' }).click();
    await expect(page.getByTestId('quiz-best')).toContainText('50 %');
    await quiz.getByRole('button', { name: 'Refaire le quiz' }).click();
    await quiz.getByRole('radio', { name: 'On consigne' }).click();
    await quiz.getByRole('button', { name: 'Question suivante' }).click();
    await quiz.getByRole('checkbox', { name: 'Gants isolants' }).click();
    await quiz.getByRole('checkbox', { name: 'Écran facial' }).click();
    await quiz.getByRole('button', { name: 'Valider mes réponses' }).click();
    await expect(result).toContainText('100 %');
    await expect(result).toContainText('Quiz validé');
    await expect(page.getByTestId('toast')).toContainText('Quête terminée');

    // Landing: quiz badge + summary, quest completed
    await page.getByTestId('spot-sheet').getByRole('button', { name: 'Fermer la fiche' }).click();
    await expect(page.getByTestId('quiz-summary')).toContainText('Quiz obligatoires : 1 / 1');
    await expect(page.getByRole('button', { name: 'Ouvrir la fiche Armoire' })).toContainText('quiz ✓');
    await expect(page.getByText('Complétée')).toBeVisible();

    // Both attempts stored server-side, attached to the learner card
    const attempts = await author.pb.collection('quiz_attempts').getFullList({ filter: `experience = "${experience.id}"`, sort: 'created' });
    expect(attempts.map((a) => a.percent)).toEqual([50, 100]);
    expect(attempts[0].learnerCode).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  });

  test('a spot hands out an info sheet: collected on discovery, kept in "Mes fiches", on the card too', async ({ page }) => {
    const author = await newUser('fiche-author');
    const { experience, spot } = await seedQrQuest(author, {
      title: 'Quête fiches', spotName: 'Armoire électrique',
      contents: [
        { type: 'text', title: 'Consigne', body: 'Consigner avant intervention.' },
        { type: 'document', title: 'Procédure de consignation', placement: 'fiche', document: { data: PDF_TINY, name: 'procedure.pdf', type: 'application/pdf' } },
        { type: 'document', placement: 'fiche', embedUrl: 'https://example.org/docs/schema-electrique.xlsx' },
        { type: 'text', title: 'À retenir', body: 'Toujours vérifier l’absence de tension.', placement: 'fiche' },
      ],
    });
    // A second spot with a fiche, not discovered yet
    const other = await author.pb.collection('targets').create({ experience: experience.id, name: 'Spot secret', kind: 'qr', order: 1, isActive: true });
    await author.pb.collection('ar_contents').create({ experience: experience.id, target: other.id, type: 'text', body: 'Secret', isVisible: true, placement: 'fiche' });

    // Scanning the spot → toast + its sheet, with the collected fiche after the spot contents
    await page.goto(`${APPRENANT_URL}/s/${spot.id}`);
    await expect(page.getByTestId('toast')).toContainText('Fiche collectée');
    const sheet = page.getByTestId('spot-sheet');
    await expect(sheet.getByText('Consigner avant intervention.')).toBeVisible();
    const fiche = sheet.getByTestId('spot-fiche');
    await expect(fiche.getByTestId('document-item')).toHaveCount(2);
    const pdf = fiche.getByTestId('document-item').filter({ hasText: 'Procédure de consignation' });
    await expect(pdf).toContainText('PDF');
    await expect(pdf.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', /\/api\/files\/\w+\/\w+\/procedure_\w{10}\.pdf$/);
    await expect(pdf.getByRole('link', { name: /Télécharger/ })).toHaveAttribute('href', /download=1/);
    const link = fiche.getByTestId('document-item').filter({ hasText: 'schema-electrique.xlsx' });
    await expect(link).toContainText('Tableur');
    await expect(link.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', 'https://example.org/docs/schema-electrique.xlsx');
    await expect(link.getByRole('link', { name: /Télécharger/ })).toHaveCount(0);

    // Landing: the collection
    await sheet.getByRole('button', { name: 'Fermer la fiche' }).click();
    const collection = page.getByTestId('fiche-collection');
    await expect(collection).toContainText('1 / 2 collectée');
    await expect(collection.getByLabel('Fiche à découvrir')).toHaveCount(1);
    await expect(collection).not.toContainText('Spot secret');
    await collection.getByRole('button', { name: 'Ouvrir la fiche collectée Armoire électrique' }).click();
    const ficheSheet = page.getByTestId('fiche-sheet');
    await expect(ficheSheet).toContainText('Fiche collectée');
    await expect(ficheSheet.getByText('Toujours vérifier l’absence de tension.')).toBeVisible();
    await expect(ficheSheet.getByText('Consigner avant intervention.')).toHaveCount(0); // spot content, not part of the fiche
    await ficheSheet.getByRole('button', { name: 'Fermer la fiche' }).click();

    // The card keeps the collection across quests (server progress) and reopens the fiche
    await expect.poll(async () => (await author.pb.collection('learner_progress').getFullList({ filter: `experience = "${experience.id}"` })).length).toBe(1);
    await page.goto(`${APPRENANT_URL}/carte`);
    const mine = page.getByTestId('my-fiches');
    await expect(mine).toContainText('Quête fiches');
    await mine.getByRole('link', { name: /Armoire électrique/ }).click();
    await expect(page.getByTestId('fiche-sheet')).toContainText('Procédure de consignation');

    // A fiche not collected yet cannot be opened by link
    await page.goto(`${APPRENANT_URL}/e/${experience.slug}?fiche=${other.id}`);
    await expect(page.getByTestId('toast')).toContainText('pas encore collectée');
    await expect(page.getByTestId('fiche-sheet')).toHaveCount(0);
  });

  test('an optional quiz is a bonus: the quest completes without it', async ({ page }) => {
    const author = await newUser('bonus-author');
    const { experience, spot } = await seedQrQuest(author, { title: 'Quête bonus', spotName: 'Atelier' });
    await seedQuiz(author, experience.id, spot.id);

    await page.goto(`${APPRENANT_URL}/s/${spot.id}`);
    await expect(page.getByTestId('quiz-panel').getByTestId('quiz-requirement')).toHaveText('Facultatif');
    await page.getByTestId('spot-sheet').getByRole('button', { name: 'Fermer la fiche' }).click();

    await expect(page.getByText('Complétée')).toBeVisible();
    await expect(page.getByTestId('quiz-summary')).toContainText('Quiz bonus : 0 / 1');
    await expect(page.getByTestId('slot-quiz')).toHaveText('bonus');
  });

  test('the quest template and branding restyle the learner screens', async ({ page }) => {
    const author = await newUser('brand-author');
    const light = await seedQrQuest(author, {
      title: 'Quête claire',
      experience: { theme: 'clair', brandColor: '#E11D48', brandName: 'Atelier Formation Nord' },
    });
    // Discover the spot (via its QR link) so its tile shows on the landing screen
    await page.goto(`${APPRENANT_URL}/s/${light.spot.id}`);
    await page.getByTestId('spot-sheet').getByRole('button', { name: 'Fermer la fiche' }).click();
    const root = page.getByTestId('quest-root');
    await expect(root).toHaveAttribute('data-theme', 'clair');
    await expect(page.getByTestId('quest-brand')).toContainText('Atelier Formation Nord');
    // Light background, dark title, brand-coloured CTA with readable (white) text
    await expect(root).toHaveCSS('background-color', 'rgb(248, 250, 252)');
    await expect(page.getByRole('heading', { name: 'Quête claire' })).toHaveCSS('color', 'rgb(15, 23, 42)');
    const cta = page.getByRole('button', { name: 'Scanner' });
    await expect(cta).toHaveCSS('background-color', 'rgb(225, 29, 72)');
    await expect(cta).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page).toHaveTitle('Quête claire');
    // Text drawn over a photo / dark gradient keeps the dark palette (.theme-dark) even in a light theme
    await expect(page.getByRole('button', { name: 'Ouvrir la fiche Spot QR' }).getByText('Spot QR')).toHaveCSS('color', 'rgb(255, 255, 255)');

    // "Atelier": safety-yellow accent → dark text on the button for contrast
    const amber = await seedQrQuest(author, { title: 'Quête atelier', experience: { theme: 'atelier' } });
    await page.goto(`${APPRENANT_URL}/e/${amber.experience.slug}`);
    await expect(page.getByRole('button', { name: 'Scanner' })).toHaveCSS('background-color', 'rgb(245, 158, 11)');
    await expect(page.getByRole('button', { name: 'Scanner' })).toHaveCSS('color', 'rgb(11, 11, 15)');

    // "LIST": white, flat, PT Sans body + Bebas Neue title, #111827 actions
    const list = await seedQrQuest(author, { title: 'Quête LIST', experience: { theme: 'list' } });
    await page.goto(`${APPRENANT_URL}/e/${list.experience.slug}`);
    const listRoot = page.getByTestId('quest-root');
    await expect(listRoot).toHaveAttribute('data-theme', 'list');
    await expect(listRoot).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(listRoot).toHaveCSS('font-family', /PT Sans/);
    const listTitle = page.getByRole('heading', { name: 'Quête LIST' });
    await expect(listTitle).toHaveCSS('font-family', /Bebas Neue/);
    await expect(listTitle).toHaveCSS('font-weight', '400');
    await expect(listTitle).toHaveCSS('color', 'rgb(0, 0, 0)');
    await expect(page.getByRole('button', { name: 'Scanner' })).toHaveCSS('background-color', 'rgb(17, 24, 39)');
    await expect(page.getByRole('button', { name: 'Scanner' })).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page.locator('link[data-theme-fonts="list"]')).toHaveAttribute('href', /Bebas\+Neue.*PT\+Sans|PT\+Sans.*Bebas\+Neue/);

    // Unknown template id → default theme, no crash
    const unknown = await seedQrQuest(author, { title: 'Quête future', experience: { theme: 'pas-encore-livre' } });
    await page.goto(`${APPRENANT_URL}/e/${unknown.experience.slug}`);
    await expect(page.getByTestId('quest-root')).toHaveAttribute('data-theme', 'nuit');
  });

  test('a card can be typed in by hand', async ({ page }) => {
    const learner = await newLearner();
    await page.goto(`${APPRENANT_URL}/carte`);
    await page.getByRole('button', { name: 'Saisir le code' }).click();
    await page.getByLabel('Code (8 caractères)').fill(learner.code.toLowerCase().replace('-', ' '));
    await page.getByLabel('Clé (16 caractères)').fill(learner.secret.match(/.{4}/g)!.join('-'));
    await page.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByTestId('learner-code')).toHaveText(learner.code);
  });

  test('an unknown QR spot shows a clear message', async ({ page }) => {
    await page.goto(`${APPRENANT_URL}/s/zzzzzzzzzzzzzzz`);
    await expect(page.getByText('QR code inconnu')).toBeVisible();
  });

  test('a QR spot of a draft quest is not reachable', async ({ page }) => {
    const author = await newUser('qr-draft');
    const { spot } = await seedQrQuest(author, { published: false });
    await page.goto(`${APPRENANT_URL}/s/${spot.id}`);
    await expect(page.getByText('QR code inconnu')).toBeVisible();
  });

  test('rich HTML from the editor is sanitized before rendering', async ({ page }) => {
    test.skip(EXTERNAL, 'imports source modules — only possible against the Vite dev server');
    await page.goto(APPRENANT_URL);
    // Vite dev serves source modules, so we can exercise the real sanitizer in a real browser.
    const out = await page.evaluate(async () => {
      const modulePath = '/src/lib/sanitize.ts'; // resolved by the Vite dev server, not by tsc
      const mod = await import(modulePath);
      return mod.sanitizeRichHtml(
        '<h2 onclick="alert(1)">Titre</h2>' +
          '<p>ok <strong>gras</strong> <a href="javascript:alert(1)">x</a> <a href="https://example.org">lien</a></p>' +
          '<img src=x onerror="alert(1)"><script>alert(1)</script><iframe src="https://evil"></iframe>' +
          '<ol><li data-list="bullet"><span class="ql-ui" contenteditable="false"></span>item</li></ol>' +
          '<p style="background:url(https://tracker)">styled</p>'
      );
    });
    expect(out).toContain('<h2>Titre</h2>');
    expect(out).toContain('<strong>gras</strong>');
    expect(out).toContain('href="https://example.org"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('data-list="bullet"');
    expect(out).not.toMatch(/onclick|onerror|javascript:|<script|<iframe|<img|style=/i);
  });

  test('video links are turned into embeddable players', async ({ page }) => {
    test.skip(EXTERNAL, 'imports source modules — only possible against the Vite dev server');
    await page.goto(APPRENANT_URL);
    const results = await page.evaluate(async () => {
      const modulePath = '/src/lib/media.ts';
      const { parseVideoUrl } = await import(modulePath);
      const urls = [
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42',
        'https://youtu.be/dQw4w9WgXcQ',
        'https://www.youtube.com/shorts/dQw4w9WgXcQ',
        'https://vimeo.com/76979871',
        'https://www.dailymotion.com/video/x7tgad0',
        'https://framatube.org/w/9c9de5e8-0a1e-484a-b099-e80766180a6d',
        'https://cdn.example.org/clip.mp4?token=1',
        'https://h5p.example.org/embed/12',
        'javascript:alert(1)',
      ];
      return urls.map((u) => parseVideoUrl(u));
    });
    expect(results[0]).toEqual({ kind: 'iframe', provider: 'YouTube', src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0&start=42' });
    expect(results[1]?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0');
    expect(results[2]?.src).toContain('/embed/dQw4w9WgXcQ');
    expect(results[3]).toMatchObject({ provider: 'Vimeo', src: 'https://player.vimeo.com/video/76979871?playsinline=1' });
    expect(results[4]).toMatchObject({ provider: 'Dailymotion', src: 'https://www.dailymotion.com/embed/video/x7tgad0' });
    expect(results[5]).toMatchObject({ provider: 'PeerTube', src: 'https://framatube.org/videos/embed/9c9de5e8-0a1e-484a-b099-e80766180a6d' });
    expect(results[6]).toEqual({ kind: 'file', src: 'https://cdn.example.org/clip.mp4?token=1' });
    expect(results[7]).toMatchObject({ kind: 'iframe', provider: 'Embed' });
    expect(results[8]).toBeNull();
  });

  test('the learner app follows the browser language, ?lang= and its language picker (FR / DE / EN)', async ({ browser }) => {
    const author = await newUser('i18n');
    const { experience } = await seedExperience(author, { published: true, title: 'Quest' });
    const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'de-DE', ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const scan = (lang: 'fr' | 'de' | 'en') => page.getByRole('button', { name: text('apprenant', lang, 'quest.scan'), exact: true });

    await page.goto(`${APPRENANT_URL}/e/${experience.slug}`);
    await expect(scan('de')).toBeVisible(); // German browser
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');

    await page.goto(`${APPRENANT_URL}/e/${experience.slug}?lang=en`);
    await expect(scan('en')).toBeVisible(); // link with ?lang= (not remembered)

    await page.getByTestId('language-select').selectOption('fr');
    await expect(scan('fr')).toBeVisible();
    await page.goto(`${APPRENANT_URL}/e/${experience.slug}`);
    await expect(scan('fr')).toBeVisible(); // the picker's choice is remembered, over the browser language
    await context.close();
  });
});
