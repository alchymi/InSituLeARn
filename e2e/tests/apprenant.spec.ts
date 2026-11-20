import { test, expect } from '@playwright/test';
import { APPRENANT_URL, EXTERNAL } from './env';
import { MP3_TINY, newUser, seedExperience, seedQrQuest } from './helpers';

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
});
