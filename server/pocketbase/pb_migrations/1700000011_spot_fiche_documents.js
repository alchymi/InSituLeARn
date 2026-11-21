/// <reference path="../pb_data/types.d.ts" />

/**
 * "Fiche à collecter" + documents.
 *  - ar_contents.placement : "" / "scene" = content shown on the spot (AR scene, or the 2D sheet of
 *                            a QR spot) ; "fiche" = item of the spot's info sheet, collected by the
 *                            learner on discovery and kept in their collection (never in the AR scene).
 *  - type "document"       : any file (PDF, Office, ZIP…) uploaded in `document`, OR a link in
 *                            `embedUrl`. Opened / downloaded by the learner, never rendered inline.
 *  - ar_contents.document  : any MIME type, 50 MB. PocketBase serves files whose type is not in its
 *                            inline allowlist as attachments, with a sandboxing CSP (see rules.spec.ts).
 * Rules are unchanged: these are plain fields of ar_contents (owner-scoped writes, public read of
 * published quests).
 */
migrate(
  (db) => {
    const dao = new Dao(db);
    const collection = dao.findCollectionByNameOrId("ar_contents");

    // Mutate SchemaField options in place (spreading breaks Go marshaling)
    const typeField = collection.schema.getFieldByName("type");
    typeField.options.values = ["text", "image", "model3d", "embed", "info", "video", "audio", "document"];

    collection.schema.addField(new SchemaField({
      "name": "placement", "type": "select", "required": false,
      "options": { "maxSelect": 1, "values": ["scene", "fiche"] }
    }));
    collection.schema.addField(new SchemaField({
      "name": "document", "type": "file", "required": false,
      "options": { "maxSelect": 1, "maxSize": 52428800, "mimeTypes": [], "thumbs": [], "protected": false }
    }));

    return dao.saveCollection(collection);
  },
  (db) => {
    const dao = new Dao(db);
    const collection = dao.findCollectionByNameOrId("ar_contents");

    const typeField = collection.schema.getFieldByName("type");
    typeField.options.values = ["text", "image", "model3d", "embed", "info", "video", "audio"];
    ["placement", "document"].forEach((name) => {
      const f = collection.schema.getFieldByName(name);
      if (f) collection.schema.removeField(f.id);
    });

    return dao.saveCollection(collection);
  }
);
