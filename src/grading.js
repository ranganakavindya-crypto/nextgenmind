import { one, all, run } from './db.js';
import { now } from './util.js';

export const questionsOf = (quizId) => all('SELECT * FROM questions WHERE quiz_id=? ORDER BY id', quizId).map((q) => ({ ...q, options: JSON.parse(q.options) }));
export const totalMarks = (quizId) => one('SELECT COALESCE(SUM(marks),0) t FROM questions WHERE quiz_id=?', quizId).t;

// Works out the score. A paper with written answers stays in "marking" until every one has a mark.
export function score(attemptId) {
  const a = one('SELECT * FROM attempts WHERE id=?', attemptId);
  const ans = JSON.parse(a.answers); const written = JSON.parse(a.written); let total = 0; let waiting = false;
  for (const q of questionsOf(a.quiz_id)) {
    if (q.type === 'mcq') { if (ans[q.id] === q.correct) total += q.marks; } else if (written[q.id] == null) waiting = true; else total += written[q.id];
  }
  run('UPDATE attempts SET score=?, status=? WHERE id=?', total, waiting ? 'marking' : 'done', attemptId);
}
export function finalise(attemptId, at = now()) {
  if (run("UPDATE attempts SET submitted_at=?, status='marking' WHERE id=? AND status='open'", at, attemptId).changes) score(attemptId);
}
// Collects papers whose time ran out, even if the student closed the browser.
const GRACE = 15000;
export function sweepAttempts() {
  for (const a of all("SELECT id, deadline FROM attempts WHERE status='open' AND deadline<?", new Date(Date.now() - GRACE).toISOString())) finalise(a.id, a.deadline);
}
export const pastDeadline = (a) => new Date(a.deadline).getTime() + GRACE < Date.now();
export const resultsVisible = (quiz) => quiz.results === 'instant' || quiz.closes_at < now();
export const rank = (quizId, s) => one("SELECT COUNT(*)+1 r FROM attempts WHERE quiz_id=? AND status='done' AND score>?", quizId, s).r;
