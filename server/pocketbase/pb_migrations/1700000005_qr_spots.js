/// <reference path="../pb_data/types.d.ts" />

/**
 * QR spots.
 *
 * A "spot" (collection `targets`) is now either:
 *  - kind = "image" (default, also when empty): AR image target, needs `sourceImage`;
 *  - kind = "qr": unlocked by scanning a printed QR code — no image, no .mind.
 * `sourceImage` / `compiledTarget` therefore become optional (the per-target .mind is
 * no longer produced: the runtime only uses the merged `experiences.compiledTargets`).
 *
 * `experiences.compiledTargetIds` (json array of target ids) records the exact order of
 * the targets compiled into `compiledTargets`, so the learner app maps MindAR anchor
 * index → spot without having to recompute (and possibly disagree on) the order.
 */
migrate(
  (db) => {
    const dao = new Dao(db);

    const targets = dao.findCollectionByNameOrId("targets");
    targets.schema.addField(new SchemaField({
      "system": false,
      "name": "kind",
      "type": "select",
      "required": false,
      "options": { "maxSelect": 1, "values": ["image", "qr"] }
    }));
    targets.schema.getFieldByName("sourceImage").required = false;
    targets.schema.getFieldByName("compiledTarget").required = false;
    dao.saveCollection(targets);

    const experiences = dao.findCollectionByNameOrId("experiences");
    experiences.schema.addField(new SchemaField({
      "system": false,
      "name": "compiledTargetIds",
      "type": "json",
      "required": false,
      "options": { "maxSize": 200000 }
    }));
    return dao.saveCollection(experiences);
  },
  (db) => {
    const dao = new Dao(db);

    const targets = dao.findCollectionByNameOrId("targets");
    const kind = targets.schema.getFieldByName("kind");
    if (kind) targets.schema.removeField(kind.id);
    targets.schema.getFieldByName("sourceImage").required = true;
    targets.schema.getFieldByName("compiledTarget").required = true;
    dao.saveCollection(targets);

    const experiences = dao.findCollectionByNameOrId("experiences");
    const ids = experiences.schema.getFieldByName("compiledTargetIds");
    if (ids) experiences.schema.removeField(ids.id);
    return dao.saveCollection(experiences);
  }
);
