/// <reference path="../pb_data/types.d.ts" />

/**
 * Quizzes after each spot, graded server-side.
 *
 * `quizzes` (one per spot) holds the questions WITH the correct answers, so it is only
 * readable by the quest owner. Learners get the questions without answers through
 * GET /api/insitu/spots/:spotId/quiz and submit through
 * POST /api/insitu/quizzes/:quizId/attempts (see pb_hooks/insitu_quiz.pb.js), which grades
 * and stores the attempt. `quiz_attempts` cannot be written through the generic API at all.
 *
 * questions = [{ id, text, multiple, explanation?, choices: [{ id, text, correct }] }]
 */
migrate(
  (db) => {
    const dao = new Dao(db);
    const experiences = dao.findCollectionByNameOrId("experiences");
    const targets = dao.findCollectionByNameOrId("targets");
    const learners = dao.findCollectionByNameOrId("learners");

    const quizzes = new Collection({
      "name": "quizzes",
      "type": "base",
      "system": false,
      "schema": [
        { "name": "experience", "type": "relation", "required": true,
          "options": { "collectionId": experiences.id, "cascadeDelete": true, "minSelect": 1, "maxSelect": 1 } },
        { "name": "target", "type": "relation", "required": true,
          "options": { "collectionId": targets.id, "cascadeDelete": true, "minSelect": 1, "maxSelect": 1 } },
        { "name": "title", "type": "text", "required": false, "options": { "max": 200 } },
        { "name": "intro", "type": "text", "required": false, "options": { "max": 2000 } },
        { "name": "questions", "type": "json", "required": false, "options": { "maxSize": 200000 } },
        { "name": "passPercent", "type": "number", "required": false, "options": { "min": 0, "max": 100, "noDecimal": true } },
        { "name": "isActive", "type": "bool", "required": false }
      ],
      "indexes": [
        "CREATE UNIQUE INDEX `idx_quizzes_target` ON `quizzes` (`target`)",
        "CREATE INDEX `idx_quizzes_experience` ON `quizzes` (`experience`)"
      ],
      "listRule": "experience.createdBy = @request.auth.id",
      "viewRule": "experience.createdBy = @request.auth.id",
      "createRule": "@request.auth.id != '' && experience.createdBy = @request.auth.id && target.experience = experience",
      "updateRule":
        "experience.createdBy = @request.auth.id" +
        " && (@request.data.experience:isset = false || @request.data.experience = experience)" +
        " && (@request.data.target:isset = false || @request.data.target = target)",
      "deleteRule": "experience.createdBy = @request.auth.id"
    });
    dao.saveCollection(quizzes);

    const attempts = new Collection({
      "name": "quiz_attempts",
      "type": "base",
      "system": false,
      "schema": [
        { "name": "quiz", "type": "relation", "required": true,
          "options": { "collectionId": quizzes.id, "cascadeDelete": true, "minSelect": 1, "maxSelect": 1 } },
        { "name": "experience", "type": "relation", "required": true,
          "options": { "collectionId": experiences.id, "cascadeDelete": true, "minSelect": 1, "maxSelect": 1 } },
        { "name": "target", "type": "relation", "required": true,
          "options": { "collectionId": targets.id, "cascadeDelete": true, "minSelect": 1, "maxSelect": 1 } },
        { "name": "learner", "type": "relation", "required": true,
          "options": { "collectionId": learners.id, "cascadeDelete": true, "minSelect": 1, "maxSelect": 1 } },
        // Denormalized so the quest owner can list results without reading the learners collection
        { "name": "learnerCode", "type": "text", "required": false, "options": { "max": 20 } },
        { "name": "learnerName", "type": "text", "required": false, "options": { "max": 60 } },
        { "name": "answers", "type": "json", "required": false, "options": { "maxSize": 50000 } },
        // [{ questionId, correct }] — per-question stats for the results page
        { "name": "results", "type": "json", "required": false, "options": { "maxSize": 50000 } },
        { "name": "score", "type": "number", "required": false, "options": { "noDecimal": true } },
        { "name": "maxScore", "type": "number", "required": false, "options": { "noDecimal": true } },
        { "name": "percent", "type": "number", "required": false, "options": { "min": 0, "max": 100, "noDecimal": true } },
        { "name": "passed", "type": "bool", "required": false }
      ],
      "indexes": [
        "CREATE INDEX `idx_quiz_attempts_experience` ON `quiz_attempts` (`experience`)",
        "CREATE INDEX `idx_quiz_attempts_learner` ON `quiz_attempts` (`learner`)",
        "CREATE INDEX `idx_quiz_attempts_quiz` ON `quiz_attempts` (`quiz`)"
      ],
      "listRule": "learner = @request.auth.id || experience.createdBy = @request.auth.id",
      "viewRule": "learner = @request.auth.id || experience.createdBy = @request.auth.id",
      "createRule": null, // only the grading route (pb_hooks) creates attempts
      "updateRule": null,
      "deleteRule": "experience.createdBy = @request.auth.id"
    });
    dao.saveCollection(attempts);

    // Results page: the quest owner can't read learner cards (private), so the progress
    // record carries the card code / name — and the code must be the caller's own.
    const progress = dao.findCollectionByNameOrId("learner_progress");
    progress.schema.addField(new SchemaField({ "name": "learnerCode", "type": "text", "required": false, "options": { "max": 20 } }));
    progress.schema.addField(new SchemaField({ "name": "learnerName", "type": "text", "required": false, "options": { "max": 60 } }));
    progress.createRule =
      "@request.auth.collectionName = 'learners' && @request.data.learner = @request.auth.id" +
      " && experience.status = 'published' && experience.isPublic = true" +
      " && (@request.data.learnerCode:isset = false || @request.data.learnerCode = @request.auth.username)";
    progress.updateRule =
      "learner = @request.auth.id" +
      " && (@request.data.learner:isset = false || @request.data.learner = learner)" +
      " && (@request.data.experience:isset = false || @request.data.experience = experience)" +
      " && (@request.data.learnerCode:isset = false || @request.data.learnerCode = @request.auth.username)";
    return dao.saveCollection(progress);
  },
  (db) => {
    const dao = new Dao(db);
    const progress = dao.findCollectionByNameOrId("learner_progress");
    ["learnerCode", "learnerName"].forEach((f) => {
      const field = progress.schema.getFieldByName(f);
      if (field) progress.schema.removeField(field.id);
    });
    progress.createRule =
      "@request.auth.collectionName = 'learners' && @request.data.learner = @request.auth.id" +
      " && experience.status = 'published' && experience.isPublic = true";
    progress.updateRule =
      "learner = @request.auth.id" +
      " && (@request.data.learner:isset = false || @request.data.learner = learner)" +
      " && (@request.data.experience:isset = false || @request.data.experience = experience)";
    dao.saveCollection(progress);
    ["quiz_attempts", "quizzes"].forEach((name) => {
      try { dao.deleteCollection(dao.findCollectionByNameOrId(name)); } catch (_) { /* ignore */ }
    });
  }
);
