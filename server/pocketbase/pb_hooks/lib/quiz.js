/// <reference path="../../pb_data/types.d.ts" />

/**
 * Quiz helpers for the routes in ../insitu_quiz.pb.js.
 *
 * PocketBase JSVM runs each route handler in an isolated context: helpers must be shared
 * through require(`${__hooks}/lib/quiz.js`) from INSIDE the handler, not via globals.
 * (This file has no .pb.js suffix, so PocketBase does not load it as a hook by itself.)
 */

/** Parse a json field whatever form the VM gives it (string or raw bytes). */
function readJson(record, field, fallback) {
  try {
    const raw = record.getString(field);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

/** A spot whose quest is published, public and the spot active — or throws 404. */
function loadPublicSpot(spotId) {
  let spot, exp;
  try {
    spot = $app.dao().findRecordById("targets", spotId);
    exp = $app.dao().findRecordById("experiences", spot.getString("experience"));
  } catch (_) {
    throw new NotFoundError("Spot introuvable.");
  }
  if (exp.getString("status") !== "published" || !exp.getBool("isPublic") || !spot.getBool("isActive")) {
    throw new NotFoundError("Spot introuvable.");
  }
  return { spot: spot, exp: exp };
}

/** Questions as stored, normalized (ids as strings, choices arrays). */
function questionsOf(quiz) {
  const list = readJson(quiz, "questions", []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((q) => q && q.id && q.text && Array.isArray(q.choices) && q.choices.length > 0)
    .map((q) => ({
      id: String(q.id),
      text: String(q.text),
      multiple: !!q.multiple,
      explanation: q.explanation ? String(q.explanation) : "",
      choices: q.choices
        .filter((c) => c && c.id && c.text)
        .map((c) => ({ id: String(c.id), text: String(c.text), correct: !!c.correct })),
    }));
}

/** What a learner may see before answering: no `correct`, no explanation. */
function publicView(quiz) {
  return {
    id: quiz.id,
    spot: quiz.getString("target"),
    title: quiz.getString("title"),
    intro: quiz.getString("intro"),
    passPercent: quiz.getInt("passPercent"),
    required: quiz.getBool("required"),
    questions: questionsOf(quiz).map((q) => ({
      id: q.id,
      text: q.text,
      multiple: q.multiple,
      choices: q.choices.map((c) => ({ id: c.id, text: c.text })),
    })),
  };
}

/**
 * Grade answers ({ [questionId]: choiceId[] }). A question is right only if the selected set
 * equals the set of correct choices exactly.
 */
function grade(quiz, answers) {
  const questions = questionsOf(quiz);
  const safe = answers && typeof answers === "object" ? answers : {};
  const cleanAnswers = {};
  const results = questions.map((q) => {
    const valid = q.choices.map((c) => c.id);
    const raw = Array.isArray(safe[q.id]) ? safe[q.id] : [];
    const picked = raw.map(String).filter((id, i, arr) => valid.indexOf(id) >= 0 && arr.indexOf(id) === i);
    cleanAnswers[q.id] = picked;
    const correctIds = q.choices.filter((c) => c.correct).map((c) => c.id);
    const correct = picked.length === correctIds.length && picked.every((id) => correctIds.indexOf(id) >= 0);
    return { questionId: q.id, correct: correct, correctChoiceIds: correctIds, explanation: q.explanation };
  });
  const score = results.filter((r) => r.correct).length;
  const maxScore = questions.length;
  const percent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
  const passPercent = quiz.getInt("passPercent");
  return { results: results, answers: cleanAnswers, score: score, maxScore: maxScore, percent: percent, passed: percent >= passPercent };
}

module.exports = { readJson, loadPublicSpot, questionsOf, publicView, grade };
