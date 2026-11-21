/// <reference path="../pb_data/types.d.ts" />

/**
 * Quiz routes for learners. The `quizzes` collection (which contains the answers) is not
 * publicly readable; these routes expose questions without answers and grade server-side.
 */

// Quiz of a spot, without answers. { quiz: null } when the spot has no active quiz.
routerAdd("GET", "/api/insitu/spots/:spotId/quiz", (c) => {
  const lib = require(`${__hooks}/lib/quiz.js`);
  const found = lib.loadPublicSpot(c.pathParam("spotId"));
  let quiz = null;
  try {
    quiz = $app.dao().findFirstRecordByFilter("quizzes", "target = {:t} && isActive = true", { t: found.spot.id });
  } catch (_) {
    return c.json(200, { quiz: null });
  }
  return c.json(200, { quiz: lib.publicView(quiz) });
});

// Which spots of a quest have a quiz (for the learner's landing screen).
routerAdd("GET", "/api/insitu/experiences/:id/quizzes", (c) => {
  let exp;
  try {
    exp = $app.dao().findRecordById("experiences", c.pathParam("id"));
  } catch (_) {
    throw new NotFoundError("Quête introuvable.");
  }
  if (exp.getString("status") !== "published" || !exp.getBool("isPublic")) throw new NotFoundError("Quête introuvable.");
  const lib = require(`${__hooks}/lib/quiz.js`);
  const quizzes = $app.dao().findRecordsByFilter("quizzes", "experience = {:e} && isActive = true", "", 500, 0, { e: exp.id });
  return c.json(200, {
    items: quizzes.map((q) => ({
      id: q.id, spot: q.getString("target"), title: q.getString("title"),
      questionCount: lib.questionsOf(q).length, required: q.getBool("required"),
    })),
  });
});

// Submit answers → graded server-side, stored, corrections returned. Requires a learner card.
routerAdd("POST", "/api/insitu/quizzes/:quizId/attempts", (c) => {
  const lib = require(`${__hooks}/lib/quiz.js`);
  const info = $apis.requestInfo(c);
  const learner = info.authRecord;
  if (!learner || learner.collection().name !== "learners") {
    throw new UnauthorizedError("Une carte apprenant est requise.");
  }

  let quiz;
  try {
    quiz = $app.dao().findRecordById("quizzes", c.pathParam("quizId"));
  } catch (_) {
    throw new NotFoundError("Quiz introuvable.");
  }
  if (!quiz.getBool("isActive")) throw new NotFoundError("Quiz introuvable.");
  lib.loadPublicSpot(quiz.getString("target")); // quest still published?

  const graded = lib.grade(quiz, (info.data || {}).answers);
  if (graded.maxScore === 0) throw new BadRequestError("Ce quiz n'a pas de question.");

  const attempt = new Record($app.dao().findCollectionByNameOrId("quiz_attempts"));
  attempt.set("quiz", quiz.id);
  attempt.set("experience", quiz.getString("experience"));
  attempt.set("target", quiz.getString("target"));
  attempt.set("learner", learner.id);
  attempt.set("learnerCode", learner.username());
  attempt.set("learnerName", learner.getString("displayName"));
  attempt.set("answers", graded.answers);
  attempt.set("results", graded.results.map((r) => ({ questionId: r.questionId, correct: r.correct })));
  attempt.set("score", graded.score);
  attempt.set("maxScore", graded.maxScore);
  attempt.set("percent", graded.percent);
  attempt.set("passed", graded.passed);
  $app.dao().saveRecord(attempt);

  return c.json(200, {
    attempt: {
      id: attempt.id,
      created: attempt.getString("created"),
      score: graded.score,
      maxScore: graded.maxScore,
      percent: graded.percent,
      passed: graded.passed,
    },
    results: graded.results,
  });
}, $apis.requireRecordAuth("learners"));
