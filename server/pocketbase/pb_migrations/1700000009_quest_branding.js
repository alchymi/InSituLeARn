/// <reference path="../pb_data/types.d.ts" />

/**
 * Learner-side template + branding per quest.
 *  - theme      : template id (see apprenant/src/lib/themes.ts). Free text on purpose: adding a
 *                 template in code needs no migration; unknown ids fall back to the default.
 *  - brandColor : "#RRGGBB" replacing the template's accent colour (empty = template colour)
 *  - brandName  : organisation name shown on the quest's landing screen
 *  - logo       : organisation logo (PNG / JPG / WebP / SVG, 2 MB)
 */
migrate(
  (db) => {
    const dao = new Dao(db);
    const experiences = dao.findCollectionByNameOrId("experiences");
    experiences.schema.addField(new SchemaField({
      "name": "theme", "type": "text", "required": false, "options": { "min": null, "max": 40, "pattern": "^[a-z0-9-]*$" }
    }));
    experiences.schema.addField(new SchemaField({
      "name": "brandColor", "type": "text", "required": false, "options": { "min": null, "max": 7, "pattern": "^(#[0-9a-fA-F]{6})?$" }
    }));
    experiences.schema.addField(new SchemaField({
      "name": "brandName", "type": "text", "required": false, "options": { "min": null, "max": 80, "pattern": "" }
    }));
    experiences.schema.addField(new SchemaField({
      "name": "logo", "type": "file", "required": false,
      "options": { "maxSelect": 1, "maxSize": 2097152, "mimeTypes": ["image/png", "image/jpeg", "image/webp", "image/svg+xml"], "thumbs": [] }
    }));
    return dao.saveCollection(experiences);
  },
  (db) => {
    const dao = new Dao(db);
    const experiences = dao.findCollectionByNameOrId("experiences");
    ["theme", "brandColor", "brandName", "logo"].forEach((name) => {
      const f = experiences.schema.getFieldByName(name);
      if (f) experiences.schema.removeField(f.id);
    });
    return dao.saveCollection(experiences);
  }
);
