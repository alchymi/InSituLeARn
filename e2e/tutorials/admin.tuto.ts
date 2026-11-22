/**
 * Tutorials — chapters 12 to 15: results, media library, account settings, administration
 * and single sign-on (PocketBase dashboard). A few extra learners are seeded for the results.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import PocketBase from 'pocketbase';
import { EDITOR_URL, PB_ADMIN, PB_URL } from '../tests/env';
import { configureOidc, newLearner, pbAdmin } from '../tests/helpers';
import { Recorder, STATE_FILE, asset } from './recorder';
import { LANG, escapeRe, tx, ui, uiFmt } from './lang';

const LEARNERS: Array<{ name: string; spots: string[]; answers: 'right' | 'half' | 'wrong' }> = [
  { name: 'Lynx attentif', spots: ['Accueil sécurité', 'Microscope électronique', 'Salle blanche', 'Hotte chimique'], answers: 'right' },
  { name: 'Hibou studieux', spots: ['Accueil sécurité', 'Microscope électronique', 'Hotte chimique'], answers: 'half' },
  { name: 'Loutre curieuse', spots: ['Accueil sécurité', 'Salle blanche'], answers: 'right' },
  { name: 'Renard pressé', spots: ['Accueil sécurité'], answers: 'wrong' },
];

async function login(page: Page, email: string, password: string) {
  await page.goto(`${EDITOR_URL}/login`);
  await page.getByLabel(ui('Email')).fill(email);
  await page.getByLabel(ui('Mot de passe')).fill(password);
  await page.getByRole('button', { name: ui('Se connecter') }).click();
  await expect(page.getByRole('heading', { name: ui('Mes quêtes') })).toBeVisible();
}

test('tutorials · admin (chapters 12-15)', async ({ page }) => {
  const state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const { questId, spots, account } = state as { questId: string; spots: Record<string, string>; account: { email: string; password: string } };
  const api = new PocketBase(PB_URL);
  api.autoCancellation(false);
  await api.collection('users').authWithPassword(account.email, account.password);

  // Seed a few learners (cards, progress, quiz attempts graded by the server)
  const quizzes = await api.collection('quizzes').getFullList({ filter: `experience = "${questId}"` });
  for (const l of LEARNERS) {
    const learner = await newLearner();
    const name = tx(l.name);
    await learner.pb.collection('learners').update(learner.id, { displayName: name });
    await learner.pb.collection('learner_progress').create({
      learner: learner.id, experience: questId, discovered: l.spots.map((s) => spots[tx(s)]), learnerCode: learner.code, learnerName: name,
    });
    for (const quiz of quizzes.filter((qz) => l.spots.some((s) => spots[tx(s)] === qz.target))) {
      const answers: Record<string, string[]> = {};
      (quiz.questions as Array<{ id: string; choices: Array<{ id: string; correct: boolean }> }>).forEach((question, i) => {
        const right = question.choices.filter((c) => c.correct).map((c) => c.id);
        const wrong = question.choices.filter((c) => !c.correct).slice(0, 1).map((c) => c.id);
        answers[question.id] = l.answers === 'right' || (l.answers === 'half' && i === 0) ? right : wrong;
      });
      await learner.pb.send(`/api/insitu/quizzes/${quiz.id}/attempts`, { method: 'POST', body: { answers } });
    }
  }

  await login(page, account.email, account.password);

  // ── 12 · Suivre les résultats ───────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '12-suivre-les-resultats', title: 'Suivre les résultats', summary: 'Apprenants, parcours terminés, scores des quiz et exports CSV.', device: 'desktop' });
    r.intro('Chapitre douze : suivre les résultats de tes apprenants.');
    await page.goto(`${EDITOR_URL}/quests/${questId}`);
    await r.click(page.getByRole('link', { name: ui('Résultats') }), 'Depuis la page de la quête, clique sur « Résultats ».', { waitFor: () => page.getByTestId('learners-table').waitFor() });
    await r.show('En haut, l’essentiel : le nombre d’apprenants, de parcours terminés et de tentatives de quiz.', page.getByTestId('stat-attempts'));
    await r.show('Chaque apprenant apparaît avec le code de sa carte et son pseudonyme : aucune donnée personnelle. Tu vois ses spots découverts, son meilleur score à chaque quiz et s’il a terminé le parcours.', page.getByTestId('learners-table'));
    await r.show('Pour chaque quiz : la moyenne, le taux de réussite, et le pourcentage de bonnes réponses question par question, pour repérer ce qui pose problème.', page.getByTestId('quiz-stats').first());
    await r.show('Et tout s’exporte en CSV, prêt à ouvrir dans Excel.', page.getByRole('button', { name: /CSV/ }).first());
    r.save();
  }

  // ── 13 · La médiathèque ─────────────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '13-la-mediatheque', title: 'La médiathèque', summary: 'Retrouver, importer et réutiliser ses fichiers.', device: 'desktop' });
    r.intro('Chapitre treize : la médiathèque, pour retrouver et réutiliser tes fichiers.');
    await r.click(page.getByRole('link', { name: ui('Médias'), exact: true }), 'Dans le menu, ouvre « Médias ».', { waitFor: () => page.getByTestId('media-card').first().waitFor(), settle: 1200 });
    await r.show('La médiathèque réunit tous les fichiers de tes quêtes : images, vidéos, sons, modèles 3D et documents, avec l’endroit où chacun est utilisé.', page.getByTestId('media-card').first());
    await r.click(page.getByRole('button', { name: new RegExp(`^${escapeRe(ui('Documents'))} ·`) }), 'Filtre par type de fichier…', { settle: 500 });
    await r.show('… ou cherche par nom, par quête ou par spot.', page.getByLabel(ui('Rechercher un média')));
    await page.getByRole('button', { name: new RegExp(`^${escapeRe(ui('Tous'))} ·`) }).click();
    await r.upload(page.getByRole('button', { name: ui('Importer des fichiers') }), page.getByLabel(ui('Importer des fichiers')), ['classes-iso.png', 'fiche-technique-meb.pdf'],
      'Importe aussi tes propres fichiers pour les garder sous la main. Ta bibliothèque reste privée.', { waitFor: () => page.getByTestId('media-card').filter({ hasText: tx('bibliothèque') }).first().waitFor() });
    await r.click(page.getByRole('radio', { name: ui('Ma bibliothèque') }), 'Ils apparaissent dans « Ma bibliothèque », où tu peux les renommer ou les supprimer.', { settle: 500 });
    await page.goto(`${EDITOR_URL}/quests/${questId}/targets/${spots[tx('Hotte chimique')]}`);
    const section = page.locator('section').filter({ has: page.getByRole('heading', { name: ui('Contenus du spot') }) });
    await section.getByRole('button', { name: ui('Ajouter un contenu') }).click();
    await section.getByLabel(ui('Type')).selectOption('image');
    await r.click(section.getByRole('button', { name: ui('Choisir dans la médiathèque') }), 'Dans le formulaire d’un contenu, « Choisir dans la médiathèque » réutilise un fichier existant, sans le chercher sur ton ordinateur.', {
      waitFor: () => page.getByTestId('media-picker').waitFor(), settle: 1200,
    });
    await r.click(page.getByTestId('media-picker').getByRole('button', { name: new RegExp(`^${escapeRe(uiFmt('Utiliser {{title}}', { title: tx('classes-iso.png').replace(/\.png$/, '') }))}`) }), 'Choisis le fichier : il est copié dans le contenu. Le supprimer plus tard de la médiathèque ne cassera jamais ta quête.', {
      waitFor: () => expect(page.getByTestId('media-picker')).toHaveCount(0),
    });
    await section.getByRole('button', { name: ui('Annuler') }).click();
    r.save();
  }

  // ── 14 · Paramètres du compte ───────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '14-parametres-du-compte', title: 'Les paramètres du compte', summary: 'Profil, identité par défaut des nouvelles quêtes, mot de passe et SSO.', device: 'desktop' });
    r.intro('Chapitre quatorze : les paramètres de ton compte.');
    await r.click(page.getByRole('link', { name: ui('Paramètres'), exact: true }), 'Dans le menu, ouvre « Paramètres ».', { waitFor: () => page.getByTestId('settings-profile').waitFor() });
    await r.show('Ton profil : ton nom affiché et ton avatar.', page.getByTestId('settings-profile'));
    const defaults = page.getByTestId('settings-defaults');
    await r.show('L’identité par défaut : le modèle, la couleur, le nom et le logo appliqués automatiquement à chaque nouvelle quête. Pratique si tu crées souvent des parcours pour la même organisation.', defaults);
    await r.act(defaults.getByLabel(ui('Modèle apprenant')), 'Choisis par exemple le modèle LIST…', () => defaults.getByLabel(ui('Modèle apprenant')).selectOption('list'));
    await r.fill(defaults.getByLabel(ui('Nom de l’organisation')), 'LIST', '… indique le nom de ton organisation…');
    await r.click(defaults.getByRole('button', { name: ui('Enregistrer les valeurs par défaut') }), '… et enregistre : tes prochaines quêtes seront prêtes à l’emploi.', { waitFor: () => defaults.getByRole('status').waitFor() });
    await r.show('Ici, tu changes ton mot de passe.', page.getByTestId('settings-password'));
    await r.show('Et ici, les comptes de connexion unique reliés au tien, comme Authentik.', page.getByTestId('settings-linked'));
    r.save();
  }

  // ── 15 · Administration et connexion unique ─────────────────────────────────────
  {
    const admin = await pbAdmin();
    const [me] = await admin.collection('users').getFullList({ filter: `email = "${account.email}"` });
    await admin.collection('users').update(me.id, { role: 'admin', verified: true });
    const marc = await admin.collection('users').create({ email: 'marc.dupont@example.com', password: 'tutoriel-2026', passwordConfirm: 'tutoriel-2026', name: 'Marc Dupont', verified: true, emailVisibility: true });
    await admin.collection('experiences').create({ title: tx('Accueil des nouveaux arrivants'), slug: LANG === 'fr' ? 'accueil-nouveaux' : 'newcomers-welcome', status: 'draft', isPublic: false, navigationMode: 'free', createdBy: marc.id });
    await page.reload();
    await expect(page.getByRole('link', { name: ui('Administration') })).toBeVisible();

    const r = new Recorder(page, { id: '15-administration-et-sso', title: 'Administration et connexion unique', summary: 'Politique d’inscription, rôles, transfert de quêtes et configuration SSO (Authentik).', device: 'desktop' });
    r.intro('Chapitre quinze : l’administration et la connexion unique. Ces écrans sont réservés aux super admins.');
    await r.click(page.getByRole('link', { name: ui('Administration') }), 'Un super admin voit en plus le menu « Administration ».', { waitFor: () => page.getByRole('heading', { name: ui('Administration') }).waitFor() });
    await r.show('Il choisit qui peut créer un compte éditeur : tout le monde, uniquement via la connexion unique de l’organisation, ou personne. Dans ce dernier cas, c’est un super admin qui crée les comptes.', page.getByRole('radiogroup', { name: ui('Inscriptions des éditeurs') }));
    await r.show('Il gère les rôles : éditeur ou super admin.', page.getByLabel(uiFmt('Rôle de {{email}}', { email: 'marc.dupont@example.com' })));
    await r.show('Il voit toutes les quêtes et peut en transférer la propriété, par exemple quand un collègue change de poste.', page.getByLabel(uiFmt('Propriétaire de {{title}}', { title: tx('Accueil des nouveaux arrivants') })));
    await r.show('Les tout premiers super admins sont désignés par l’administrateur système, par leur adresse email, au moment du déploiement.', page.getByText(/INSITU_SUPERADMINS/).first());

    // PocketBase dashboard: where SSO providers are configured
    await page.goto(`${PB_URL}/_/`);
    await page.getByLabel('Email').fill(PB_ADMIN.email);
    await page.getByLabel('Password').fill(PB_ADMIN.password);
    await page.getByRole('button', { name: /Login/ }).click();
    await page.waitForTimeout(1500);
    await page.goto(`${PB_URL}/_/#/settings/auth-providers`);
    const oidc = page.locator('.provider-card').filter({ has: page.getByText('OpenID Connect', { exact: true }) }).first();
    await oidc.waitFor();
    await r.show('La connexion unique se configure dans le tableau de bord PocketBase, rubrique « Auth providers ». Choisis « OpenID Connect » : c’est le standard d’Authentik, de Keycloak ou d’Entra ID.', oidc);
    await r.click(oidc.getByRole('button', { name: 'Provider settings' }), 'Renseigne l’identifiant et le secret du client créés dans Authentik, puis ses adresses d’autorisation, de jeton et de profil. Le guide pas à pas se trouve dans la documentation du projet.', { settle: 1200 });
    await page.keyboard.press('Escape');

    await configureOidc(true, 'Authentik');
    await page.goto(EDITOR_URL);
    await page.getByRole('link', { name: ui('Paramètres'), exact: true }).click();
    await page.getByRole('button', { name: ui('Se déconnecter') }).click();
    await expect(page.getByRole('heading', { name: ui('Connecte-toi pour créer une quête') })).toBeVisible();
    await page.waitForTimeout(800);
    await r.show('Une fois activé, le bouton apparaît sur la page de connexion. Les nouveaux venus sont créés automatiquement à leur première connexion, selon la politique d’inscription choisie.', page.getByRole('button', { name: /Authentik/ }));
    await r.show('Et voilà : tu connais tout InSitu, de la création d’une quête au suivi des résultats. À toi de créer tes propres parcours !', null, { hideCursor: true });
    r.save();
  }
});
