/// <reference path="../pb_data/types.d.ts" />

/**
 * Interface language of an editor (FR / DE / EN), so the editor opens in the same language on
 * every device. Empty = follow the browser. Learners have no account field: their choice lives
 * in their browser (localStorage) like their card.
 */
migrate(
  (db) => {
    const dao = new Dao(db);
    const users = dao.findCollectionByNameOrId("users");
    users.schema.addField(new SchemaField({
      "name": "language", "type": "text", "required": false, "options": { "min": null, "max": 2, "pattern": "^(fr|de|en)?$" }
    }));
    return dao.saveCollection(users);
  },
  (db) => {
    const dao = new Dao(db);
    const users = dao.findCollectionByNameOrId("users");
    const f = users.schema.getFieldByName("language");
    if (f) users.schema.removeField(f.id);
    return dao.saveCollection(users);
  }
);
