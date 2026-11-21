/// <reference path="../pb_data/types.d.ts" />

/**
 * quizzes.required — a required quiz must be passed for the quest to count as completed;
 * an optional one (default) is a bonus the learner may skip.
 */
migrate(
  (db) => {
    const dao = new Dao(db);
    const quizzes = dao.findCollectionByNameOrId("quizzes");
    quizzes.schema.addField(new SchemaField({ "name": "required", "type": "bool", "required": false, "options": {} }));
    return dao.saveCollection(quizzes);
  },
  (db) => {
    const dao = new Dao(db);
    const quizzes = dao.findCollectionByNameOrId("quizzes");
    const f = quizzes.schema.getFieldByName("required");
    if (f) quizzes.schema.removeField(f.id);
    return dao.saveCollection(quizzes);
  }
);
