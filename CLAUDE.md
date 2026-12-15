# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Vue d'ensemble

**InSitu AR Learning** — plateforme WebAR de formation en situation réelle. Un éditeur place des images cibles dans un lieu physique, y attache du contenu pédagogique (texte, carte info riche, image, modèle 3D GLB, embed externe) et partage un lien `/e/:slug`. N'importe qui scanne l'image avec son téléphone, sans installation, et voit le contenu superposé en AR.

Le POC initial est implémenté. La **source de vérité produit** reste [PRD_InSitu_AR_Learning.md](PRD_InSitu_AR_Learning.md), mais **le code prime sur le PRD quand les deux divergent** — plusieurs choix d'implémentation s'écartent du PRD (voir « Écarts par rapport au PRD » plus bas).

## Structure du repo (monorepo, 3 apps + PB)

```
server/pocketbase/   PocketBase 0.43.1 (Go) — Dockerfile + pb_migrations/ (JS) + pb_hooks/ (routes JS) + pb_data/ (volume, gitignoré)
editor/              Back-office éditeur — React, port dev 5174 (HTTP)
apprenant/           App WebAR publique — React + Three.js + MindAR, port dev 8443 (HTTPS auto)
phase0/              Prototype tracking nu (vanilla TS, sans React) — gardé pour référence, pas déployé
e2e/                 Tests Playwright (UI + règles d'API PocketBase) — package pnpm indépendant
design/              Maquettes HTML statiques + design tokens (design-system.md)
docker-compose.yml   Orchestration ; profil `prod` pour les deux fronts
MiseEnProd.md        Procédure de déploiement home lab (Cloudflare Tunnel) — la suivre pas à pas pour déployer
```

`editor/` et `apprenant/` sont deux apps Vite **indépendantes** (chacune son `package.json`, son `pnpm-lock.yaml`). Elles partagent par **copie** plusieurs fichiers quasi-identiques (`src/lib/config.ts`, `src/lib/pb.ts`, `src/lib/mind-ar.d.ts`, `src/lib/sanitize.ts`, `src/lib/media.ts`, `src/lib/spots.ts`, `src/lib/themes.ts`, `src/ar/markers.ts`, `src/ar/buildArContent.ts`) — il n'y a **pas** de package partagé. Modifier l'un n'affecte pas l'autre : penser à répliquer un changement commun dans les deux si nécessaire.

Les versions de dépendances sont **épinglées exactement** (pas de `^`). Après une modif manuelle de `package.json`, relancer `pnpm install` pour resynchroniser le lockfile — sinon `pnpm install --frozen-lockfile` échoue dans le build Docker.

## Commandes

Barrières qualité : `tsc --noEmit` via `pnpm build` (dans chaque app) + la suite Playwright `e2e/`. Pas d'ESLint/Prettier configurés. La CI GitHub Actions (`.github/workflows/ci.yml`) exécute build des 2 apps, e2e et build des images Docker.

```bash
# Dev — PocketBase via Docker, fronts en pnpm (depuis editor/ ou apprenant/)
docker compose up -d pocketbase          # API + admin sur http://localhost:8092/_/
cd editor    && pnpm install && pnpm dev  # http://localhost:5174/
cd apprenant && pnpm install && pnpm dev  # https://localhost:8443/ (cert auto-signé à accepter)

# Vérif types + build (le "test" du projet)
pnpm build        # = tsc --noEmit && vite build

# Tests e2e + règles d'API (depuis e2e/) — pas besoin de Docker
cd e2e && pnpm install && pnpm run install-browsers   # 1re fois : Chromium
pnpm test                              # tout (≈90 tests, 1 à 2 min)
pnpm test:api                          # uniquement les règles PocketBase
pnpm exec playwright test -g "quest"   # un test par son titre
# Le projet "mobile-camera" donne à Chromium une fausse caméra qui filme un QR code
# (.y4m généré par scripts/make-qr-video.ts) → teste le scanner de bout en bout.

# Prod — les 3 services en Docker (build des fronts inclus)
docker compose --profile prod up -d --build
```

**Harness e2e** : Playwright démarre lui-même un PocketBase **isolé** (binaire officiel 0.43.1 téléchargé depuis ganigeorgiev.com dans `e2e/.pb/`, base vidée à chaque run, vraies migrations de `server/pocketbase/pb_migrations`) sur `:8099` (`E2E_PB_URL=http://127.0.0.1:8199` pour le déplacer si le port est pris), l'éditeur sur `:5184` et l'apprenant sur `:8453` — ports décalés pour ne pas gêner une stack de dev. Pour viser une stack déjà lancée (ex. images Docker de prod) : `E2E_PB_URL=… E2E_EDITOR_URL=… E2E_APPRENANT_URL=… pnpm test` — **jamais contre une base contenant de vraies données** (les tests créent des comptes et des quêtes). Toute nouvelle règle d'accès doit avoir son test dans `e2e/tests/rules.spec.ts`, vérifié rouge sans la règle.

