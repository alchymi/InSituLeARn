# Mise en prod — InSituLeARn

> Guide destiné à un **agent (Claude Code) exécuté sur le serveur cible** pour déployer l'application. Les exemples utilisent les domaines `*.futursimple.club` de l'instance d'origine (home lab derrière Cloudflare Tunnel) : les remplacer par ceux de l'instance. Suit les étapes dans l'ordre, ne saute aucune vérification. Demande confirmation avant toute action destructive (kill de container existant, etc).
>
> **Avant de commencer**, demande à l'utilisateur, **en un seul message** :
> - son domaine et les 4 sous-domaines (suggestion ci-dessous) ;
> - s'il a déjà des ports occupés (tu vérifieras de toute façon à l'étape 2) ;
> - l'email du ou des super admins ;
> - s'il veut démarrer avec la quête de démo (étape 3 bis).
>
> Garde-lui un rôle court : des décisions et des vérifications, pas de manipulations.

---

## Cible

| Sous-domaine | Sert | Service Docker | Port local par défaut |
|---|---|---|---|
| `insitu.futursimple.club` | Landing publique | `insitu-apprenant` (même container) | 8082 |
| `insituadmin.futursimple.club` | Back-office éditeur | `insitu-editor` | 8081 |
| `insituplay.futursimple.club` | Apprenant WebAR + URL publique des quêtes | `insitu-apprenant` | 8082 |
| (pas de sous-domaine si pas exposé) | API PocketBase | `insitu-pocketbase` | 8092 |

Le domaine `futursimple.club` est celui de la version d'origine : **fais-le confirmer**, ou remplace-le partout par celui de l'utilisateur.

**Note importante** : `insitu.*` (landing) et `insituplay.*` (apprenant) **routent vers le même container** (`insitu-apprenant`). Le code sert la landing sur `/` et les expériences sur `/e/:slug`. C'est `PUBLIC_APP_URL` qui décide quel domaine est utilisé dans les liens de partage générés par l'éditeur — on met `https://insituplay.futursimple.club` pour que les liens partagés tombent bien sur le domaine « play ».

PocketBase **doit** être exposé en HTTPS via un sous-domaine séparé (ex. `pb.insitu.futursimple.club` ou `insitupb.futursimple.club`). Sans ça, le navigateur des apprenants (en HTTPS) ne pourra pas l'appeler (mixed content). Demande à l'utilisateur quel domaine il veut pour PB s'il ne l'a pas précisé.

---

## Étape 1 — Récupérer le code

Depuis le dépôt (branche `main`) :

```bash
cd ~  # ou le dossier où tu déploies typiquement
git clone <url du dépôt> insitu
cd insitu
```

Vérifie que tu as bien :
- `docker-compose.yml` à la racine
- `.env.example` à la racine
- Dossiers `server/`, `editor/`, `apprenant/`

---

## Étape 2 — VÉRIFIER LES PORTS DÉJÀ UTILISÉS

**Ne saute pas cette étape**. Les défauts du repo sont `8092` (PB), `8081` (éditeur), `8082` (apprenant). Beaucoup de home labs en ont déjà occupés.

```bash
# Liste les ports écoutés par tous les containers Docker existants
docker ps --format 'table {{.Names}}\t{{.Ports}}'

# Liste les ports écoutés au niveau OS (toutes interfaces)
ss -tlnp | grep -E ':(80|443|8081|8082|8090|8091|8092|3000|5173|5174)' || true

# Si ss n'est pas dispo, alternative
netstat -tlnp 2>/dev/null | grep LISTEN | sort -k4
```

Pour chaque port (`8092`, `8081`, `8082`) qui apparaît dans le résultat → **change-le dans `.env`** à l'étape suivante (variables `POCKETBASE_PORT`, `EDITOR_PORT`, `APPRENANT_PORT`).

Suggestion de range libre pour un home lab typique : `18092`, `18081`, `18082`. Ou trouve simplement les premiers ports `> 10000` libres.

Si Claude n'est pas sûr → demander à l'utilisateur les ports à utiliser avant de continuer.

