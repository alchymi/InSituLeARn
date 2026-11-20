/// <reference path="../pb_data/types.d.ts" />

/**
 * Harden API rules before production.
 *
 * Problem: update rules only checked ownership of the record *as stored*, never the
 * submitted values. With self-register open, anyone could create an account, create
 * their own content, then PATCH its `experience` / `target` relation to point into
 * somebody else's published experience → content injected into another author's AR
 * experience (cross-tenant). Same issue for `createdBy` on experiences, and for
 * `users.role` (self-escalation, harmless today but a trap for later).
 *
 * Fix:
 *  - experiences : createdBy must be the caller on create, and cannot be changed on update
 *  - targets     : `experience` cannot be changed on update
 *  - ar_contents : on create, `target` must belong to the same `experience`;
 *                  on update, neither `experience` nor `target` can be changed
 *  - users       : `role` cannot be set through the public API (admins still can)
 *
 * Covered by e2e/tests/rules.spec.ts.
 */
migrate(
  (db) => {
    const dao = new Dao(db);

    const experiences = dao.findCollectionByNameOrId("experiences");
    experiences.createRule = "@request.auth.id != '' && @request.data.createdBy = @request.auth.id";
    experiences.updateRule =
      "createdBy = @request.auth.id && (@request.data.createdBy:isset = false || @request.data.createdBy = @request.auth.id)";
    dao.saveCollection(experiences);

    const targets = dao.findCollectionByNameOrId("targets");
    targets.updateRule =
      "experience.createdBy = @request.auth.id && (@request.data.experience:isset = false || @request.data.experience = experience)";
    dao.saveCollection(targets);

    const arContents = dao.findCollectionByNameOrId("ar_contents");
    arContents.createRule =
      "@request.auth.id != '' && experience.createdBy = @request.auth.id && target.experience = experience";
    arContents.updateRule =
      "experience.createdBy = @request.auth.id" +
      " && (@request.data.experience:isset = false || @request.data.experience = experience)" +
      " && (@request.data.target:isset = false || @request.data.target = target)";
    dao.saveCollection(arContents);

    const users = dao.findCollectionByNameOrId("users");
    users.createRule = "@request.data.role:isset = false";
    users.updateRule = "id = @request.auth.id && @request.data.role:isset = false";
    dao.saveCollection(users);
  },
  (db) => {
    // Down — restore the rules from 1700000000_init_collections.js
    const dao = new Dao(db);

    const experiences = dao.findCollectionByNameOrId("experiences");
    experiences.createRule = "@request.auth.id != ''";
    experiences.updateRule = "createdBy = @request.auth.id";
    dao.saveCollection(experiences);

    const targets = dao.findCollectionByNameOrId("targets");
    targets.updateRule = "experience.createdBy = @request.auth.id";
    dao.saveCollection(targets);

    const arContents = dao.findCollectionByNameOrId("ar_contents");
    arContents.createRule = "@request.auth.id != '' && experience.createdBy = @request.auth.id";
    arContents.updateRule = "experience.createdBy = @request.auth.id";
    dao.saveCollection(arContents);

    const users = dao.findCollectionByNameOrId("users");
    users.createRule = "";
    users.updateRule = "id = @request.auth.id";
    dao.saveCollection(users);
  }
);
