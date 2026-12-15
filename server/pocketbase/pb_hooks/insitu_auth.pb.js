/// <reference path="../pb_data/types.d.ts" />

/**
 * Editor authentication policy — provider agnostic. (PocketBase ≥ 0.23 JSVM API.)
 *
 * Identity providers (OIDC → Authentik, Keycloak…, Microsoft Entra, Google, …) are configured
 * per collection in the PocketBase dashboard (users → Options → OAuth2); the editor login page
 * lists whatever is enabled. These hooks only enforce InSitu's policy on top of it.
 * Every handler must call e.next() to let PocketBase continue (or throw to stop it).
 */

// Public: what the editor login page needs besides listAuthMethods().
routerAdd("GET", "/api/insitu/auth-config", (e) => {
  const lib = require(`${__hooks}/lib/auth.js`);
  return e.json(200, { signupMode: lib.signupMode() });
});

// Classic sign-up (POST /api/collections/users/records): refused unless the policy is "open".
// PocketBase superusers and InSitu super admins can always create accounts.
// Since PocketBase 0.23 the account created at a first SSO login also goes through this hook
// (request context "oauth2"): that case is governed by onRecordAuthWithOAuth2Request below.
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/lib/auth.js`);
  if (e.requestInfo().context === "oauth2") return e.next();
  if (e.hasSuperuserAuth() || lib.isSuperAdmin(e.auth)) return e.next();
  const mode = lib.signupMode();
  if (mode === "sso") throw new ForbiddenError("Inscription par mot de passe désactivée : utilise la connexion SSO.");
  if (mode === "closed") throw new ForbiddenError("Les inscriptions sont fermées : demande un compte à un administrateur.");
  return e.next();
}, "users");

// First SSO login of an unknown user creates the account — unless sign-ups are closed.
onRecordAuthWithOAuth2Request((e) => {
  if (e.isNewRecord) {
    const lib = require(`${__hooks}/lib/auth.js`);
    if (lib.signupMode() === "closed") throw new ForbiddenError("Compte inconnu : demande un accès à un administrateur.");
  }
  return e.next();
}, "users");

// Every successful sign-in / refresh (before the auth response is sent, i.e. before e.next()):
//  - SSO accounts get the identity provider's name, emails become visible to super admins;
//  - super admins listed in INSITU_SUPERADMINS are promoted (verified emails only).
onRecordAuthRequest((e) => {
  const lib = require(`${__hooks}/lib/auth.js`);
  lib.normalizeEditor(e.record, e.meta);
  lib.promoteIfListed(e.record);
  return e.next();
}, "users");