---

## Étape 3 — Configurer `.env`

```bash
cp .env.example .env
```

Édite `.env` pour avoir **exactement** :

```env
# URLs publiques (ce que voient les navigateurs)
POCKETBASE_PUBLIC_URL=https://insitupb.futursimple.club    # ← adapte au sous-domaine PB choisi
EDITOR_PUBLIC_URL=https://insituadmin.futursimple.club
APPRENANT_PUBLIC_URL=https://insituplay.futursimple.club

# Ports locaux (cloudflared les cible côté machine)
# Adapter si l'étape 2 a montré un conflit
POCKETBASE_PORT=8092
EDITOR_PORT=8081
APPRENANT_PORT=8082
# 127.0.0.1 = joignables seulement depuis cette machine (cloudflared installé au niveau de l'OS).
# 0.0.0.0 seulement si le tunnel tourne sur une autre machine ou dans un container.
BIND_ADDRESS=127.0.0.1

# Super admins de l'éditeur (emails séparés par des virgules) — voir étape 6
INSITU_SUPERADMINS=email.du.chef@exemple.org
```

**Si `insitupb.futursimple.club` n'est pas le domaine retenu pour PB**, demander confirmation à l'utilisateur avant de continuer. Sans PB exposé en HTTPS, l'apprenant et l'éditeur ne peuvent pas l'appeler.

---

## Étape 3 bis — (optionnel) Démarrer avec la quête de démo

Le dossier de transfert contient la base de la pile de test : la quête « Visite du laboratoire » (4 spots QR et AR, tous les types de contenus, fiches, quiz), déjà publiée et compilée, et ses comptes.

Si l'utilisateur la veut, extrais-la **avant le premier démarrage**, quand `server/pocketbase/pb_data` n'existe pas encore ou est vide. Ne l'extrais jamais par-dessus une base existante.

```bash
mkdir -p server/pocketbase/pb_data
tar -xzf ../insitulearn-transfert/4-donnees-demo/insitu-lan-pbdata.tar.gz -C server/pocketbase/pb_data
```

Les migrations plus récentes s'appliquent au démarrage. Identifiants dans `4-donnees-demo/identifiants-demo.txt` : à **changer** à l'étape 6, car ils ont circulé en clair. Pour la tester : `https://insituplay.<domaine>/e/visite-laboratoire`. Les affiches AR à imprimer sont dans `e2e/tutorials/assets/`, et les QR codes sur la planche « Imprimer les QR codes » de l'éditeur.

---

## Étape 4 — Build et démarrage des services

```bash
docker compose --profile prod up -d --build
```

Build initial = ~3-5 minutes (download node:20-alpine, install pnpm deps des deux fronts, build vite, image nginx finale).

Vérifie l'état :

```bash
docker compose ps
# Tous les 3 services doivent être "Up" et pocketbase doit avoir "(healthy)"

docker compose logs --tail=30 pocketbase
docker compose logs --tail=20 editor
docker compose logs --tail=20 apprenant
```

Les containers éditeur et apprenant doivent logger « env.js regenerated » avec les bonnes URL. Si tu vois des URL vides → tes env vars de l'étape 3 ne sont pas remontées, vérifie que `.env` est bien à la racine et que tu lances `docker compose` depuis cette racine.

Test rapide local (sans encore passer par Cloudflare) :

```bash
curl -s http://127.0.0.1:${POCKETBASE_PORT:-8092}/api/health   # doit retourner {"message":"API is healthy."...}
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:${EDITOR_PORT:-8081}/        # 200
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:${APPRENANT_PORT:-8082}/     # 200
curl -s http://127.0.0.1:${APPRENANT_PORT:-8082}/env.js | head -10   # doit contenir les URLs publiques
```

---

## Étape 5 — Exposer les services en HTTPS (tunnel ou reverse proxy)

