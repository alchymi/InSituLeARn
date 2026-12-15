/// <reference path="../pb_data/types.d.ts" />

/**
 * The `app_settings` singleton (editor sign-up policy, read by pb_hooks/lib/auth.js).
 * The collections snapshot only holds the schema: create the record on a fresh install,
 * leave it untouched on an existing database.
 */
migrate((app) => {
  try {
    app.findRecordById("app_settings", "insitusettings1");
    return; // already there (upgraded database)
  } catch (_) {}
  const record = new Record(app.findCollectionByNameOrId("app_settings"));
  record.set("id", "insitusettings1");
  record.set("signupMode", "open"); // unchanged behaviour until a super admin decides otherwise
  app.save(record);
}, (app) => {
  try {
    app.delete(app.findRecordById("app_settings", "insitusettings1"));
  } catch (_) {}
});
