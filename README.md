# InSitu AR Learning

Plateforme de formation **en situation réelle**, dans le navigateur du téléphone, sans application à installer.

Un formateur prépare une **quête** dans l'éditeur : des **spots** répartis dans un lieu réel, chacun débloqué en scannant une **affiche en réalité augmentée** ou un **QR code**. L'apprenant découvre le contenu (texte, vidéo, son, 3D, documents), répond aux quiz et collecte des fiches.

Open source et auto-hébergeable : React + Three.js + MindAR pour les deux applis web, **PocketBase 0.43.1** (SQLite) pour le serveur, **Docker Compose** pour le déploiement.

## Fonctionnalités

- **Éditeur** : quêtes, spots AR et QR, 8 types de contenus, placement 3D sur l'affiche, planche de QR à imprimer.
- **Apprenant** : carte anonyme (sans email) qui suit la progression d'un appareil à l'autre, fiches à collecter, quiz corrigés **côté serveur**.
- **Résultats** par quête, avec exports CSV.
- **Comptes éditeurs** : mot de passe ou **SSO OIDC** (Authentik, Keycloak, Entra ID…), super admins, inscription ouverte / SSO seulement / fermée.
- Interface en **français, allemand et anglais** ; 15 tutoriels vidéo (FR, EN).

## Déployer

Trois containers, une seule donnée à sauvegarder (`server/pocketbase/pb_data`).

```bash
git clone <url de ce dépôt> insitu && cd insitu
cp .env.example .env        # 3 URL publiques, 3 ports, emails des super admins
docker compose --profile prod up -d --build
```

Puis, sur le reverse proxy ou le tunnel (qui porte le HTTPS), un nom de domaine par service :

| Service | Cible | Rôle |
|---|---|---|
| Éditeur | `EDITOR_PORT` (8081) | back-office des formateurs |
| Apprenant | `APPRENANT_PORT` (8082) | quêtes publiques (`/e/<slug>`) et page d'accueil |
| PocketBase | `POCKETBASE_PORT` (8092) | API + console d'admin `/_/` — **obligatoirement en HTTPS** |

Les URL sont lues au démarrage des containers, pas à la compilation : changer de domaine demande un `docker compose restart`, pas de rebuild.

Procédure complète, avec les vérifications, le premier compte admin, la sécurisation, la sauvegarde et les mises à jour : **[MiseEnProd.md](MiseEnProd.md)**.

## Agent

> Pour le sysadmin qui déploie sur notre infra avec un agent (Claude Code ou équivalent).

Le dépôt est écrit pour être déployé par un agent : `CLAUDE.md` (lu automatiquement par Claude Code) décrit l'architecture et les pièges, `MiseEnProd.md` la procédure pas à pas avec ses contrôles.

**1. Lancer l'agent à la racine du dépôt cloné, sur le serveur cible, et lui donner :**

```text
Déploie InSitu AR Learning sur ce serveur en suivant MiseEnProd.md.
Infra : <reverse proxy ou tunnel utilisé>, domaine <exemple.org>.
Pose-moi toutes tes questions en un seul message avant de commencer.
Ne touche à aucun autre container, service ou configuration sans me demander.
```

**2. Préparer les réponses aux questions qu'il posera :**

- les noms de domaine : éditeur, apprenant, PocketBase (et page d'accueil si voulue) ;
- comment le trafic arrive : reverse proxy (Traefik, nginx, Caddy…) ou Cloudflare Tunnel, et sur quelle machine ;
- les emails des super admins de l'éditeur ;
- l'inscription des éditeurs : ouverte, SSO seulement ou fermée ; le fournisseur SSO le cas échéant ([docs/SSO-Authentik.md](docs/SSO-Authentik.md)) ;
- base vierge, ou reprise d'une instance existante (archive `.env` + `pb_data`, voir « Déplacer l'instance » dans MiseEnProd.md).

**3. Règles que l'agent doit respecter :**

- PocketBase uniquement en **HTTPS**, sur son propre nom de domaine (sinon le navigateur des apprenants bloque les appels).
- `server/pocketbase/pb_data` contient **toute** la donnée : sauvegarde avant chaque mise à jour, jamais d'archive extraite par-dessus une base existante.
- Ports publiés sur `127.0.0.1` par défaut ; `0.0.0.0` seulement si le proxy est sur une autre machine, et alors pare-feu limité au proxy.
- Console d'admin `/_/` réservée aux admins (VPN, liste d'IP ou authentification devant le proxy).
- Schéma de la base : jamais modifier une migration existante, en ajouter une nouvelle (voir `CLAUDE.md`).
- Sauvegarder toute configuration (proxy, pare-feu) avant de la modifier.
- Ne jamais coller de mot de passe ou de jeton dans le chat ni dans un fichier suivi par git.
- **En fin de déploiement** : tests publics de MiseEnProd.md, puis un compte rendu — URL, comptes créés (mots de passe transmis hors du chat), ce qui reste à faire.

## Développer

Prérequis : Node 20+, pnpm, Docker. Trois terminaux, depuis la racine :

```bash
docker compose up -d pocketbase              # API sur http://localhost:8092 (console /_/)
cd editor && pnpm install && pnpm dev        # http://localhost:5174
cd apprenant && pnpm install && pnpm dev     # https://localhost:8443 (certificat auto-signé, testable depuis un téléphone du réseau)
```

Tests Playwright (environ 90, 2 minutes, sans Docker : le harness télécharge PocketBase et part d'une base vierge) :

```bash
cd e2e && pnpm install && pnpm run install-browsers && pnpm test
```

Ils couvrent l'éditeur, l'apprenant, la réalité augmentée (fausse caméra filmant une affiche), le SSO simulé, les règles d'accès et les traductions. La CI GitHub (`.github/workflows/ci.yml`) les lance à chaque push.

## Dans le dépôt

| Chemin | Contenu |
|---|---|
| `docker-compose.yml`, `.env.example` | déploiement |
| `server/pocketbase/` | Dockerfile, migrations, hooks JS (quiz, inscriptions) |
| `editor/` | back-office (React) |
| `apprenant/` | appli WebAR (React, Three.js, MindAR) |
| `e2e/` | tests Playwright et fabrique des tutoriels vidéo |
| `MiseEnProd.md` | déploiement pas à pas, sauvegarde, mises à jour |
| `CLAUDE.md` | architecture, conventions et pièges (pour les agents et les développeurs) |
| `docs/SSO-Authentik.md` | brancher un fournisseur OIDC |
| `PRD_InSitu_AR_Learning.md` | cahier des charges d'origine (le code fait foi) |
