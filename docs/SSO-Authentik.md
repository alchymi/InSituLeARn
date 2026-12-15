# Brancher un SSO (Authentik) sur l'éditeur InSitu

L'éditeur est **agnostique du fournisseur d'identité** : sa page de connexion affiche un bouton pour
chaque fournisseur OAuth2 / OpenID Connect activé dans PocketBase (et le formulaire email + mot de passe
seulement s'il est activé). Brancher Authentik (ou Keycloak, Microsoft Entra ID, Google, Okta…) se fait
donc **uniquement par configuration**, sans toucher au code.

> Les apprenants ne sont pas concernés : ils restent anonymes (carte apprenant).
> PocketBase ne gère pas SAML : passer par OIDC (Authentik sait faire le pont SAML → OIDC).

## 1. Côté Authentik

1. **Applications → Providers → Create → OAuth2/OpenID Provider**
   - *Name* : `InSitu`
   - *Authorization flow* : celui de ton instance (consentement implicite ou explicite)
   - *Client type* : **Confidential** — note le *Client ID* et le *Client Secret*
   - *Redirect URIs* : `https://<URL publique de PocketBase>/api/oauth2-redirect`
     (ex. `https://insitupb.futursimple.club/api/oauth2-redirect`, en mode *strict*)
   - *Scopes* : `openid`, `email`, `profile` (mappings par défaut)
2. **Applications → Create** : *Name* `InSitu AR`, *Slug* `insitu`, *Provider* = celui créé ci-dessus.
   Pour restreindre l'accès à un groupe (ex. « formateurs »), ajoute une *policy binding* sur l'application.
3. Endpoints à reporter dans PocketBase (remplacer `auth.example.com`) :

   | Champ PocketBase | URL Authentik |
   |---|---|
   | Auth URL | `https://auth.example.com/application/o/authorize/` |
   | Token URL | `https://auth.example.com/application/o/token/` |
   | User API URL | `https://auth.example.com/application/o/userinfo/` |

   (Vérifiables dans `https://auth.example.com/application/o/insitu/.well-known/openid-configuration`.)

## 2. Côté PocketBase

1. Ouvre le tableau de bord `https://<URL PocketBase>/_/` → **Collections → users → ⚙ (Edit collection) → Options → OAuth2** : active OAuth2, puis **Add provider → OpenID Connect (oidc)** (depuis PocketBase 0.23 les fournisseurs se règlent par collection, plus dans *Settings*).
2. Active-le et remplis : *Client ID*, *Client secret*, *Display name* `Authentik` (texte du bouton
   « Continuer avec Authentik »), les trois URLs ci-dessus, **Support PKCE : oui**. Enregistre.
3. (Optionnel) Pour imposer le SSO : **Collections → users → ⚙ Options** → désactive *Email/Password*.
   Le formulaire disparaît alors de la page de connexion.

## 3. Côté InSitu

1. **Super admins** : liste leurs emails dans `.env` puis redémarre PocketBase :
   ```env
   INSITU_SUPERADMINS=alice@entreprise.fr,bob@entreprise.fr
   ```
   ```bash
   docker compose up -d pocketbase
   ```
   À leur prochaine connexion SSO, ces comptes deviennent super admin. La promotion n'a lieu que si
   l'email est **vérifié** (c'est le cas d'un email transmis par le fournisseur SSO avec
   `email_verified: true`, ou d'un compte marqué vérifié dans le tableau de bord PocketBase) : sinon
   n'importe qui pourrait créer un compte non vérifié avec l'adresse du responsable.
2. Dans l'éditeur → **Administration → Inscriptions des éditeurs** :
   - **Ouvertes** : tout le monde peut créer un compte (mot de passe ou SSO) ;
   - **SSO uniquement** : comptes créés à la première connexion SSO, inscription par mot de passe refusée ;
   - **Fermées** : aucune inscription, même en SSO — seuls les comptes existants se connectent.
3. La console d'administration permet aussi de changer les rôles (éditeur / super admin) et de
   transférer une quête à un autre éditeur (départ d'un formateur…).

## Vérifier

- La page de connexion de l'éditeur affiche « Continuer avec Authentik ».
- Après connexion, le compte apparaît dans *Administration → Comptes éditeurs* **avec son email et
  « Email vérifié : oui »**. S'il n'a pas d'email, le fournisseur envoie `email_verified: false` :
  PocketBase ignore alors l'email (mesure de sécurité) — corrige le *property mapping* `email` côté
  Authentik pour qu'il renvoie `email_verified: true` pour les adresses que tu gères.

## Sécurité

- PocketBase **0.43.1** inclut le correctif de **CVE-2026-44166** (détournement de compte via la
  liaison automatique OAuth2).
- Le *Client Secret* ne doit jamais être commité : il vit uniquement dans le tableau de bord PocketBase
  (stocké dans `pb_data`, donc inclus dans les sauvegardes — à protéger en conséquence).
- Le parcours complet est couvert par les tests e2e (`e2e/tests/auth.spec.ts`) avec un fournisseur
  OIDC simulé (`e2e/scripts/mock-oidc.mjs`).
