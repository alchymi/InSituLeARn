/// <reference path="../pb_data/types.d.ts" />

/**
 * New AR content types: `video` and `audio`.
 *  - video: `embedUrl` (YouTube / Vimeo / Dailymotion / PeerTube link or direct file URL)
 *           OR an uploaded file in `media` (mp4 / webm).
 *  - audio: uploaded file in `media` (mp3, m4a, ogg, wav…) OR a direct URL in `embedUrl`.
 * `embed` is kept as the stored value for "iframe" content (any web page).
 * `media` accepts audio + webm and grows to 50 MB for short videos.
 */
migrate(
  (db) => {
    const dao = new Dao(db);
    const collection = dao.findCollectionByNameOrId("ar_contents");

    // Mutate SchemaField options in place (spreading breaks Go marshaling)
    const typeField = collection.schema.getFieldByName("type");
    typeField.options.values = ["text", "image", "model3d", "embed", "info", "video", "audio"];

    const media = collection.schema.getFieldByName("media");
    media.options.maxSize = 52428800;
    media.options.mimeTypes = [
      "image/jpeg", "image/png", "image/webp", "image/svg+xml",
      "video/mp4", "video/webm", "video/quicktime",
      "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/ogg", "audio/wav", "audio/x-wav", "audio/webm",
    ];

    return dao.saveCollection(collection);
  },
  (db) => {
    const dao = new Dao(db);
    const collection = dao.findCollectionByNameOrId("ar_contents");

    const typeField = collection.schema.getFieldByName("type");
    typeField.options.values = ["text", "image", "model3d", "embed", "info"];

    const media = collection.schema.getFieldByName("media");
    media.options.maxSize = 20971520;
    media.options.mimeTypes = ["image/jpeg", "image/png", "image/webp", "image/svg+xml", "video/mp4"];

    return dao.saveCollection(collection);
  }
);
