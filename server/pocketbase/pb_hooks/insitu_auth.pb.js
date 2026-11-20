/// <reference path="../pb_data/types.d.ts" />

/**
 * Editor authentication policy — provider agnostic.
 *
 * Identity providers (OIDC → Authentik, Keycloak…, Microsoft Entra, Google, …) are configured
 * in the PocketBase dashboard (Settings → Auth providers); the editor login page lists
 * whatever is enabled. These hooks only enforce InSitu's policy on top of it.
 */

// Public: what the editor login page needs besides listAuthMethods().
routerAdd("GET", "/api/insitu/auth-config", (c) => {
  const lib = require(`${__hooks}/lib/auth.js`);
  return c.json(200, { signupMode: lib.signupMode() });
});

// Classic sign-up (POST /api/collections/users/records): refused unless the policy is "open".
// PocketBase dashboard admins and InSitu super admins can always create accounts.
onRecordBeforeCreateRequest((e) => {
  const lib = require(`${__hooks}/lib/auth.js`);
  const info = $apis.requestInfo(e.httpContext);
  if (info.admin || lib.isSuperAdmin(info.authRecord)) return;
  const mode = lib.signupMode();
  if (mode === "sso") throw new ForbiddenError("Inscription par mot de passe désactivée : utilise la connexion SSO.");
  if (mode === "closed") throw new ForbiddenError("Les inscriptions sont fermées : demande un compte à un administrateur.");
}, "users");

// First SSO login of an unknown user creates the account — unless sign-ups are closed.
onRecordBeforeAuthWithOAuth2Request((e) => {
  if (!e.isNewRecord) return;
  const lib = require(`${__hooks}/lib/auth.js`);
  if (lib.signupMode() === "closed") throw new ForbiddenError("Compte inconnu : demande un accès à un administrateur.");
}, "users");

// Every successful sign-in / refresh (runs before the auth response is sent):
//  - SSO accounts get the identity provider's name, emails become visible to super admins;
//  - super admins listed in INSITU_SUPERADMINS are promoted (verified emails only).
onRecordAuthRequest((e) => {
  const lib = require(`${__hooks}/lib/auth.js`);
  lib.normalizeEditor(e.record, e.meta);
  lib.promoteIfListed(e.record);
}, "users");