Le HTTPS est géré hors de ce repo (c'est volontaire). Deux cas : **Cloudflare Tunnel** (5A ou 5B ci-dessous) ou **reverse proxy de l'infra** (Traefik, nginx, Caddy… → passer à 5C).

Cas du tunnel : il est géré au niveau OS. Hypothèse : `cloudflared` est déjà installé et un tunnel existe.

**⚠️ Deux modèles de tunnel — identifier lequel AVANT d'éditer quoi que ce soit :**

```bash
# Linux : voir comment le service est lancé
systemctl cat cloudflared 2>/dev/null | grep ExecStart
ps aux | grep cloudflared
# Windows (PowerShell) : (Get-CimInstance Win32_Service -Filter "Name='cloudflared'").PathName
```

- Si la commande contient **`--token eyJ...`** → **tunnel géré à distance (dashboard)**. Il n'y a **pas** de `config.yml` local, les routes se configurent dans le **dashboard Cloudflare Zero Trust** → voir 5A.
- Si la commande référence un **`config.yml`** (ou `--config`) → **tunnel à config locale** → voir 5B.

Le `--token` est un **secret** (il permet de lancer le tunnel) : ne pas le logger ni le partager.

### 5A — Tunnel géré par token (dashboard) — cas le plus courant sur Windows/home lab

Aucun fichier à éditer. Dans **Cloudflare Zero Trust → Networks → Tunnels →** ton tunnel **→ onglet "Public Hostname"**, ajoute 4 entrées (le DNS CNAME proxié est créé automatiquement) :

| Subdomain | Domain | Type | URL |
|---|---|---|---|
| `insituadmin` | futursimple.club | HTTP | `127.0.0.1:8081` |
| `insituplay` | futursimple.club | HTTP | `127.0.0.1:8082` |
| `insitu` | futursimple.club | HTTP | `127.0.0.1:8082` |
| `insitupb` | futursimple.club | HTTP | `127.0.0.1:8092` |

**Type = HTTP** (pas HTTPS) et **`127.0.0.1`** plutôt que `localhost` (les ports n’écoutent qu’en IPv4) : les services tournent en HTTP local, Cloudflare gère le TLS public — pas besoin de `noTLSVerify`. Adapter les ports si l'étape 2 en a changé. Rien à redémarrer : le tunnel applique la conf du dashboard à chaud. Passer directement au « Test public » plus bas.

### 5B — Tunnel à config locale (YAML)

Identifier le fichier de config :
```bash
sudo cat /etc/cloudflared/config.yml 2>/dev/null \
  || cat ~/.cloudflared/config.yml 2>/dev/null
```

Ajoute les routes dans la section `ingress:` (avant le catch-all final `service: http_status:404`) :

```yaml
ingress:
  # … routes existantes …

  - hostname: insituadmin.futursimple.club
    service: http://127.0.0.1:8081       # ← EDITOR_PORT
  - hostname: insituplay.futursimple.club
    service: http://127.0.0.1:8082       # ← APPRENANT_PORT
  - hostname: insitu.futursimple.club
    service: http://127.0.0.1:8082       # ← APPRENANT_PORT (même container, sert la landing)
  - hostname: insitupb.futursimple.club
    service: http://127.0.0.1:8092       # ← POCKETBASE_PORT
    originRequest:
      noTLSVerify: true                  # PB est en HTTP local, cloudflare gère le TLS public

  # Catch-all
  - service: http_status:404
```

Ne pas oublier de pointer les DNS dans Cloudflare (côté dashboard) vers le tunnel pour chacun des 4 hostnames. Demander à l'utilisateur si tu n'es pas sûr de quel tunnel ID utiliser.

Recharger cloudflared :
```bash
sudo systemctl restart cloudflared
# Ou si géré différemment, adapter
```

### 5C — Reverse proxy classique (Traefik, nginx, Caddy…)

Pas de tunnel : le proxy de l'infra porte le HTTPS et renvoie chaque nom de domaine vers le port local du service (`EDITOR_PORT`, `APPRENANT_PORT` pour l'apprenant **et** la page d'accueil, `POCKETBASE_PORT`). Sauvegarder sa configuration avant d'y toucher, et suivre la façon dont l'infra déclare déjà ses autres sites (labels Traefik, fichiers nginx, Caddyfile).

- **Taille des envois** : jusqu'à 50 Mo par fichier (médiathèque, fiches). Sous nginx : `client_max_body_size 60m;` sur l'hôte PocketBase (Caddy et Traefik n'ont pas de limite par défaut).
- **Console d'admin** : elle utilise un flux temps réel (`/api/realtime`). Sous nginx : `proxy_buffering off;` et `proxy_read_timeout 1h;` sur l'hôte PocketBase.
- **Vraie IP des clients** : le proxy transmet `X-Forwarded-For` ; dans la console PocketBase → *Settings → Application*, déclarer cet en-tête comme en-tête d'IP de confiance, sinon les journaux et la limite de débit ne voient que l'IP du proxy.
- **Proxy sur une autre machine** : `BIND_ADDRESS=0.0.0.0` dans `.env`, et pare-feu n'ouvrant les 3 ports qu'à l'IP du proxy.
- **Console `/_/`** : la réserver aux admins au niveau du proxy (VPN, liste d'IP ou authentification), équivalent de l'étape 8 point 2.

Exemple nginx pour PocketBase (adapter certificats et domaine) :

```nginx
server {
    listen 443 ssl;
    server_name insitupb.exemple.org;
    client_max_body_size 60m;
    location / {
        proxy_pass http://127.0.0.1:8092;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
```

Test public (remplacer les domaines par ceux de l'instance) :
```bash
curl -s https://insitu.futursimple.club/ -o /dev/null -w "HTTP %{http_code}\n"
curl -s https://insituadmin.futursimple.club/ -o /dev/null -w "HTTP %{http_code}\n"
curl -s https://insituplay.futursimple.club/ -o /dev/null -w "HTTP %{http_code}\n"
curl -s https://insitupb.futursimple.club/api/health
```

Les 3 premiers doivent retourner 200, le 4ᵉ doit retourner `{"message":"API is healthy."...}`.

---

## Étape 6 — Premier admin PocketBase

À la première mise en prod, créer le compte super-admin technique de PocketBase :

1. Créer le compte en ligne de commande (PocketBase 0.43 n'affiche plus de formulaire libre sur `/_/` tant qu'aucun superuser n'existe) :
   ```bash
   docker exec insitu-pocketbase /pb/pocketbase superuser upsert --dir=/pb/pb_data admin@exemple.org 'MotDePasseLong'
   ```
   Variante : `docker compose logs pocketbase` affiche au premier démarrage un lien `…/_/#/pbinstall/<jeton>` à ouvrir (remplacer `0.0.0.0:8090` par `https://insitupb.futursimple.club`).
2. Se connecter sur `https://insitupb.futursimple.club/_/`. Ce compte est **séparé** des utilisateurs éditeurs (qui se créent via self-register sur `insituadmin.futursimple.club/login`).
3. Stocker ce mot de passe en lieu sûr (gestionnaire de secrets).

Vérifie ensuite que les collections métier existent : `experiences`, `targets`, `ar_contents`, `quizzes`, `quiz_attempts`, `learners`, `learner_progress`, `app_settings`, `library`. Si elles sont absentes, regarde `docker compose logs pocketbase` pour des erreurs de migration.

Si la démo a été restaurée (étape 3 bis), le compte admin de PocketBase existe déjà : connecte-toi avec ses identifiants de démo et **change le mot de passe** tout de suite (fais de même pour le compte éditeur de démo).

---

## Étape 6 bis — Super admin de l'éditeur et politique d'inscription

1. Sur `https://insituadmin.<domaine>/login`, l'utilisateur crée son compte éditeur avec l'email mis dans `INSITU_SUPERADMINS`.
2. Dans le tableau de bord PocketBase (`/_/` → collection `users`), coche **verified** sur ce compte. La promotion en super admin n'a lieu **que pour un email vérifié** : SSO, ou vérifié ici à la main.
3. Il se reconnecte. Le menu **Administration** apparaît : y choisir la politique d'inscription des éditeurs, `open` (tout le monde), `sso` (connexion unique seulement) ou `closed` (comptes créés par un super admin).

SSO (Authentik, Keycloak, Entra ID…) : facultatif, suivre [docs/SSO-Authentik.md](docs/SSO-Authentik.md). Après un changement de `INSITU_SUPERADMINS` : `docker compose up -d pocketbase`.

Les règles métier côté serveur (quiz corrigés, politique d'inscription, super admins) sont des hooks
dans `server/pocketbase/pb_hooks/`, copiés dans l'image et montés par docker-compose comme les migrations :
après un `git pull`, un `docker compose up -d --build` suffit.

---

## Étape 7 — Test end-to-end production

1. Aller sur `https://insituadmin.futursimple.club/` → page de login.
2. Créer un compte éditeur (self-register).
3. Créer une quête → ajouter une cible (compilation `.mind` dans le navigateur) → ajouter un contenu texte → **Publier**.
4. Copier le lien public → il doit pointer vers `https://insituplay.futursimple.club/e/<slug>`.
5. Ouvrir le lien sur un téléphone → la quête doit charger, autoriser la caméra, scanner.
6. Vérifier `https://insitu.futursimple.club/` → landing affichée, CTA pointe vers `insituadmin.futursimple.club`.
7. Langues : le sélecteur (FR / DE / EN) change l'interface ; un lien `…/e/<slug>?lang=en` ouvre la quête en anglais.

Si une étape échoue → consulter la section Troubleshooting plus bas.

---

## Étape 8 — Sécurisation (recommandée)

1. **Ports limités à la machine** : c'est le défaut (`BIND_ADDRESS=127.0.0.1`). Vérifie avec `docker compose ps` : les ports doivent apparaître en `127.0.0.1:…`, pas en `0.0.0.0:…`.
2. **Console d'admin PocketBase derrière Cloudflare Access.** Dans Zero Trust → Access → Applications → *Self-hosted* : hostname `insitupb.<domaine>`, chemin `_/` (couvre `/_/*`), politique « emails autorisés » limitée aux admins.
   - **Ne protège jamais `/api/*`** : l'éditeur et l'apprenant en ont besoin.
   - Gratuit jusqu'à 50 utilisateurs.
3. **Limite de débit sur la création de cartes apprenants**, seule écriture publique (le limiteur intégré de PocketBase n'est pas configuré : derrière le tunnel il ne verrait qu'une seule IP). Dans Cloudflare → Security → WAF → *Rate limiting rules* :
   - condition : hostname `insitupb.<domaine>`, chemin `/api/collections/learners/records`, méthode `POST` ;
   - seuil : par exemple 20 requêtes par minute et par IP ;
   - action : bloquer.
4. **Sauvegarde quotidienne** de `server/pocketbase/pb_data` : section « Sauvegarde » plus bas.

Les fichiers téléversés peuvent peser jusqu'à 50 Mo : c'est compatible avec la limite de 100 Mo par requête du plan gratuit Cloudflare. `env.js` est servi en `no-store` et n'est donc pas mis en cache par Cloudflare.

---

## Troubleshooting

| Symptôme | Cause probable | Solution |
|---|---|---|
| `docker compose ps` montre un container en `Restarting` | Crash boucle (souvent migration PB ou conflit de port) | `docker compose logs <service>` pour voir l'erreur |
| `Bind for 127.0.0.1:XXXX failed: port is already allocated` | Port déjà pris (étape 2 mal faite) | Adapter le port dans `.env` puis `docker compose up -d` |
| Cloudflare 502 alors que les containers tournent | cloudflared tourne sur une autre machine ou dans un container, et les ports n'écoutent que sur `127.0.0.1` | `BIND_ADDRESS=0.0.0.0` dans `.env`, puis `docker compose --profile prod down` et `up -d` |
| Landing OK mais l'éditeur dit « Failed to fetch » | URL PB mal configurée dans env.js | Vérifier `docker compose exec editor cat /usr/share/nginx/html/env.js` et redémarrer le container après correction de `.env` |
| Mixed content errors dans la console navigateur | PB est en HTTP et l'éditeur/apprenant en HTTPS | PB **doit** être derrière HTTPS (donc derrière cloudflared) avec un sous-domaine dédié |
| Le tracking AR ne démarre pas sur mobile | Le `.mind` n'est pas accessible (CORS ou 404) | Tester `curl https://insitupb.futursimple.club/api/files/...` doit retourner le fichier sans erreur |
| Cloudflare retourne 502 sur un sous-domaine | Le tunnel ne joint pas le port local | Vérifier que `docker compose ps` montre le port mappé sur localhost de la même machine où tourne cloudflared |
| Les changements d'URL ne s'appliquent pas après édit de `.env` | Containers pas redémarrés | `docker compose --profile prod restart editor apprenant` (rebuild pas nécessaire — env.js est régénéré à chaque start) |

---

## Sauvegarde

À mettre dans un cron quotidien :

```bash
#!/bin/bash
cd /chemin/vers/insitu
tar -czf "/backups/insitu/insitu-$(date +%Y-%m-%d).tar.gz" \
  server/pocketbase/pb_data \
  server/pocketbase/pb_migrations \
  .env

# Rétention 14 jours
find /backups/insitu -name "insitu-*.tar.gz" -mtime +14 -delete
```

Demander à l'utilisateur où il veut stocker ces backups (NAS, externe, S3…) si pas déjà décidé.

---

## Mise à jour ultérieure

```bash
cd ~/insitu
git pull          # branche déployée : main
docker compose --profile prod up -d --build
```

Si nouvelles migrations PB → elles s'appliquent automatiquement au prochain démarrage du container `insitu-pocketbase`. Vérifier les logs après pull :

```bash
docker compose logs --tail=50 pocketbase
```

Si une migration échoue, ne pas redémarrer en boucle — vérifier l'état avec l'utilisateur avant d'aller plus loin (la base pourrait être partiellement migrée).

---

## Passer une instance PocketBase 0.22 en 0.43 (une seule fois)

Depuis décembre 2026 le dépôt est en PocketBase 0.43.1. Une instance encore en 0.22 (base créée avant) se convertit **automatiquement** au premier démarrage de la 0.43 : admins → `_superusers`, règles `@request.data` → `@request.body`, codes des cartes apprenants conservés. La conversion est **irréversible** : sauvegarde d'abord.

```bash
docker compose --profile prod stop
tar -czf "pb_data-avant-0.43-$(date +%Y%m%d-%H%M).tar.gz" server/pocketbase/pb_data   # retour arrière = restaurer ceci + l'ancienne image
git pull                                                  # branche contenant la migration 0.43
docker compose --profile prod up -d --build
docker compose logs --tail=30 pocketbase                  # pas d'erreur de migration
```

Puis vérifier : connexion à `<pb>/_/` avec le **même** compte admin (devenu superuser), connexion éditeur, une quête côté apprenant (QR + affiche AR + quiz). Si le SSO était configuré, il l'est désormais dans **Collections → users → Options → OAuth2** (voir `docs/SSO-Authentik.md`) : vérifier qu'il est toujours activé.

Retour arrière : `docker compose --profile prod down`, restaurer l'archive dans `server/pocketbase/pb_data`, revenir au commit précédent (`git checkout ddccef7`, dernier commit en 0.22), `up -d --build`.

Fait sur le home lab (VAVATOR) le 15/12/2026 : 0.22.57 → 0.43.1 sans perte (comptes, quête de démo, médias, progression). Testé après bascule avec les comptes existants : connexions admin / démo / super admin, parcours apprenant complet (QR, affiches AR, quiz notés, carte), écrans de l'éditeur, changement de mot de passe. Sauvegarde d'avant bascule : `F:\insitulearn-backups\pb_data-prod-0.22.57-20261215.tar.gz`.

---

## Préproduction sur la même machine (optionnel)

Pour tester une montée de version sur une **copie** de la prod, sans toucher à la prod : un second checkout (ex. `git worktree add ../insitulearn-preprod main`), un `.env.preprod` (gitignoré) avec d'autres ports et URLs, et `docker-compose.preprod.yml` qui renomme les containers en `insitu-preprod-*`.

```bash
cd ../insitulearn-preprod
cp ../insitulearn/.env .env.preprod      # puis changer : ports 18092 / 18081 / 18082, URLs *-preprod
(cd ../insitulearn && docker compose --profile prod stop pocketbase)    # coupure de quelques secondes : copie cohérente
cp -r ../insitulearn/server/pocketbase/pb_data server/pocketbase/pb_data
(cd ../insitulearn && docker compose --profile prod start pocketbase)
docker compose -p insitu-preprod --env-file .env.preprod -f docker-compose.yml -f docker-compose.preprod.yml --profile prod up -d --build
```

Dans Cloudflare, 3 hostnames de plus (type HTTP) : `insituadmin-preprod` → `127.0.0.1:18081`, `insituplay-preprod` → `127.0.0.1:18082`, `insitupb-preprod` → `127.0.0.1:18092`. Les comptes sont ceux de la prod au moment de la copie. Arrêt : même commande avec `down` au lieu de `up -d --build`.

---

## Déplacer l'instance vers une autre machine (ex. VM du sysadmin)

Toute l'instance tient dans **le repo + `.env` + `server/pocketbase/pb_data`**. Rien d'autre n'est propre à la machine : pas de chemin absolu, ports et domaines dans `.env`, tunnel au niveau de l'OS.

Sur l'ancienne machine :

```bash
docker compose --profile prod stop        # base figée et cohérente avant la copie
tar -czf insitu-migration.tar.gz .env server/pocketbase/pb_data
```

Sur la nouvelle (Linux) : cloner le repo sur la même branche, extraire l'archive à la racine **avant** le premier démarrage, puis :

1. `.env` : changer les 3 URL publiques si le domaine change ; changer les ports si l'étape 2 montre un conflit. `BIND_ADDRESS=127.0.0.1` si cloudflared tourne sur la VM elle-même ; `0.0.0.0` s'il tourne sur une autre machine ou dans un container (et alors filtrer au pare-feu).
2. `docker compose --profile prod up -d --build`, puis tests de l'étape 4.
3. Tunnel : 5A (token, dashboard) ou 5B (`config.yml`, `systemctl restart cloudflared`). Si les **mêmes** hostnames passent sur la VM, retirer d'abord les Public Hostnames du tunnel de l'ancienne machine (ou stopper son cloudflared), sinon deux origines répondent.
4. Tests publics de l'étape 5, puis arrêter définitivement l'ancienne instance (`docker compose --profile prod down`).

Si le domaine change : les QR codes déjà imprimés pointent vers l'ancien domaine. Garder une redirection de l'ancien hostname `insituplay` vers le nouveau (règle de redirection Cloudflare), ou réimprimer.

Le cours eXeLearning qui accompagne l'outil se déplace à part : le fichier `.elpx` s'importe dans n'importe quel eXeLearning 4 (Fichier → Ouvrir). Ses deux liens vers l'instance (éditeur, quête de démo) sont deux constantes en tête de `course.js` dans le dossier du cours : les changer et reconstruire. Le thème « Skilltech — Chapters » doit être installé sur l'eXeLearning cible (sinon le cours s'affiche avec le thème de base).

---

## Garde-fous pour Claude

- **Avant de killer un container existant** (autre que ceux de ce projet), demander confirmation. Le home lab peut héberger d'autres services dépendants.
- **Ne pas modifier `/etc/cloudflared/config.yml` sans backup** : `sudo cp /etc/cloudflared/config.yml /etc/cloudflared/config.yml.bak.$(date +%s)` avant édition.
- **Ne pas exposer PocketBase en clair sur Internet** sans HTTPS. Toujours derrière le tunnel.
- **Si le port `.env` change**, faire `docker compose --profile prod down` puis `up -d` (pas juste restart) pour que Docker republie les bind.
- En cas de doute → lire `README.md` et `CLAUDE.md` à la racine du repo.
