/// <reference path="../pb_data/types.d.ts" />

/**
 * Super admins + app settings.
 *
 * A super admin is a `users` record with role = "admin" (bootstrapped from the
 * INSITU_SUPERADMINS env var — verified emails only — or promoted by another super admin,
 * see pb_hooks/insitu_auth.pb.js). They can read and edit every quest, manage editor roles
 * and the sign-up policy. `@request.auth.collectionName = 'users'` guards every check so a
 * learner token can never match.
 *
 * `app_settings` is a singleton (id "insitusettings1") holding the editor sign-up policy:
 *   open   → anyone may create an editor account (email + password, or SSO)
 *   sso    → accounts are created on first SSO login only (password sign-up refused)
 *   closed → no self sign-up at all; super admins create accounts
 */
const ADMIN = "(@request.auth.collectionName = 'users' && @request.auth.role = 'admin')";
const OWNER_EXP = "experience.createdBy = @request.auth.id";
const SAME = (field) => `(@request.data.${field}:isset = false || @request.data.${field} = ${field})`;
const PUBLISHED_EXP = "experience.status = 'published' && experience.isPublic = true";

function setRules(dao, name, rules) {
  const c = dao.findCollectionByNameOrId(name);
  Object.keys(rules).forEach((k) => { c[k] = rules[k]; });
  dao.saveCollection(c);
}

