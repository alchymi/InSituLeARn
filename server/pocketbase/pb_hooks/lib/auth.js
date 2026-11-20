/// <reference path="../../pb_data/types.d.ts" />

/** Auth helpers for ../insitu_auth.pb.js (loaded with require() inside each handler). */

const SETTINGS_ID = "insitusettings1";

/** Editor sign-up policy: "open" | "sso" | "closed" (app_settings singleton). */
function signupMode() {
  try {
    const mode = $app.dao().findRecordById("app_settings", SETTINGS_ID).getString("signupMode");
    return mode === "sso" || mode === "closed" ? mode : "open";
  } catch (_) {
    return "open";
  }
}

function isSuperAdmin(record) {
  return !!record && record.collection().name === "users" && record.getString("role") === "admin";
}

/** Emails listed in INSITU_SUPERADMINS (comma separated), lower-cased. */
function listedSuperAdmins() {
  return ($os.getenv("INSITU_SUPERADMINS") || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0);
}

/**
 * Promote a listed editor to super admin. Only for VERIFIED emails: an SSO login (email
 * verified by the identity provider) or an account verified in the PocketBase dashboard —
 * otherwise anyone could self-register an unverified account with the boss's email.
 */
function promoteIfListed(record) {
  if (!record || record.getString("role") === "admin" || !record.verified()) return false;
  if (listedSuperAdmins().indexOf(record.email().toLowerCase()) < 0) return false;
  record.set("role", "admin");
  $app.dao().saveRecord(record);
  return true;
}

/**
 * Tidy an editor account at sign-in:
 *  - SSO accounts: PocketBase 0.22 does not copy the identity provider's name → take it from
 *    the OAuth2 user (`meta`) when the account has none;
 *  - make the email visible — the users view rule already restricts reading an account to
 *    its owner and super admins, who need it on the admin console.
 */
function normalizeEditor(record, meta) {
  let changed = false;
  const ssoName = meta && (meta.name || meta.username);
  if (!record.getString("name") && ssoName) {
    record.set("name", String(ssoName).slice(0, 80));
    changed = true;
  }
  if (!record.emailVisibility()) {
    record.setEmailVisibility(true);
    changed = true;
  }
  if (changed) $app.dao().saveRecord(record);
}

module.exports = { signupMode, isSuperAdmin, listedSuperAdmins, promoteIfListed, normalizeEditor };
