# InSitu AR Learning

Plateforme WebAR de formation **en situation réelle**. Un éditeur prépare une « quête » : des **spots** placés dans un lieu physique, chacun débloqué par une **image cible en réalité augmentée** ou par un **QR code imprimé**. L'apprenant scanne avec son téléphone, sans installation, et découvre le contenu superposé à l'objet, à la machine ou au panneau.

Stack open source, self-hosted : **Vite + React + TypeScript + Tailwind + Three.js + MindAR** côté front, **PocketBase 0.22.57** + SQLite côté back, **Docker Compose** pour le déploiement.

## Fonctionnalités

- **Éditeur** :
  - quêtes, spots AR (image) et QR ;
  - 8 types de contenus : texte, carte info riche, image, vidéo, son, document, modèle 3D GLB, iframe ;
  - vue « Visuel » 3D pour placer les contenus sur l'affiche ;
  - publication avec compilation des images AR dans le navigateur ;
  - planche de QR codes à imprimer.
- **Fiches à collecter** : chaque spot peut remettre des documents (PDF, Office, liens…), rangés dans « Mes fiches ».
- **Quiz** par spot, obligatoires ou bonus, **corrigés côté serveur** (les bonnes réponses ne quittent jamais le serveur).
- **Carte apprenant anonyme** : la progression suit l'apprenant d'un appareil à l'autre, sans email ni mot de passe.
- **Résultats** par quête : apprenants, spots découverts, scores, taux de réussite par question, exports CSV.
- **Médiathèque** et **paramètres** (profil, identité par défaut des nouvelles quêtes).
- **Modèles visuels** côté apprenant (dont « LIST »), couleur, nom et logo de l'organisation.
- **Connexion des éditeurs** par mot de passe ou **SSO OIDC** (Authentik, Keycloak, Entra ID…), avec **super admins** et politique d'inscription (`open` / `sso` / `closed`).
- **Interface en français, allemand et anglais.**
- **15 tutoriels vidéo** (FR et EN), générés automatiquement depuis l'application réelle.

---

## Structure du repo

```
.
├── docker-compose.yml          # orchestration des 3 services (avec profil "prod")
├── .env.example                # variables d'environnement de déploiement
├── MiseEnProd.md               # procédure de déploiement home lab (Cloudflare Tunnel), pas à pas
├── server/pocketbase/          # Dockerfile + migrations + hooks (pb_hooks) + pb_data (volume)
├── editor/                     # back-office éditeur (React, port dev 5174)
├── apprenant/                  # app WebAR publique (React + Three.js + MindAR, port dev 8443)
├── e2e/                        # tests Playwright (UI + règles d'accès) + fabrique des tutoriels vidéo
├── docs/                       # guides (SSO Authentik)
├── design/                     # maquettes HTML + design tokens
├── phase0/                     # prototype de validation tracking (gardé pour référence)
└── PRD_InSitu_AR_Learning.md   # cahier des charges initial (le code prime en cas d'écart)
```

---

## Développement local

Prérequis : Node 20+ (22+ pour les tutoriels), **pnpm**, Docker.

```bash
# 1) PocketBase (le seul service docker en dev)
docker compose up -d pocketbase
# → http://localhost:8092/_/ (admin)

# 2) Éditeur back-office
cd editor && pnpm install && pnpm dev
# → http://localhost:5174/

# 3) Apprenant WebAR (HTTPS auto via plugin-basic-ssl)
cd ../apprenant && pnpm install && pnpm dev
# → https://localhost:8443/ (accepter le cert auto-signé)
```

Pour tester depuis un téléphone sur le même Wi-Fi, l'app apprenant est aussi disponible sur l'IP LAN de la machine (`https://192.168.x.x:8443`). Le navigateur du téléphone demandera d'accepter le certificat auto-signé.

---

## Tests

Suite Playwright dans `e2e/` (environ 90 tests, 1 à 2 minutes) :
- **éditeur** : quêtes, spots, contenus, fiches, quiz, médiathèque, paramètres ;
- **apprenant** : scan QR, fiches, quiz, carte, modèles, langues ;
- **réalité augmentée réelle** : une fausse caméra filme une affiche ;
- **SSO** contre un fournisseur simulé ;
- **règles d'accès PocketBase** ;
- **cohérence des traductions**.