**Tutoriels vidéo** (`e2e/tutorials/`, voir son README) : 15 chapitres, en français et en anglais (`pnpm tutorials:en` ; `lang.ts` : `ui()` retrouve chaque texte d'interface dans les fichiers de langue des apps, `i18n/en.json` traduit narration et données, médias dans `assets/en/` ; `node tutorials/check-lang.mts en` valide sans lancer les apps), générés depuis l'appli réelle sur le banc de test : capture Playwright (`*.tuto.ts`, config `playwright.tutorials.config.ts`, fausse caméra QR puis affiches AR), voix fal.ai `google/gemini-3.8-flash-tts` (`tts.mjs`, cache par phrase, clé via `FAL_KEY` / `FAL_KEY_FILE`, jamais commitée), rendu Pillow + ffmpeg (`render.py` → `tutorials/out/videos/`, non versionné). Une modif d'interface qui casse un sélecteur se voit à la capture : mettre à jour le scénario **et** le texte lu.

**Bundles** : les routes sont chargées en `React.lazy` et le compilateur MindAR (`editor/src/lib/compile.ts`) comme le moteur AR (`ArExperience`, préchargé dès l'écran d'accueil d'une quête) en `import()` dynamique. Ne pas réintroduire d'import statique de `three`, `mind-ar`, `quill` ou `html2canvas` depuis `App.tsx` ou une route légère — le test « login page does not pull the 3D / AR bundles » le détecte.

L'app **apprenant tourne en HTTPS en dev** (`@vitejs/plugin-basic-ssl`) car la caméra l'exige. Son `vite.config.ts` **proxifie `/api` et `/_` vers PocketBase** (`localhost:8092`) pour éviter le mixed-content quand on teste depuis un téléphone sur le LAN (`https://192.168.x.x:8443`). L'éditeur, lui, tourne en HTTP simple (port 5174).

## Configuration runtime (pattern critique : `env.js`)

Les fronts sont des **bundles statiques servis par nginx**. Leur config (`POCKETBASE_URL`, `ADMIN_APP_URL`, `PUBLIC_APP_URL`) **n'est PAS compilée dans le bundle** : à chaque démarrage du container, `docker-entrypoint.sh` régénère `/env.js` depuis les variables d'environnement, qui pose `window.__INSITU_CONFIG__`.

`src/lib/config.ts` résout chaque clé dans l'ordre **runtime (`window.__INSITU_CONFIG__`) > build-time (`import.meta.env.VITE_*`) > défaut**. Conséquence : **changer une URL ne nécessite pas de rebuild**, seulement `docker compose restart editor apprenant`. Toujours lire les URLs via `getConfig(...)`, jamais `import.meta.env` directement.

Les variables `.env` (à la racine, voir `.env.example`) sont `POCKETBASE_PUBLIC_URL` / `EDITOR_PUBLIC_URL` / `APPRENANT_PUBLIC_URL` (les URLs vues par le navigateur), `POCKETBASE_PORT` / `EDITOR_PORT` / `APPRENANT_PORT` (binds locaux ciblés par cloudflared), `BIND_ADDRESS` (interface d'écoute, défaut `127.0.0.1` : seul cloudflared installé sur la même machine les joint ; `0.0.0.0` si le tunnel est ailleurs) et `INSITU_SUPERADMINS`.

## Moteur AR (`apprenant/src/ar/`)

- `ArExperience.ts` — wrapper autour de `MindARThree`. Charge **un seul** fichier `.mind` mergé contenant toutes les targets de l'expérience ; l'index d'anchor correspond à l'ordre des targets (triées par `order`, puis `created`).
- **Détection de tracking maison** : MindAR ne fournit pas de signal « perdu » fiable, donc `ArExperience` combine deux ceintures — `onTargetFound/Update` ET la détection de changement de la matrice de l'anchor frame par frame (`MATRIX_EPSILON`). Une target est considérée perdue après `LOST_AFTER_FRAMES` (6) frames sans mise à jour. Les contenus sont **physiquement détachés** du groupe quand la target est perdue (mettre `visible=false` ne suffit pas à empêcher le rendu/raycast).
- `buildArContent.ts` — construit un `THREE.Object3D` par `ar_content` selon son `type`. `text` et `info` sont rendus en **canvas → CanvasTexture** (info passe par `html2canvas` sur du HTML Quill sanitizé). Le tap est géré par raycasting ; seuls les objets dont un ancêtre porte `userData.contentId` sont cliquables (cf. `embed`).
- L'adapter AR.js mentionné dans le PRD **n'existe pas** : seul MindAR est implémenté, sans la couche d'abstraction `MindArAdapter`/`ArJsAdapter` prévue.

## Spots : image AR ou QR code

Un **spot** = un enregistrement `targets`. `targets.kind` (migration `1700000005`) : `image` (défaut, aussi quand vide) = cible AR suivie par MindAR ; `qr` = débloqué en scannant un QR code imprimé, sans image ni `.mind`, contenus affichés en **fiche 2D** (`apprenant/src/ui/SpotSheet.tsx`, qui sait aussi rouvrir n'importe quel spot découvert).

- Les QR imprimés encodent des **URLs stables** : `/s/<spotId>` (→ `/e/<slug>?spot=<id>`) et `/q/<questId>` (→ `/e/<slug>`), résolues par `apprenant/src/routes/Redirects.tsx`. Ils survivent à un changement de slug. Générés dans l'éditeur par `editor/src/ui/QrCode.tsx` (SVG + téléchargement PNG/SVG), planche imprimable `/quests/:id/print`.
- **Un seul bouton « Scanner »** côté apprenant : si la quête a des spots image compilés → MindAR, et les QR sont lus **dans le même flux caméra** (`arRef.current.video`) ; sinon → caméra simple (`QrCamera.tsx`). Détection : `BarcodeDetector` natif si dispo, sinon `jsqr` chargé à la demande (`src/lib/qrScan.ts`). Un QR scanné avec l'appareil photo natif du téléphone ouvre directement `/s/<id>` (pas besoin de l'app).
- Interprétation d'un QR : `parseScan` (`src/lib/spots.ts`, dupliqué) — seul le **chemin** compte (le QR peut avoir été imprimé avec un autre hostname du même déploiement), ids validés.

### Fiche à collecter (migration `1700000011`)

Chaque spot (image ou QR) peut donner une **fiche** : les `ar_contents` avec `placement = 'fiche'` (vide / `scene` = contenu du spot). Tous les types sont permis, plus `document` (n'importe quel fichier dans le champ `document`, 50 Mo, **ou** un lien dans `embedUrl`).

- Les éléments de fiche ne vont **jamais** dans la scène AR (filtrés avant `ArExperience`, et exclus de la vue « Visuel » de l'éditeur). Éditeur : section « Fiche à collecter » de la page spot (`AddContentForm placement="fiche"`), déplaçable via « Emplacement ».
- Apprenant : fiche collectée à la découverte (toast), affichée après les contenus dans `SpotSheet`, collection « Mes fiches » sur la page de quête (`mode="fiche"`) et **sur la carte** (`/carte`, `lib/fiches.ts`, lue depuis `learner_progress`), qui rouvre via `/e/<slug>?fiche=<spotId>` (n'ouvre qu'une fiche déjà collectée, ne débloque rien).
- Documents : `DocumentItem` (`MediaOverlays.tsx`) — « Ouvrir » (nouvel onglet) et « Télécharger » (`?download=1`). PocketBase sert en **pièce jointe + CSP `sandbox`** tout type hors de sa liste inline (HTML, SVG… ne s'exécutent jamais sur l'origine PB, qui héberge le tableau de bord admin) — vérifié par `rules.spec.ts`. PB normalise le nom stocké (`fiche-technique.docx` → `fiche_technique_<10 car.>.docx`) ; `documentName()` retire le suffixe.
- La « collecte » est une mécanique côté client : les fiches des quêtes publiées restent lisibles par l'API publique, comme les autres contenus (ne pas y mettre de documents confidentiels).

## Authentification des éditeurs (agnostique) et super admins

- **Aucun code spécifique à un fournisseur** : `editor/src/routes/Auth.tsx` affiche ce que PocketBase déclare via `listAuthMethods()` — un bouton par fournisseur OAuth2/OIDC activé dans le tableau de bord (Authentik, Keycloak, Entra ID, Google…) et le formulaire mot de passe seulement s'il est activé. Guide : [docs/SSO-Authentik.md](docs/SSO-Authentik.md). La popup SSO est ouverte **synchroniquement** dans le clic (sinon Safari/iOS la bloque), puis pointée par `urlCallback`.
- **Politique d'inscription** (`app_settings`, singleton `insitusettings1`, modifiable dans la console *Administration*) : `open` | `sso` | `closed`, appliquée par des hooks (`pb_hooks/insitu_auth.pb.js`) — l'inscription par mot de passe est refusée en `sso`/`closed`, la création au premier login SSO refusée en `closed`. Exposée publiquement par `GET /api/insitu/auth-config`.
- **Super admins** : `INSITU_SUPERADMINS` (emails) → promus au login **seulement si l'email est vérifié** (SSO ou vérifié dans le tableau de bord), sinon n'importe qui créerait un compte non vérifié avec l'adresse du chef. Console `editor/src/routes/Admin.tsx` : politique d'inscription, rôles, toutes les quêtes, transfert de propriété.
- Le nom fourni par l'IdP n'est pas toujours recopié : le hook `onRecordAuthRequest` le reprend (`e.meta`) et rend l'email visible (lecture des comptes déjà limitée au propriétaire + super admins).
- Tests : `e2e/tests/auth.spec.ts` joue le vrai flux OIDC contre un fournisseur simulé (`e2e/scripts/mock-oidc.mjs`, `oauth2-mock-server`), configuré via l'API admin de PocketBase. Le harness crée un compte admin du tableau de bord (`migrate up` puis `superuser upsert`). Fournisseurs OAuth2 configurés **par collection** depuis la 0.23 (`users` → `oauth2.providers`).

## Carte apprenant (identité anonyme)

Les apprenants n'ont **pas** de compte `users`. Collection **auth séparée `learners`** (migration `1700000006`) : `username` = code de la carte (`K7Q4-M2XD`, base32 Crockford), mot de passe = clé aléatoire de 16 caractères, `displayName` = pseudonyme généré. Aucun email (refusé par la règle de création), aucune donnée personnelle.

- `apprenant/src/lib/learner.ts` : génération, login, restauration, suppression. La carte est **créée à la première découverte** (pas à chaque visite) et stockée en localStorage (`insitu:learner`).
- QR de la carte → `/carte#c=<code>&s=<clé>` : le secret est dans le **fragment** (jamais envoyé au serveur) et retiré de la barre d'adresse à l'ouverture. Page `routes/CardPage.tsx` : afficher, enregistrer en PNG (ou partager), renommer, saisie manuelle, scan, oublier, supprimer.
- `learner_progress` (un enregistrement par apprenant × quête, index unique) : spots découverts, fusionnés (union) avec le localStorage par `lib/progressSync.ts` — à l'ouverture d'une quête (`pullProgress`) et à chaque découverte (`pushProgress`, sérialisé). « Réinitialiser » supprime aussi la copie serveur. Lisible par l'auteur de la quête.
- ⚠ Création de carte publique et sans limite de débit (le limiteur de débit intégré de PocketBase ≥ 0.23 n'est pas configuré : derrière Cloudflare il ne verrait qu'une IP sans `trustedProxy`) : limiter `/api/collections/learners/records` côté Cloudflare si abus.

## Quiz (correction côté serveur) et hooks PocketBase

Un quiz par spot (`quizzes`, migration `1700000007`), proposé en bas de la fiche du spot (`apprenant/src/ui/QuizPanel.tsx`), créé dans l'éditeur sur la page du spot (`editor/src/ui/QuizEditor.tsx`). `questions` = `[{ id, text, multiple, explanation?, choices: [{ id, text, correct }] }]` ; une question est juste si l'ensemble coché = l'ensemble des bonnes réponses.

- `quizzes.required` (migration `1700000010`, défaut `false` = quiz **bonus**) : une quête est **terminée** quand tous les spots actifs sont découverts **et** tous les quiz obligatoires réussis (`isQuestComplete` dans `apprenant/src/lib/progress.ts`, même calcul côté page Résultats). `completedAt` n'est posé (`stampCompletion`) qu'une fois les infos quiz chargées, sinon un apprenant rapide sauterait un quiz obligatoire.

- **Les bonnes réponses ne quittent jamais le serveur** : `quizzes` n'est lisible que par l'auteur. Les apprenants passent par des routes custom (`server/pocketbase/pb_hooks/insitu_quiz.pb.js`) : `GET /api/insitu/spots/:spotId/quiz` (questions sans réponses), `GET /api/insitu/experiences/:id/quizzes` (spots qui ont un quiz), `POST /api/insitu/quizzes/:quizId/attempts` (carte apprenant requise → correction, enregistrement, corrections renvoyées).
- `quiz_attempts` : `createRule`/`updateRule` = `null` — **seule la route** crée les tentatives (score infalsifiable). Lisibles par l'apprenant et l'auteur. `learner_progress` porte `learnerCode`/`learnerName`, et la règle impose `learnerCode = @request.auth.username`.
- Page **Résultats** de l'éditeur (`/quests/:id/results`) : apprenants (code de carte, aucune donnée perso), spots découverts, meilleur score par quiz, taux de réussite par question, exports CSV (`;` + BOM pour Excel FR).
- **Hooks JSVM (API ≥ 0.23)** : handlers `(e) => …` qui doivent appeler `e.next()` dans les hooks d'événements ; `$app.findRecordById` / `$app.save` (plus de `$app.dao()`), `e.request.pathValue("id")` et chemins `{id}`, `e.requestInfo()` (`auth`, `body`). Une création de compte au premier login SSO passe aussi par `onRecordCreateRequest` (contexte `oauth2`). Chaque handler s'exécute dans un contexte isolé → les helpers partagés se chargent **dans** le handler via ``require(`${__hooks}/lib/quiz.js`)`` (fichiers sans suffixe `.pb.js` = non chargés comme hooks). Lire un champ json : `JSON.parse(record.getString("champ"))`. Les hooks sont copiés dans l'image Docker **et** montés par docker-compose (`--hooksDir=/pb/pb_hooks`), et chargés par le harness e2e.

## Médiathèque et paramètres de l'éditeur (migration `1700000012`)

- **Médias** (`editor/src/routes/Medias.tsx`, `lib/mediaLibrary.ts`) : bibliothèque perso (`library`, privée au propriétaire — super admins en lecture/suppression ; tout type, 50 Mo) + tous les fichiers déjà utilisés dans les quêtes de l'éditeur (contenus, fiches, images AR, logos). Réutilisation par **copie** (`mediaToFile` télécharge puis ré-uploade) via `MediaPicker` (« Choisir dans la médiathèque » dans le formulaire de contenu) : supprimer un fichier de la bibliothèque ne casse aucune quête.
- **Paramètres** (`routes/Settings.tsx`) : profil (nom, avatar), mot de passe (`oldPassword` puis ré-authentification, le jeton étant invalidé), comptes SSO liés (`listExternalAuths` / délier), identité par défaut des **nouvelles** quêtes (`users.defaultTheme/defaultBrandColor/defaultBrandName/defaultLogo`, appliquée par `Dashboard.tsx`, logo copié).

## Traductions de l'interface (FR / DE / EN)

- **i18next + react-i18next** dans les deux apps : `src/i18n/index.ts` (dupliqué), textes dans `src/i18n/locales/{fr,de,en}.json` (imbriqués par écran). Le **français est la référence** : embarqué, langue de repli, et les clés sont typées sur `fr.json` (`i18next.d.ts`) → `pnpm build` échoue sur une clé inconnue. DE/EN sont des chunks chargés à la demande. Le test `e2e/tests/i18n.spec.ts` (projet `api`) vérifie que les 3 fichiers ont les mêmes clés, aucun texte vide, les mêmes `{{variables}}` et les mêmes `<balises>` (`<Trans>`).
- Composants : `useTranslation()` ; hors React (lib, stores, canvas) : `i18n.t()` **au moment de l'appel**, jamais au chargement du module. Dates : `dateLocale()`, jamais `'fr-FR'` en dur. Pluriels : clés `_one` / `_other` avec `count`.
- Langue : `?lang=xx` dans l'URL (non mémorisé) > choix enregistré dans le navigateur (`insitu:lang`) > langues du navigateur > français. Sélecteur `ui/LanguageSelect.tsx` (accueil, quête et carte côté apprenant ; menu, page de connexion et Paramètres côté éditeur). L'éditeur enregistre aussi la langue sur le compte (`users.language`, migration `1700000013`, `fr|de|en|''`), appliquée à la connexion par `stores/auth.ts`.
- Ajouter un texte = la clé dans **les 3 fichiers** de l'app concernée. L'allemand tutoie (comme le français) ; à relire par un germanophone.
- **Non traduit** : le contenu des quêtes (saisi par les éditeurs — une quête par langue). Les messages d'erreur des hooks PocketBase restent en français côté serveur et sont traduits côté client (correspondance message → clé).
- ⚠ Les tests Playwright cherchent les éléments par leurs **textes français** : `playwright.config.ts` force `locale: 'fr-FR'` (Chromium annonce `en-US` par défaut). Modifier un texte français = mettre à jour les tests et tutoriels qui le citent.

## Modèles (thèmes) et identité visuelle côté apprenant

- Modèles **définis dans le code** : `THEMES` dans `src/lib/themes.ts` (dupliqué éditeur ↔ apprenant). Ajouter un modèle = ajouter une entrée, **sans migration** (`experiences.theme` est un texte libre ; id inconnu → modèle par défaut `nuit`), plus son nom et sa description traduits (`themes.<id>.*` dans les 3 fichiers de langue des 2 apps ; affichés via `themeName()` / `themeDescription()`, le français du code sert de repli). Par quête aussi : `brandColor` (`#RRGGBB`, remplace l'accent), `brandName`, `logo` (migration `1700000009`). Choix + aperçu téléphone dans l'éditeur (`editor/src/ui/AppearanceCard.tsx`).
- Options d'un modèle : `font` (corps), `displayFont` (grands titres `.heading-tighter` seulement, via `--t-font-display` + `[data-display-font]` sur la racine de quête), `flat` (pas de halo ni de dégradé : fond uni, barre de progression et tuiles pleines). Les polices hors Inter sont chargées depuis Google Fonts (`themeFontsHref`), y compris dans l'aperçu éditeur.
- Modèle **`list`** : tiré du style pack list.lu (`template/`, non versionné) — blanc, texte noir, actions `#111827`, gris 100/200/500/600, PT Sans + Bebas Neue, plat. Les logos/photos du pack ne sont **pas** dans le code : le logo s'importe par quête (le PNG du pack est blanc, invisible sur fond blanc).
- Dans l'apprenant, les couleurs Tailwind utilisées par l'UI (`base`, `surface`, `white`, `zinc-100…700`, `blue-300…600`, `accent`) **pointent vers des variables CSS** (`tailwind.config.js`, valeurs par défaut dans `src/index.css`) : la page de quête pose les variables du modèle sur sa racine et tous les composants suivent. Conséquences :
  - `text-white` / `zinc` = « couleur de texte du thème » (sombre en thème clair) ; texte sur un aplat d'accent → `text-accent-fg` (blanc ou quasi-noir selon le contraste, `readableOn`).
  - Tout ce qui est dessiné **sur la caméra, une photo ou un overlay noir** doit porter la classe `theme-dark` (barre AR, toasts, tuiles avec photo, overlays média), sinon le texte devient sombre en thème clair.
  - Une couleur déclarée sur un ancêtre est résolue sur cet ancêtre : un conteneur thémé doit **re-déclarer** sa couleur de texte (la racine de quête a `text-zinc-100`). Le test « template and branding » vérifie les couleurs calculées (fond, titre, bouton, légende de tuile).
- La page `/carte` et l'accueil restent sur le thème par défaut. Les cartes info rendues **dans** l'AR (`.ar-info-card`) restent sombres (elles flottent sur la caméra).

## Pipeline de compilation `.mind` (≠ PRD)

Contrairement au PRD (qui parlait de compilation manuelle/externe), **la compilation se fait dans le navigateur de l'éditeur, au moment de la publication** :

1. L'éditeur charge les `sourceImage` des spots **image actifs** de l'expérience (`arSpots()` dans `Experience.tsx`), triés `order,created`.
2. `editor/src/lib/compile.ts` (`compileMergedMindTargets`) les compile en **un seul `.mind` mergé** via le `Compiler` de MindAR (import dynamique).
3. Ce fichier est uploadé dans `experiences.compiledTargets` (vidé si la quête n'a que des spots QR), et l'**ordre exact** des ids compilés dans `experiences.compiledTargetIds`.
4. L'apprenant charge `compiledTargets` et mappe index d'anchor → spot via `compiledTargetIds` (`imageSpotsInAnchorOrder`) — il ne recompile ni ne recalcule jamais l'ordre. Un spot désactivé depuis la publication devient un slot `null` (index conservé).

L'éditeur affiche un bandeau « republie » quand les spots AR actifs ne correspondent plus à `compiledTargetIds`. Ajouter un spot image ne compile plus rien (la compilation par spot de l'ancien `targets.compiledTarget` est abandonnée — champ conservé au schéma, inutilisé).

## Modèle de données PocketBase (≠ PRD)

Hiérarchie **réelle, plus plate que le PRD** : `users → experiences → targets → ar_contents`. **Pas** de collections `organizations`, `projects`, `quizzes`, `media`. Le schéma est défini en code dans `server/pocketbase/pb_migrations/*.js` (migrations JS appliquées au démarrage du container) — c'est la source de vérité du schéma, pas le PRD section 12. Depuis le passage en 0.43, le schéma de départ est l'instantané `1797318346_collections_snapshot.js` ; les numéros `1700000000`–`1700000013` cités plus bas désignent les anciennes migrations 0.22 (supprimées, consultables dans l'historique git) qui ont introduit chaque champ.

Points clés :
- `experiences.slug` (unique, `^[a-z0-9][a-z0-9-]*$`) = identifiant public dans `/e/:slug`.
- `experiences.compiledTargets` = le `.mind` mergé runtime (voir ci-dessus).
- `ar_contents.type` ∈ `text | image | model3d | embed | info | video | audio | document` (`document` + `placement` : voir « Fiche à collecter »). Le type `info` a **remplacé `h5p`** (migration `1700000002`) : il stocke du HTML riche (Quill) dans `body`, rendu en carte AR. Tout H5P est abandonné.
  - `embed` = **iframe** (n'importe quelle page web, libellé « Iframe » dans l'UI ; valeur stockée inchangée).
  - `video` / `audio` (migration `1700000004`) : source = fichier uploadé dans `media` **ou** lien dans `embedUrl` (jamais les deux — le formulaire vide l'autre). Liens vidéo normalisés par `parseVideoUrl` (`src/lib/media.ts`, dupliqué) : YouTube → `youtube-nocookie`, Vimeo, Dailymotion, PeerTube, fichier direct.
  - Rendu AR : `video` fichier = texture vidéo sur la cible (tap = lecture/pause, pause auto quand la cible est perdue) ; `video` lien, `audio`, `embed` = marqueurs tappables (`src/ar/markers.ts`, dupliqué) ; `model3d` tappable → visionneuse GLB (`src/ar/GlbViewer.tsx`, chargée en lazy). Les overlays (iframe, lecteur, barre audio, visionneuse) sont dans `apprenant/src/ui/MediaOverlays.tsx`.
  - Un objet AR peut porter `userData.onTap` (géré par l'objet lui-même), `userData.onHide` (cible perdue) et `userData.dispose` (arrêt) — `ArExperience` les appelle.
- `ar_contents` porte la transfo 3D (`position/rotation/scale` XYZ — rotations en **degrés** en base, converties en radians au build) et `actionType` (`none | open_modal | open_url | next_step`).

**Règles d'accès** : l'accès en écriture est scopé par `createdBy = @request.auth.id` (chaque éditeur ne voit/modifie que ses propres expériences et leurs enfants), **sauf les super admins** (`users.role = 'admin'`, migration `1700000008`) qui ont tous les droits — toujours testé via `(@request.auth.collectionName = 'users' && @request.auth.role = 'admin')` pour qu'un jeton apprenant ne puisse jamais correspondre. Le public lit **uniquement** les ressources d'expériences `status='published' && isPublic=true` (+ `isActive`/`isVisible` pour targets/contents). `users.role` ne peut être posé que par un super admin.

Règles durcies (ancienne migration `1700000003`, reprises dans l'instantané) : une règle d'update PocketBase ne vérifie que l'enregistrement **tel qu'il est stocké**, pas les valeurs soumises. Il faut donc **toujours** contraindre les champs de relation/propriété dans `@request.body` (ex. `@request.body.experience:isset = false || @request.body.experience = experience`), sinon un compte quelconque peut déplacer son contenu dans l'expérience publiée d'un autre. Même logique en création : `ar_contents` exige `target.experience = experience`, `experiences` exige `@request.body.createdBy = @request.auth.id`. (`@request.data` est la syntaxe 0.22 : elle n'existe plus.)

Côté front, filtres PocketBase **toujours** via `pb.filter('champ = {:param}', { param })`, jamais par interpolation de chaîne (le slug de `/e/:slug` vient de l'URL).

> Modifier le schéma = écrire une **nouvelle** migration JS horodatée dans `pb_migrations/`, jamais éditer une migration déjà appliquée. Format 0.43 : `migrate((app) => { const c = app.findCollectionByNameOrId("x"); c.fields.add(new TextField({ name: "y" })); app.save(c) }, (app) => { … })` (plus de `Dao` ni de `SchemaField` : c'était l'API 0.22). L'auto-migration est coupée (`--automigrate=false`) : une modif faite dans le tableau de bord n'est **pas** écrite dans le repo.

## Écarts par rapport au PRD (à connaître avant d'invoquer le PRD)

| Sujet | PRD | Implémentation réelle |
|---|---|---|
| Structure front | un seul `frontend/src/` avec adapters | deux apps séparées `editor/` + `apprenant/` (+ `phase0/`) |
| Hiérarchie données | organizations→projects→experiences→… | users→experiences→targets→ar_contents |
| Autorisation | rôles admin/editor/viewer | scope `createdBy` + super admins (`role = admin`) ; inscription `open`/`sso`/`closed` ; SSO OIDC agnostique |
| Éditeur HTML riche | TipTap | **Quill 2** |
| Compilation `.mind` | manuelle / service externe | **in-browser à la publication**, mergée |
| Contenu interactif | quiz / H5P | type `info` (HTML Quill) ; H5P supprimé ; quiz par spot corrigé côté serveur (hooks) |
| Tests | Playwright + Lighthouse | Playwright (`e2e/`) : UI éditeur/apprenant + règles d'API ; pas de Lighthouse |

## Contraintes WebAR (toujours valables)

- **HTTPS obligatoire** pour la caméra (donc pas de `http://` sauf `localhost` ; d'où le SSL auto en dev apprenant et l'exigence d'exposer PB en HTTPS — sinon mixed-content).
- **iOS Safari** : audio/vidéo bloqués sans interaction utilisateur → toujours requérir un tap avant lecture.
- Le flux caméra **ne doit jamais** être envoyé au serveur.
- HTML utilisateur (`info`) est **sanitizé** par DOMPurify (`src/lib/sanitize.ts`, dupliqué dans les 2 apps) avec une allowlist calquée sur la toolbar Quill (h2/h3, gras/italique/souligné, listes, liens). Si on ajoute un format à la toolbar Quill, l'ajouter aussi à l'allowlist des **deux** copies, sinon il disparaît au rendu AR.
- Les embeds (`embedUrl`) sont du contenu tiers écrit par n'importe quel éditeur : iframe en `sandbox` (pas de navigation top-level) et seules les URLs `http(s)` sont ouvertes.
- En-têtes de sécurité nginx dans `security-headers.conf` (un par app, inclus dans **chaque** `location` qui pose son propre `add_header`, sinon nginx les perd). Éditeur non « framable » ; apprenant framable volontairement (futur embed LMS) et seul à avoir `camera=(self)`.
- Cibles perf : chargement < 5 s, détection target < 2 s.

## Déploiement

Voir [MiseEnProd.md](MiseEnProd.md) (procédure home lab via Cloudflare Tunnel, pas à pas : questions à poser en une fois, démarrage possible avec la quête de démo, super admin, sécurisation — Cloudflare Access sur `/_/*`, limite de débit sur la création de cartes apprenants). Reverse proxy/TLS gérés **hors repo** par cloudflared ; les services internes restent en HTTP. `server/pocketbase/pb_data` est le seul état à sauvegarder (volume monté). Le déploiement cible 3 sous-domaines + PB exposé en HTTPS séparé ; `insitu.*` (landing) et `insituplay.*` (apprenant) pointent vers **le même container** `apprenant`.

## Périmètre

PocketBase est en **0.43.x** (migration de la 0.22 en décembre 2026 : une base 0.22 est convertie automatiquement au premier démarrage — sauvegarder `pb_data` avant). Depuis octobre 2026 il est publié **uniquement** sur `ganigeorgiev.com/pocketbase/pocketbase` (dépôt GitHub archivé) : le Dockerfile télécharge de là et vérifie le SHA-256 publié. Les migrations repartent d'un **instantané** (`pb_migrations/*_collections_snapshot.js`, généré par `migrate collections`) ; toute évolution de schéma = une nouvelle migration au format `migrate((app) => …)` (`--automigrate=false` dans l'image et le harness : une modif faite dans le tableau de bord n'écrit pas de fichier, l'écrire à la main). Côté client, SDK JS `pocketbase` 0.29 (`authStore.record`, `files.getURL`, `listAuthMethods()` → `password` / `oauth2`) ; PocketBase ≥ 0.41 refuse (401) toute requête portant un jeton invalide, d'où le `pb.beforeSend` des deux `lib/pb.ts`. Montée de version autorisée si `e2e/` passe — vérifier les CVE (`curl -X POST https://api.osv.dev/v1/query -d '{"package":{"name":"github.com/pocketbase/pocketbase","ecosystem":"Go"},"version":"<v>"}'`). La stack doit rester open source / self-hostable (pas de SaaS propriétaire). Pour le hors-MVP (multi-temps-réel, géoloc, SLAM, occlusion, app native, SCORM/xAPI, LMS, stats avancées), voir PRD section 4 — ne pas implémenter sauf demande explicite.
