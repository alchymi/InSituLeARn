/**
 * Tutorials, editor side — chapters 01 to 08: from the first login to publishing the quest.
 * Each chapter drives the real editor and records screenshots + narration (see recorder.ts).
 */
import { test, expect, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import PocketBase from 'pocketbase';
import { EDITOR_URL, PB_URL } from '../tests/env';
import { Recorder, STATE_FILE, asset } from './recorder';
import { readFileSync } from 'node:fs';
import { tx, ui, uiAny, uiFmt, uiHas, uiKey, uiStart } from './lang';

export const ACCOUNT = { name: 'Claire Martin', email: 'claire.martin@example.com', password: 'tutoriel-2026' };

const RICH_WELCOME = '<h2>Avant d’entrer</h2><p>Ce parcours te fait découvrir <strong>quatre zones</strong> du laboratoire. '
  + 'À chaque spot, une fiche rejoint ta collection.</p><h3>Équipements obligatoires</h3>'
  + '<ol><li data-list="bullet">Blouse fermée</li><li data-list="bullet">Lunettes de sécurité</li><li data-list="bullet">Gants adaptés au produit</li></ol>';

test('tutorials · editor (chapters 01-08)', async ({ page }) => {
  const state: Record<string, unknown> = {};
  const spots: Record<string, string> = {};
  const api = new PocketBase(PB_URL);
  api.autoCancellation(false);

  const contentSection = () => page.locator('section').filter({ has: page.getByRole('heading', { name: uiAny('Contenus du spot', 'Contenus AR') }) });
  const fiche = () => page.getByTestId('fiche-section');
  const addButton = (section: ReturnType<typeof contentSection>) => section.getByRole('button', { name: uiAny('Ajouter un contenu', 'Ajouter à la fiche') });

  // ── 01 · Créer sa première quête ────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '01-premiere-quete', title: 'Créer sa première quête', summary: 'Créer son compte, découvrir le tableau de bord et créer une quête.', device: 'desktop' });
    r.intro('Chapitre un : créer ta première quête. En quelques minutes, tu vas préparer un parcours de formation en réalité augmentée.');
    await page.goto(`${EDITOR_URL}/login`);
    await expect(page.getByRole('heading', { name: ui('Connecte-toi pour créer une quête') })).toBeVisible();
    await r.show('Voici l’éditeur InSitu. Si ton organisation a branché son annuaire, un bouton de connexion unique apparaît ici. Sinon, tu te connectes avec ton email et ton mot de passe.', page.locator('form'));
    await r.click(page.getByRole('button', { name: ui('Créer un compte') }), 'Première visite ? Clique sur « Créer un compte ».');
    await r.fill(page.getByLabel(ui('Nom affiché')), ACCOUNT.name, 'Indique ton nom : il s’affichera dans l’éditeur.');
    await r.fill(page.getByLabel(ui('Email')), ACCOUNT.email, 'Puis ton adresse email…');
    await r.fill(page.getByLabel(ui('Mot de passe')), ACCOUNT.password, '… et un mot de passe d’au moins huit caractères.');
    await r.click(page.getByRole('button', { name: ui('Créer le compte') }), 'Valide avec « Créer le compte ».', {
      waitFor: () => page.getByRole('heading', { name: ui('Mes quêtes') }).waitFor(),
    });
    await r.show('Te voici sur ton tableau de bord. Toutes tes quêtes y apparaîtront, avec leur statut : brouillon ou publiée.', page.getByRole('heading', { name: ui('Mes quêtes') }));
    await r.click(page.getByRole('button', { name: ui('Nouvelle quête') }), 'Pour commencer, clique sur « Nouvelle quête ».');
    await r.fill(page.getByLabel(ui('Titre de la quête')), 'Visite du laboratoire', 'Donne-lui un titre clair, par exemple « Visite du laboratoire », et valide avec la touche Entrée.', {
      press: 'Enter', waitFor: () => page.waitForURL(/\/quests\/[a-z0-9]+$/),
    });
    await r.show('La quête est créée, en brouillon : personne ne la voit tant que tu ne la publies pas. Cette page rassemble tout : informations, partage, apparence et spots.', page.getByTestId('publish-toggle'));
    r.save();
  }
  const questId = page.url().split('/').pop()!;
  state.questId = questId;
  await api.collection('users').authWithPassword(ACCOUNT.email, ACCOUNT.password);

  // ── 02 · Paramétrer la quête ────────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '02-parametrer-la-quete', title: 'Paramétrer la quête', summary: 'Description, adresse publique, apparence côté apprenant et partage.', device: 'desktop' });
    r.intro('Chapitre deux : paramétrer la quête. Description, adresse, apparence : tout se règle sur la même page.');
    await r.fill(page.getByLabel(ui('Description')), 'Explore quatre zones du laboratoire, collecte leurs fiches et valide les bons réflexes de sécurité.',
      'Ajoute une description : elle s’affiche sur l’écran d’accueil de l’apprenant. Elle est enregistrée dès que tu quittes le champ.', { press: 'Tab' });
    await r.fill(page.getByLabel(ui('Slug · URL publique')), 'visite-laboratoire',
      'Le slug forme l’adresse publique de la quête. Raccourcis-le si tu veux : les QR codes imprimés restent valables même si tu le changes.', { press: 'Tab' });
    await r.show('Le mode « Libre » laisse l’apprenant découvrir les spots dans l’ordre qu’il veut.', page.getByLabel(ui('Mode parcours')));
    const card = page.getByTestId('appearance-card');
    await r.show('Plus bas, l’apparence : c’est l’habillage de la quête sur le téléphone de l’apprenant, avec un aperçu en direct, ici à droite.', card.getByTestId('theme-preview'));
    await r.click(card.getByRole('radio', { name: ui('LIST') }), 'Choisis un modèle. Le modèle LIST reprend la charte de l’institut : fond blanc, encre noire et grands titres en Bebas Neue.', { highlight: true });
    await r.show('Tu peux remplacer la couleur d’accent par ta couleur de marque. Laisse le champ vide pour garder celle du modèle.', card.getByLabel(ui('Couleur de marque')));
    await r.fill(card.getByLabel(ui("Nom de l'organisation")), 'LIST', 'Indique le nom de ton organisation : il apparaît en haut de l’écran de l’apprenant.', { press: 'Tab' });
    await r.show('Et ajoute ton logo, en PNG, JPG, WebP ou SVG.', card.getByLabel(uiStart('Logo')));
    await r.show('La carte « Partager la quête » donne le QR code de la quête : il l’ouvre sur n’importe quel téléphone, sans installation. Télécharge-le en PNG ou en SVG, ou copie simplement le lien.', page.getByTestId('qr-code').first());
    r.save();
  }

  // ── 03 · Ajouter des spots ──────────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '03-ajouter-des-spots', title: 'Ajouter des spots', summary: 'Spots QR code et spots image en réalité augmentée.', device: 'desktop' });
    r.intro('Chapitre trois : ajouter des spots. Un spot, c’est un point du parcours, là où l’apprenant découvre du contenu.');
    await r.show('La section « Spots » liste les points de ta quête. Ajoutons-en quatre.', page.getByRole('heading', { name: ui('Spots') }));
    await r.click(page.getByRole('button', { name: ui('Ajouter un spot') }), 'Clique sur « Ajouter un spot ».');
    await r.show('Deux types de spots. « Image AR » : l’apprenant vise une image, une affiche ou un panneau, et le contenu apparaît dessus en réalité augmentée. « QR code » : il scanne un QR code imprimé, et le contenu s’ouvre en fiche.',
      page.getByRole('radiogroup', { name: ui('Type de spot') }));
    await r.click(page.getByRole('radio', { name: ui('QR code') }), 'Commençons par un spot QR code pour l’accueil.');
    await r.fill(page.getByLabel(ui('Nom du spot')), 'Accueil sécurité', 'Donne-lui un nom…');
    await r.click(page.getByRole('button', { name: ui('Ajouter le spot') }), '… et ajoute-le. Son QR code est généré aussitôt.', {
      waitFor: () => page.getByTestId('spot-card').filter({ hasText: tx('Accueil sécurité') }).waitFor(),
    });
    await r.click(page.getByRole('button', { name: ui('Ajouter un spot') }), 'Maintenant, un spot en réalité augmentée.');
    await page.getByRole('radio', { name: ui('Image AR') }).click();
    await r.fill(page.getByLabel(ui('Nom de la cible')), 'Microscope électronique', 'Garde le type « Image AR » et nomme le spot.');
    const drop = page.locator('label').filter({ has: page.locator('input[type="file"][accept="image/*"]') });
    await r.upload(drop, page.locator('input[type="file"][accept="image/*"]'), 'poster-microscope.png',
      'Dépose ensuite l’image que l’apprenant devra viser. Choisis-la riche en détails et bien contrastée : elle sera reconnue plus facilement.');
    await r.click(page.getByRole('button', { name: ui('Ajouter le spot') }), 'Ajoute le spot.', {
      waitFor: () => page.getByTestId('spot-card').filter({ hasText: tx('Microscope électronique') }).waitFor(),
    });
    await r.transition('De la même façon, j’ajoute un spot image « Salle blanche » et un dernier spot QR code pour la hotte chimique.', async () => {
      await page.getByRole('button', { name: ui('Ajouter un spot') }).click();
      await page.getByRole('radio', { name: ui('Image AR') }).click();
      await page.getByLabel(ui('Nom de la cible')).fill(tx('Salle blanche'));
      await page.locator('input[type="file"][accept="image/*"]').setInputFiles(asset('poster-salle-blanche.png'));
      await page.getByRole('button', { name: ui('Ajouter le spot') }).click();
      await page.getByTestId('spot-card').filter({ hasText: tx('Salle blanche') }).waitFor();
      await page.getByRole('button', { name: ui('Ajouter un spot') }).click();
      await page.getByRole('radio', { name: ui('QR code') }).click();
      await page.getByLabel(ui('Nom du spot')).fill(tx('Hotte chimique'));
      await page.getByRole('button', { name: ui('Ajouter le spot') }).click();
      await page.getByTestId('spot-card').filter({ hasText: tx('Hotte chimique') }).waitFor();
      await page.getByRole('heading', { name: ui('Spots') }).scrollIntoViewIfNeeded();
    });
    await r.show('Voilà nos quatre spots : les spots QR affichent leur QR code, prêt à imprimer, et les spots AR leur image.', page.getByTestId('spot-card').filter({ hasText: tx('Accueil sécurité') }));
    await r.click(page.getByTestId('spot-card').filter({ hasText: tx('Microscope électronique') }), 'Clique sur un spot pour le configurer.', {
      waitFor: () => page.getByRole('heading', { name: ui('Contenus AR') }).waitFor(),
    });
    await r.show('Sur sa page, tu règles son nom, son ordre dans la quête et, pour un spot AR, la largeur réelle de l’image une fois imprimée. Tu peux aussi le désactiver temporairement.', page.getByText(ui('Largeur physique (cm)')));
    r.save();
  }
  for (const s of await api.collection('targets').getFullList({ filter: `experience = "${questId}"` })) spots[s.name] = s.id;
  state.spots = spots;

  // ── 04 · Contenus (1/2) ─────────────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '04-contenus-texte-son', title: 'Les contenus : carte info, son et texte', summary: 'Remplir un spot QR : carte info mise en forme, message audio, consigne.', device: 'desktop' });
    r.intro('Chapitre quatre : remplir un spot avec des contenus. Commençons par le spot QR « Accueil sécurité ».');
    await page.goto(`${EDITOR_URL}/quests/${questId}/targets/${spots[tx('Accueil sécurité')]}`);
    await expect(page.getByRole('heading', { name: ui('Contenus du spot') })).toBeVisible();
    await r.show('Voici la page du spot. Son QR code est à gauche ; en dessous, les contenus que l’apprenant verra en le scannant.', page.getByRole('heading', { name: ui('Contenus du spot') }));
    const section = contentSection();
    await r.click(addButton(section), 'Clique sur « Ajouter un contenu ».');
    await r.show('Huit types de contenus : texte simple, carte info riche, image, vidéo, son, document, modèle 3D et page web en iframe.', section.getByLabel(ui('Type')));
    await r.act(section.getByLabel(ui('Type')), 'Choisis « Carte info riche » : un texte mis en forme, avec des titres, des listes et des liens.', () => section.getByLabel(ui('Type')).selectOption('info'));
    await r.fill(section.getByLabel(ui('Titre (optionnel)')), 'Bienvenue au laboratoire', 'Donne un titre au contenu.');
    await r.show('La barre d’outils met en forme le texte : titres, gras, italique, souligné, listes et liens.', section.locator('.ql-toolbar'));
    const editor = section.locator('.ql-editor');
    await r.act(editor, 'Rédige ton texte, comme dans un traitement de texte.', async () => {
      await editor.click();
      await editor.evaluate((el, html) => { el.innerHTML = html; }, tx(RICH_WELCOME));
    }, 'type');
    await r.click(section.getByRole('button', { name: ui('Ajouter'), exact: true }), 'Clique sur « Ajouter » : le contenu rejoint la liste.', {
      waitFor: () => page.getByTestId('content-row').filter({ hasText: tx('Bienvenue au laboratoire') }).waitFor(),
    });
    await r.click(addButton(section), 'Ajoutons maintenant un message d’accueil audio.');
    await r.act(section.getByLabel(ui('Type')), 'Choisis le type « Son ».', () => section.getByLabel(ui('Type')).selectOption('audio'));
    await page.waitForTimeout(200);
    await section.getByLabel(ui('Titre (optionnel)')).fill(tx('Message d’accueil'));
    const audioInput = section.getByLabel(uiStart('Fichier audio (MP3, M4A, OGG, WAV)'));
    await r.upload(audioInput, audioInput, 'accueil.mp3', 'Importe un fichier audio, un MP3 par exemple. Sur son téléphone, l’apprenant le lance d’un simple tap.');
    await r.click(section.getByRole('button', { name: ui('Ajouter'), exact: true }), 'Et ajoute-le.', {
      waitFor: () => page.getByTestId('content-row').filter({ hasText: tx('Message d’accueil') }).waitFor(),
    });
    await r.transition('Le texte simple, lui, convient aux consignes courtes. J’en ajoute un pour rappeler une règle de base.', async () => {
      await addButton(section).click();
      await section.getByLabel(ui('Type')).selectOption('text');
      await section.getByLabel(ui('Titre (optionnel)')).fill(tx('Rappel'));
      await section.getByLabel(uiStart('Corps du texte (texte brut)')).fill(tx('Ne mange et ne bois jamais dans le laboratoire.'));
      await section.getByRole('button', { name: ui('Ajouter'), exact: true }).click();
      await page.getByTestId('content-row').filter({ hasText: tx('Rappel') }).waitFor();
    });
    await r.show('Les contenus s’affichent dans cet ordre. Le crayon permet de les modifier, la croix de les supprimer.', page.getByTestId('content-row').first().getByRole('button', { name: ui('Modifier') }));
    r.save();
  }

  // ── 05 · Contenus (2/2) : réalité augmentée ────────────────────────────────────
  {
    const r = new Recorder(page, { id: '05-contenus-realite-augmentee', title: 'Les contenus en réalité augmentée', summary: 'Modèle 3D, iframe, vidéo, image, et la vue « Visuel » pour les placer.', device: 'desktop' });
    r.intro('Chapitre cinq : les contenus en réalité augmentée. Sur un spot image, ils apparaissent directement sur l’image visée.');
    await page.goto(`${EDITOR_URL}/quests/${questId}/targets/${spots[tx('Microscope électronique')]}`);
    await expect(page.getByRole('heading', { name: ui('Contenus AR') })).toBeVisible();
    const section = contentSection();
    await r.show('Voici le spot « Microscope électronique ». Les contenus ajoutés ici flotteront sur l’affiche.', page.getByRole('heading', { name: ui('Contenus AR') }));
    await r.transition('J’ajoute d’abord un panneau de texte pour présenter l’appareil.', async () => {
      await addButton(section).click();
      await section.getByLabel(ui('Type')).selectOption('text');
      await section.getByLabel(ui('Titre (optionnel)')).fill(tx('Microscope électronique à balayage'));
      await section.getByLabel(uiStart('Corps du texte (texte brut)')).fill(tx('Il balaie l’échantillon avec un faisceau d’électrons pour en révéler le relief, bien au-delà du microscope optique.'));
      await section.getByRole('button', { name: ui('Ajouter'), exact: true }).click();
      await page.getByTestId('content-row').filter({ hasText: tx('Microscope électronique à balayage') }).waitFor();
    });
    await r.click(addButton(section), 'Ajoutons un modèle 3D.');
    await r.act(section.getByLabel(ui('Type')), 'Choisis « Modèle 3D ». Le format attendu est le GLB, le standard du web.', () => section.getByLabel(ui('Type')).selectOption('model3d'));
    await section.getByLabel(ui('Titre (optionnel)')).fill(tx('Cristal de sel (NaCl)'));
    const glb = section.getByLabel(uiStart('Fichier GLB'));
    await r.upload(glb, glb, 'cristal-nacl.glb', 'Importe le fichier : ici, un cristal de sel. En AR, l’apprenant le touche pour l’ouvrir en plein écran, le faire tourner et zoomer.');
    await r.click(section.getByRole('button', { name: ui('Ajouter'), exact: true }), 'Ajoute-le.', {
      waitFor: () => page.getByTestId('content-row').filter({ hasText: tx('Cristal de sel') }).waitFor(),
    });
    await r.click(addButton(section), 'Et maintenant, une page web.');
    await r.act(section.getByLabel(ui('Type')), 'Le type « Iframe » affiche n’importe quelle page web : un module e-learning, un formulaire, une ressource en ligne…', () => section.getByLabel(ui('Type')).selectOption('embed'));
    await section.getByLabel(ui('Titre (optionnel)')).fill(tx('En savoir plus'));
    await r.fill(section.getByLabel(ui('URL de la page à afficher')), 'https://fr.m.wikipedia.org/wiki/Microscope_%C3%A9lectronique_%C3%A0_balayage',
      'Colle l’adresse de la page. En AR, elle s’ouvre quand l’apprenant touche son icône. Certains sites interdisent l’intégration : teste toujours ton lien.');
    await r.click(section.getByRole('button', { name: ui('Ajouter'), exact: true }), 'Ajoute-la.', {
      waitFor: () => page.getByTestId('content-row').filter({ hasText: tx('En savoir plus') }).waitFor(),
    });
    // Lay the contents out around the poster (what the Visuel view is for)
    const layout: Record<string, [number, number, number, number]> = {
      [tx('Microscope électronique à balayage')]: [0, 0.72, 0.02, 1], [tx('Cristal de sel (NaCl)')]: [0, 0, 0.25, 1.6], [tx('En savoir plus')]: [0.36, -0.42, 0.05, 1],
    };
    for (const c of await api.collection('ar_contents').getFullList({ filter: `target = "${spots[tx('Microscope électronique')]}"` })) {
      const l = layout[c.title];
      if (l) await api.collection('ar_contents').update(c.id, { positionX: l[0], positionY: l[1], positionZ: l[2], scaleX: l[3], scaleY: l[3], scaleZ: l[3] });
    }
    await page.reload();
    await expect(page.getByRole('heading', { name: ui('Contenus AR') })).toBeVisible();
    await r.act(page.getByRole('button', { name: ui('Visuel') }), 'Passe en vue « Visuel » : l’affiche apparaît en 3D avec tous ses contenus, tels que l’apprenant les verra.', async () => {
      await page.getByRole('button', { name: ui('Visuel') }).click();
      await page.getByRole('heading', { name: ui('Contenus AR') }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    }, 'click', { settle: 2500, highlight: false });
    const props = page.getByText(ui('Propriétés'));
    await r.act(page.getByRole('button', { name: new RegExp(tx('Cristal de sel')) }).first(), 'Sélectionne un contenu dans la liste ou directement dans la scène…', () => page.getByRole('button', { name: new RegExp(tx('Cristal de sel')) }).first().click(), 'click', { settle: 1200 });
    await r.show('… puis déplace-le, fais-le tourner ou redimensionne-le avec les poignées. Les valeurs exactes de position, de rotation et d’échelle se règlent aussi à droite.', props);
    // Salle blanche: video + image
    await page.goto(`${EDITOR_URL}/quests/${questId}/targets/${spots[tx('Salle blanche')]}`);
    await expect(page.getByRole('heading', { name: ui('Contenus AR') })).toBeVisible();
    const section2 = contentSection();
    await r.click(addButton(section2), 'Sur le spot « Salle blanche », ajoutons une vidéo.');
    await r.act(section2.getByLabel(ui('Type')), 'Choisis « Vidéo ».', () => section2.getByLabel(ui('Type')).selectOption('video'));
    await r.show('Deux possibilités : coller un lien YouTube, Vimeo, Dailymotion ou PeerTube, avec un aperçu immédiat, ou importer un fichier vidéo.', section2.getByRole('radiogroup', { name: ui('Source') }));
    await r.click(section2.getByRole('radio', { name: ui('Fichier') }), 'Ici, j’importe un fichier.');
    await section2.getByLabel(ui('Titre (optionnel)')).fill(tx('Protocole d’habillage'));
    const video = section2.getByLabel(uiStart('Fichier vidéo (MP4 / WebM, 50 Mo max)'));
    await r.upload(video, video, 'habillage-salle-blanche.mp4', 'Un fichier MP4 se joue directement sur l’affiche, en réalité augmentée : l’apprenant touche la vidéo pour la lancer ou la mettre en pause.');
    await r.click(section2.getByRole('button', { name: ui('Ajouter'), exact: true }), 'Ajoute la vidéo.', {
      waitFor: () => page.getByTestId('content-row').filter({ hasText: tx('Protocole d’habillage') }).waitFor(),
    });
    await r.transition('J’ajoute aussi une image : ce graphique des classes de propreté s’affichera à plat, sous l’affiche.', async () => {
      await addButton(section2).click();
      await section2.getByLabel(ui('Type')).selectOption('image');
      await section2.getByLabel(ui('Titre (optionnel)')).fill(tx('Classes ISO'));
      await section2.getByLabel(uiStart('Image')).setInputFiles(asset('classes-iso.png'));
      await section2.getByRole('button', { name: ui('Ajouter'), exact: true }).click();
      await page.getByTestId('content-row').filter({ hasText: tx('Classes ISO') }).waitFor();
    });
    for (const c of await api.collection('ar_contents').getFullList({ filter: `target = "${spots[tx('Salle blanche')]}"` })) {
      const pos = c.type === 'video' ? [0, 0, 0.01] : [0, -0.74, 0.02];
      await api.collection('ar_contents').update(c.id, { positionX: pos[0], positionY: pos[1], positionZ: pos[2] });
    }
    await r.show('Pense à vérifier la disposition dans la vue « Visuel » : chaque contenu doit rester lisible sur l’affiche.', page.getByRole('button', { name: ui('Visuel') }));
    r.save();
  }

  // ── 06 · La fiche à collecter ───────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '06-fiche-a-collecter', title: 'La fiche à collecter', summary: 'Des documents que l’apprenant récupère et garde dans sa collection.', device: 'desktop' });
    r.intro('Chapitre six : la fiche à collecter. Chaque spot peut remettre à l’apprenant une fiche de documents, qu’il garde dans sa collection.');
    await page.goto(`${EDITOR_URL}/quests/${questId}/targets/${spots[tx('Accueil sécurité')]}`);
    await expect(fiche()).toBeVisible();
    await r.show('Sur la page du spot, la section « Fiche à collecter ». L’apprenant récupère la fiche en découvrant le spot, puis la retrouve à tout moment dans « Mes fiches ».', fiche().getByRole('heading', { name: ui('Fiche à collecter') }));
    await r.click(addButton(fiche()), 'Clique sur « Ajouter à la fiche ».');
    await r.act(fiche().getByLabel(ui('Type')), 'Le type « Document » accepte n’importe quel fichier : PDF, Word, Excel, PowerPoint, archive ZIP… jusqu’à cinquante mégaoctets.', () => fiche().getByLabel(ui('Type')).selectOption('document'));
    await r.fill(fiche().getByLabel(ui('Titre (optionnel)')), 'Règlement de sécurité du laboratoire', 'Donne-lui un titre parlant.');
    const doc = fiche().getByLabel(uiStart('Fichier (PDF, Word, Excel, PowerPoint, ZIP… 50 Mo max)'));
    await r.upload(doc, doc, 'reglement-securite-laboratoire.pdf', 'Importe le fichier…');
    await r.click(fiche().getByRole('button', { name: ui('Ajouter'), exact: true }), '… et ajoute-le à la fiche.', {
      waitFor: () => fiche().getByTestId('content-row').filter({ hasText: tx('Règlement de sécurité') }).waitFor(),
    });
    await r.click(addButton(fiche()), 'Un document peut aussi être un simple lien.');
    await fiche().getByLabel(ui('Type')).selectOption('document');
    await r.click(fiche().getByRole('radio', { name: ui('Lien') }), 'Choisis « Lien »…');
    await fiche().getByLabel(ui('Titre (optionnel)')).fill(tx('Annuaire sécurité'));
    await r.fill(fiche().getByLabel(ui('Lien du document')), 'https://intranet.example.com/annuaire-securite.pdf', '… et colle l’adresse, vers ton intranet par exemple.');
    await r.click(fiche().getByRole('button', { name: ui('Ajouter'), exact: true }), 'Ajoute-le.', {
      waitFor: () => fiche().getByTestId('content-row').filter({ hasText: tx('Annuaire sécurité') }).waitFor(),
    });
    await r.show('Tous les types de contenus fonctionnent dans une fiche : texte, image, vidéo, son ou modèle 3D. Ils n’apparaissent jamais en réalité augmentée, seulement dans la fiche.', fiche().getByTestId('content-row').first());
    await r.click(fiche().getByTestId('content-row').first().getByRole('button', { name: ui('Modifier') }), 'Besoin de déplacer un contenu ? Ouvre-le avec le crayon…');
    await r.show('… le menu « Emplacement » le fait passer du spot à la fiche, et inversement.', page.getByLabel(ui('Emplacement')));
    await page.getByRole('button', { name: ui('Annuler') }).click();
    r.save();
  }
  // The other spots get their fiche too (shown in the learner chapters)
  const addFicheDoc = async (spot: string, title: string, file: string, type: string, order = 0) => {
    const form = new FormData();
    form.append('experience', questId); form.append('target', spots[tx(spot)]); form.append('type', 'document');
    form.append('placement', 'fiche'); form.append('isVisible', 'true'); form.append('title', tx(title)); form.append('order', String(order));
    form.append('document', new Blob([readFileSync(asset(file))], { type }), tx(file));
    await api.collection('ar_contents').create(form);
  };
  await addFicheDoc('Microscope électronique', 'Fiche technique — MEB', 'fiche-technique-meb.pdf', 'application/pdf');
  await addFicheDoc('Salle blanche', 'Relevé de particules (exemple)', 'releve-particules-exemple.csv', 'text/csv');
  await addFicheDoc('Hotte chimique', 'Fiche réflexe — déversement', 'fiche-reflexe-deversement.pdf', 'application/pdf');
  await api.collection('ar_contents').create({
    experience: questId, target: spots[tx('Hotte chimique')], type: 'text', placement: 'scene', isVisible: true, order: 0,
    title: tx('Avant d’ouvrir la hotte'), body: tx('Vérifie que l’aspiration fonctionne, travaille à au moins 15 cm de l’ouverture et garde la vitre aussi basse que possible.'),
  });

  // ── 07 · Les quiz ───────────────────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '07-les-quiz', title: 'Les quiz', summary: 'Questions à choix unique ou multiple, explications, seuil, quiz obligatoire ou bonus.', device: 'desktop' });
    r.intro('Chapitre sept : les quiz. Après chaque spot, tu peux vérifier ce que l’apprenant a retenu.');
    await page.goto(`${EDITOR_URL}/quests/${questId}/targets/${spots[tx('Accueil sécurité')]}`);
    const quizHeading = page.getByRole('heading', { name: ui('Quiz'), exact: true });
    await r.show('La section « Quiz » se trouve en bas de la page du spot. Les bonnes réponses restent sur le serveur : l’apprenant ne peut pas les lire pour tricher.', quizHeading);
    await r.click(page.getByRole('button', { name: ui('Ajouter un quiz à ce spot') }), 'Clique sur « Ajouter un quiz à ce spot ».');
    const quiz = page.getByTestId('quiz-editor');
    await r.click(quiz.getByLabel(ui('Obligatoire pour terminer la quête')), 'Un quiz est facultatif par défaut : c’est un bonus. Coche « Obligatoire » s’il doit être réussi pour terminer la quête.', { highlight: true });
    await r.fill(quiz.getByLabel(ui('Titre du quiz')), 'Les bons réflexes', 'Donne-lui un titre.');
    await r.show('Le seuil de réussite fixe le pourcentage de bonnes réponses nécessaire pour valider le quiz.', quiz.getByLabel(ui('Seuil de réussite (%)')));
    await r.fill(quiz.getByLabel(uiFmt('Énoncé de la question {{n}}', { n: '1' })), 'Que dois-tu repérer en entrant dans un laboratoire ?', 'Écris la première question…');
    await r.fill(quiz.getByLabel(uiFmt('Réponse {{choice}} de la question {{question}}', { choice: '1', question: '1' })), 'La douche de sécurité et le rince-œil', '… puis les réponses proposées.');
    await quiz.getByLabel(uiFmt('Réponse {{choice}} de la question {{question}}', { choice: '2', question: '1' })).fill(tx('La machine à café'));
    await r.show('Le bouton rond, devant chaque réponse, désigne la bonne. Ici, c’est la première.', quiz.getByLabel(uiFmt('Réponse {{n}} correcte', { n: '1' })).first());
    await r.fill(quiz.getByLabel(uiFmt('Explication de la question {{n}}', { n: '1' })), 'Ils doivent être accessibles en quelques secondes en cas de projection.',
      'L’explication s’affiche après la correction : profites-en pour rappeler le bon geste.');
    await r.click(quiz.getByRole('button', { name: ui('+ Ajouter une question') }), 'Ajoute une deuxième question.');
    await r.click(quiz.getByLabel(uiKey('editor', 'quiz.multiple')).nth(1), 'Celle-ci aura plusieurs bonnes réponses : coche « Plusieurs réponses possibles ».', { highlight: true });
    await quiz.getByLabel(uiFmt('Énoncé de la question {{n}}', { n: '2' })).fill(tx('Quels équipements sont obligatoires en permanence ?'));
    await quiz.getByLabel(uiFmt('Réponse {{choice}} de la question {{question}}', { choice: '1', question: '2' })).fill(tx('Blouse fermée'));
    await quiz.getByLabel(uiFmt('Réponse {{choice}} de la question {{question}}', { choice: '2', question: '2' })).fill(tx('Lunettes de sécurité'));
    await quiz.getByRole('button', { name: ui('+ Ajouter une réponse') }).nth(1).click();
    await quiz.getByLabel(uiFmt('Réponse {{choice}} de la question {{question}}', { choice: '3', question: '2' })).fill(tx('Casque audio'));
    await r.click(quiz.getByLabel(uiFmt('Réponse {{n}} correcte', { n: '2' })).nth(1), 'Écris la question et ses réponses, puis coche toutes les bonnes. L’apprenant devra trouver exactement celles-ci.', { highlight: true });
    await r.click(quiz.getByRole('button', { name: ui('Enregistrer le quiz') }), 'Enregistre le quiz.', { waitFor: () => quiz.getByRole('button', { name: ui('Enregistré ✓') }).waitFor() });
    await r.show('C’est enregistré. Tu pourras suivre les scores et le taux de réussite de chaque question sur la page « Résultats ».', quiz.getByRole('button', { name: ui('Enregistré ✓') }));
    r.save();
  }
  const q = (id: string, text: string, multiple: boolean, choices: Array<[string, boolean]>, explanation = '') => ({
    id, text: tx(text), multiple, explanation: explanation && tx(explanation),
    choices: choices.map(([t, correct], i) => ({ id: `${id}${'abcd'[i]}`, text: tx(t), correct })),
  });
  await api.collection('quizzes').create({
    experience: questId, target: spots[tx('Salle blanche')], title: tx('Bonus salle blanche'), required: false, passPercent: 60, isActive: true,
    questions: [q('q1', 'Quel équipement enfile-t-on en dernier ?', false, [['Les gants et les lunettes', true], ['La charlotte', false], ['La combinaison', false]], 'On termine par les gants pour ne rien contaminer en s’habillant.')],
  });
  await api.collection('quizzes').create({
    experience: questId, target: spots[tx('Hotte chimique')], title: tx('Travail sous hotte'), required: true, passPercent: 60, isActive: true,
    questions: [q('q1', 'Où places-tu la vitre de la hotte pendant le travail ?', false, [['Le plus bas possible', true], ['Complètement ouverte', false]], 'La vitre protège des projections et améliore l’aspiration.')],
  });

  // ── 08 · Publier et partager ────────────────────────────────────────────────────
  {
    const r = new Recorder(page, { id: '08-publier-et-partager', title: 'Publier et partager', summary: 'Publication, compilation des images AR, impression des QR codes.', device: 'desktop' });
    r.intro('Chapitre huit : publier la quête et imprimer les QR codes.');
    await page.goto(`${EDITOR_URL}/quests/${questId}`);
    await expect(page.getByTestId('publish-toggle')).toHaveText(ui('Publier'));
    await r.click(page.getByTestId('publish-toggle'), 'Tout est prêt ? Clique sur « Publier ». InSitu prépare alors la reconnaissance des images AR, directement dans ton navigateur : quelques secondes suffisent.', {
      waitFor: () => expect(page.getByTestId('publish-toggle')).toHaveText(ui('Dépublier'), { timeout: 300_000 }), highlight: true,
    });
    await r.show('La quête est en ligne. Son adresse publique s’affiche sous le slug.', page.getByLabel(ui('Slug · URL publique')));
    await r.show('Si tu ajoutes ou modifies une image AR après la publication, un bandeau te demandera de republier : c’est ce qui met à jour la reconnaissance des images.', page.getByTestId('publish-toggle'), { highlight: false });
    await r.click(page.getByRole('link', { name: uiHas('Imprimer les QR codes') }), 'Clique sur « Imprimer les QR codes ».', { waitFor: () => page.getByTestId('print-card').first().waitFor() });
    await r.show('La planche rassemble le QR code de la quête et ceux des spots QR, avec leur nom. Imprime-la et place chaque QR code sur le terrain. Pour les spots AR, imprime simplement leur image.', page.getByTestId('print-card').nth(1));
    await page.goto(`${EDITOR_URL}/quests/${questId}`);
    await expect(page.getByTestId('publish-toggle')).toHaveText(ui('Dépublier'));
    await r.show('Le bouton « Résultats » mène au suivi des apprenants : on y revient plus loin. Et « Dépublier » rend la quête invisible à tout moment.', page.getByRole('link', { name: ui('Résultats') }));
    r.save();
  }

  const quest = await api.collection('experiences').getOne(questId);
  state.slug = quest.slug;
  state.account = ACCOUNT;
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
});