Pas besoin de Docker : le harness télécharge PocketBase 0.22.57, démarre une base vierge avec les vraies migrations et lance les deux fronts sur des ports dédiés.

```bash
cd e2e
pnpm install
pnpm run install-browsers   # 1re fois seulement (Chromium)
pnpm test
```

La CI (`.github/workflows/ci.yml`) lance build + tests + build des images Docker à chaque push / PR. Les tutoriels vidéo : voir `e2e/tutorials/README.md`.

---

## Déploiement (home lab via Cloudflare Tunnel)

La procédure complète, avec vérifications, sécurisation et démarrage avec une quête de démo, est dans **[MiseEnProd.md](MiseEnProd.md)**. En résumé :

1. `cp .env.example .env`, puis y mettre :
   - les URL publiques ;
   - les ports locaux ;
   - `BIND_ADDRESS=127.0.0.1` (ports joignables seulement depuis la machine, où tourne cloudflared) ;
   - les emails des super admins (`INSITU_SUPERADMINS`).
2. `docker compose --profile prod up -d --build`
3. Dans Cloudflare Zero Trust, ajouter 4 *Public Hostnames* de type **HTTP**. Cloudflare gère le TLS ; les services internes restent en HTTP.

   | Sous-domaine | Cible |
   |---|---|
   | éditeur | `127.0.0.1:EDITOR_PORT` |
   | apprenant | `127.0.0.1:APPRENANT_PORT` |
   | landing | `127.0.0.1:APPRENANT_PORT` (même container que l'apprenant) |
   | PocketBase | `127.0.0.1:POCKETBASE_PORT` |

### Architecture runtime des frontends

Les apps front sont des bundles statiques servis par **nginx**. La config (`POCKETBASE_URL`, `ADMIN_APP_URL`, `PUBLIC_APP_URL`) est **injectée à chaque démarrage du container** dans `/env.js`, **pas** compilée dans le bundle. Conséquence pratique : changer une URL ne nécessite **pas** de rebuild, juste un `docker compose restart`.

Implementation : un script entrypoint nginx-alpine (`docker-entrypoint.d/30-insitu-config.sh`) génère `env.js` depuis les variables d'environnement, puis nginx démarre.

### Persistance

`./server/pocketbase/pb_data` est monté en volume : c'est le seul état à sauvegarder. Sauvegarde avec :
```bash
tar -czf insitu-backup-$(date +%Y-%m-%d).tar.gz ./server/pocketbase/pb_data ./server/pocketbase/pb_migrations
```

---

## Stack

| Couche | Techno |
|---|---|
| Frontend | Vite, React 18, TypeScript, Tailwind CSS |
| 3D / AR | Three.js, MindAR (image tracking + compiler navigateur) |
| Édition de texte | Quill 2 (cartes info riches) |
| Traductions | i18next + react-i18next (FR / DE / EN) |
| State | Zustand, TanStack Query |
| Forms | React Hook Form + Zod |
| Backend | PocketBase 0.22.57 (Go), SQLite, hooks JS (quiz, inscriptions) |
| Sécurité HTML | DOMPurify (cartes info riches) |
| Tests | Playwright (e2e, AR avec fausse caméra, règles d'API) |
| Container | Docker, Docker Compose, nginx-alpine pour les fronts |
| Reverse proxy / TLS | Cloudflare Tunnel (hors repo) |

---

## Documentation

- `MiseEnProd.md` — déploiement home lab pas à pas (Cloudflare Tunnel, sécurisation, démo)
- `docs/SSO-Authentik.md` — brancher Authentik (ou tout fournisseur OIDC) sur l'éditeur
- `e2e/tutorials/README.md` — générer les tutoriels vidéo (FR / EN)
- `CLAUDE.md` — guide d'orientation pour Claude Code (architecture, conventions, pièges)
- `PRD_InSitu_AR_Learning.md` — vision produit et décisions techniques initiales
- `design/design-system.md` — tokens design (couleurs, typo, spacing, motion)
- `design/poc-mockup.html` — maquettes statiques des 8 écrans clés
