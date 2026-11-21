/// <reference path="../pb_data/types.d.ts" />

/**
 * Editor "Médias" and "Paramètres" pages.
 *
 *  - `library` : personal media library of an editor (any file, 50 MB). Private to its owner
 *                (super admins may read / delete for moderation). Files are reused in contents
 *                by copying them (the editor downloads then re-uploads), so deleting a library
 *                item never breaks a quest.
 *  - users.default* : identity applied to the editor's NEW quests (template, brand colour,
 *                organisation name, logo) — same validation as the experiences fields.
 */
const ADMIN = "(@request.auth.collectionName = 'users' && @request.auth.role = 'admin')";

migrate(
  (db) => {
    const dao = new Dao(db);
    const users = dao.findCollectionByNameOrId("users");

    users.schema.addField(new SchemaField({
      "name": "defaultTheme", "type": "text", "required": false, "options": { "min": null, "max": 40, "pattern": "^[a-z0-9-]*$" }
    }));
    users.schema.addField(new SchemaField({
      "name": "defaultBrandColor", "type": "text", "required": false, "options": { "min": null, "max": 7, "pattern": "^(#[0-9a-fA-F]{6})?$" }
    }));
    users.schema.addField(new SchemaField({
      "name": "defaultBrandName", "type": "text", "required": false, "options": { "min": null, "max": 80, "pattern": "" }
    }));
    users.schema.addField(new SchemaField({
      "name": "defaultLogo", "type": "file", "required": false,
      "options": { "maxSelect": 1, "maxSize": 2097152, "mimeTypes": ["image/png", "image/jpeg", "image/webp", "image/svg+xml"], "thumbs": [] }
    }));
    dao.saveCollection(users);

    const library = new Collection({
      "name": "library",
      "type": "base",
      "system": false,
      "schema": [
        { "name": "owner", "type": "relation", "required": true,
          "options": { "collectionId": users.id, "cascadeDelete": true, "minSelect": 1, "maxSelect": 1 } },
        { "name": "title", "type": "text", "required": false, "options": { "max": 200 } },
        { "name": "file", "type": "file", "required": true,
          "options": { "maxSelect": 1, "maxSize": 52428800, "mimeTypes": [], "thumbs": [], "protected": false } }
      ],
      "indexes": ["CREATE INDEX `idx_library_owner` ON `library` (`owner`)"],
      "listRule": `owner = @request.auth.id || ${ADMIN}`,
      "viewRule": `owner = @request.auth.id || ${ADMIN}`,
      "createRule": "@request.auth.collectionName = 'users' && @request.data.owner = @request.auth.id",
      "updateRule": "owner = @request.auth.id && (@request.data.owner:isset = false || @request.data.owner = owner)",
      "deleteRule": `owner = @request.auth.id || ${ADMIN}`
    });
    return dao.saveCollection(library);
  },
  (db) => {
    const dao = new Dao(db);
    try { dao.deleteCollection(dao.findCollectionByNameOrId("library")); } catch (_) { /* already gone */ }
    const users = dao.findCollectionByNameOrId("users");
    ["defaultTheme", "defaultBrandColor", "defaultBrandName", "defaultLogo"].forEach((name) => {
      const f = users.schema.getFieldByName(name);
      if (f) users.schema.removeField(f.id);
    });
    return dao.saveCollection(users);
  }
);