migrate(
  (db) => {
    const dao = new Dao(db);

    setRules(dao, "users", {
      listRule: `id = @request.auth.id || ${ADMIN}`,
      viewRule: `id = @request.auth.id || ${ADMIN}`,
      // Sign-up policy (open / sso / closed) is enforced by a hook; super admins may set a role
      createRule: `@request.data.role:isset = false || ${ADMIN}`,
      updateRule: `(id = @request.auth.id && @request.data.role:isset = false) || ${ADMIN}`,
      deleteRule: `id = @request.auth.id || ${ADMIN}`,
    });

    setRules(dao, "experiences", {
      listRule: `(status = 'published' && isPublic = true) || createdBy = @request.auth.id || ${ADMIN}`,
      viewRule: `(status = 'published' && isPublic = true) || createdBy = @request.auth.id || ${ADMIN}`,
      createRule: "@request.auth.collectionName = 'users' && @request.data.createdBy = @request.auth.id",
      // Super admins may also transfer a quest to another editor (createdBy)
      updateRule: `(createdBy = @request.auth.id && (@request.data.createdBy:isset = false || @request.data.createdBy = @request.auth.id)) || ${ADMIN}`,
      deleteRule: `createdBy = @request.auth.id || ${ADMIN}`,
    });

    setRules(dao, "targets", {
      listRule: `(${PUBLISHED_EXP} && isActive = true) || ${OWNER_EXP} || ${ADMIN}`,
      viewRule: `(${PUBLISHED_EXP} && isActive = true) || ${OWNER_EXP} || ${ADMIN}`,
      createRule: `@request.auth.collectionName = 'users' && (${OWNER_EXP} || ${ADMIN})`,
      updateRule: `(${OWNER_EXP} || ${ADMIN}) && ${SAME("experience")}`,
      deleteRule: `${OWNER_EXP} || ${ADMIN}`,
    });

    setRules(dao, "ar_contents", {
      listRule: `(${PUBLISHED_EXP} && isVisible = true) || ${OWNER_EXP} || ${ADMIN}`,
      viewRule: `(${PUBLISHED_EXP} && isVisible = true) || ${OWNER_EXP} || ${ADMIN}`,
      createRule: `@request.auth.collectionName = 'users' && (${OWNER_EXP} || ${ADMIN}) && target.experience = experience`,
      updateRule: `(${OWNER_EXP} || ${ADMIN}) && ${SAME("experience")} && ${SAME("target")}`,
      deleteRule: `${OWNER_EXP} || ${ADMIN}`,
    });

    setRules(dao, "quizzes", {
      listRule: `${OWNER_EXP} || ${ADMIN}`,
      viewRule: `${OWNER_EXP} || ${ADMIN}`,
      createRule: `@request.auth.collectionName = 'users' && (${OWNER_EXP} || ${ADMIN}) && target.experience = experience`,
      updateRule: `(${OWNER_EXP} || ${ADMIN}) && ${SAME("experience")} && ${SAME("target")}`,
      deleteRule: `${OWNER_EXP} || ${ADMIN}`,
    });

    setRules(dao, "quiz_attempts", {
      listRule: `learner = @request.auth.id || ${OWNER_EXP} || ${ADMIN}`,
      viewRule: `learner = @request.auth.id || ${OWNER_EXP} || ${ADMIN}`,
      deleteRule: `${OWNER_EXP} || ${ADMIN}`,
    });

    setRules(dao, "learner_progress", {
      listRule: `learner = @request.auth.id || ${OWNER_EXP} || ${ADMIN}`,
      viewRule: `learner = @request.auth.id || ${OWNER_EXP} || ${ADMIN}`,
    });

    const settings = new Collection({
      "name": "app_settings",
      "type": "base",
      "system": false,
      "schema": [
        { "name": "signupMode", "type": "select", "required": true, "options": { "maxSelect": 1, "values": ["open", "sso", "closed"] } }
      ],
      "listRule": ADMIN,
      "viewRule": ADMIN,
      "createRule": null,
      "updateRule": ADMIN,
      "deleteRule": null
    });
    dao.saveCollection(settings);

    const record = new Record(settings);
    record.setId("insitusettings1");
    record.set("signupMode", "open"); // unchanged behaviour until a super admin decides otherwise
    dao.saveRecord(record);
  },
  (db) => {
    const dao = new Dao(db);
    try { dao.deleteCollection(dao.findCollectionByNameOrId("app_settings")); } catch (_) { /* ignore */ }

    // Restore the rules of 1700000003 / 1700000006 / 1700000007
    setRules(dao, "users", {
      listRule: "id = @request.auth.id",
      viewRule: "id = @request.auth.id",
      createRule: "@request.data.role:isset = false",
      updateRule: "id = @request.auth.id && @request.data.role:isset = false",
      deleteRule: "id = @request.auth.id",
    });
    setRules(dao, "experiences", {
      listRule: "(status = 'published' && isPublic = true) || createdBy = @request.auth.id",
      viewRule: "(status = 'published' && isPublic = true) || createdBy = @request.auth.id",
      createRule: "@request.auth.id != '' && @request.data.createdBy = @request.auth.id",
      updateRule: "createdBy = @request.auth.id && (@request.data.createdBy:isset = false || @request.data.createdBy = @request.auth.id)",
      deleteRule: "createdBy = @request.auth.id",
    });
    setRules(dao, "targets", {
      listRule: `(${PUBLISHED_EXP} && isActive = true) || ${OWNER_EXP}`,
      viewRule: `(${PUBLISHED_EXP} && isActive = true) || ${OWNER_EXP}`,
      createRule: `@request.auth.id != '' && ${OWNER_EXP}`,
      updateRule: `${OWNER_EXP} && ${SAME("experience")}`,
      deleteRule: OWNER_EXP,
    });
    setRules(dao, "ar_contents", {
      listRule: `(${PUBLISHED_EXP} && isVisible = true) || ${OWNER_EXP}`,
      viewRule: `(${PUBLISHED_EXP} && isVisible = true) || ${OWNER_EXP}`,
      createRule: `@request.auth.id != '' && ${OWNER_EXP} && target.experience = experience`,
      updateRule: `${OWNER_EXP} && ${SAME("experience")} && ${SAME("target")}`,
      deleteRule: OWNER_EXP,
    });
    setRules(dao, "quizzes", {
      listRule: OWNER_EXP,
      viewRule: OWNER_EXP,
      createRule: `@request.auth.id != '' && ${OWNER_EXP} && target.experience = experience`,
      updateRule: `${OWNER_EXP} && ${SAME("experience")} && ${SAME("target")}`,
      deleteRule: OWNER_EXP,
    });
    setRules(dao, "quiz_attempts", {
      listRule: `learner = @request.auth.id || ${OWNER_EXP}`,
      viewRule: `learner = @request.auth.id || ${OWNER_EXP}`,
      deleteRule: OWNER_EXP,
    });
    setRules(dao, "learner_progress", {
      listRule: `learner = @request.auth.id || ${OWNER_EXP}`,
      viewRule: `learner = @request.auth.id || ${OWNER_EXP}`,
    });
  }
);
