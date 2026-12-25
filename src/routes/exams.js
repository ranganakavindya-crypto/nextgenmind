import { Router } from 'express';
import { html, page, empty, btn, field, bar, raw } from '../html.js';
import { one, all, run, insert, tx } from '../db.js';
import { need, limited } from '../auth.js';
import { now, plus, dateTime, str, int, num, pct, grade, fail } from '../util.js';
import { open, manage, manages, course } from '../access.js';
import { upload, saveFiles, removeFiles, filesOf } from '../files.js';
import { questionsOf, totalMarks, score, finalise, sweepAttempts, pastDeadline, resultsVisible, rank } from '../grading.js';
import { label } from './home.js';

const r = Router(); const staff = need('teacher', 'admin');
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pic = (q) => filesOf('question', q.id).map((f) => html`<img class="qimg" src="/files/${f.id}" alt="Picture for this question">`);
const back = (c) => html`<p><a href="/courses/${c.id}">Back to ${label(c)}</a></p>`;

r.get('/quizzes/:id', need(), (req, res) => {
  const [z, c] = open(req.user, 'quizzes', req.params.id); sweepAttempts();
  if (manages(req.user, c)) return builder(req, res, z, c);
  const a = one('SELECT * FROM attempts WHERE quiz_id=? AND user_id=?', z.id, req.user.id);
  if (a?.status === 'open') return res.redirect('/attempts/' + a.id + '/paper');
  const total = totalMarks(z.id); const count = one('SELECT COUNT(*) n FROM questions WHERE quiz_id=?', z.id).n; const t = now();
  const intro = html`${back(c)}<h1>${z.title}</h1>`;
  if (a) {
    if (!resultsVisible(z)) return res.send(page(req, z.title, html`${intro}<section class="panel narrow"><h2>Your paper is in</h2><p>Results come out after the paper closes, on ${dateTime(z.closes_at)}.</p></section>`));
    return res.send(page(req, z.title, html`${intro}${a.status === 'done' ? html`<section class="result"><p class="big">${num(a.score)} / ${num(total)}</p>${bar(pct(a.score, total))}<p>${pct(a.score, total)}%, grade ${grade(pct(a.score, total))}${z.kind === 'exam' && `. Rank ${rank(z.id, a.score)} of ${one("SELECT COUNT(*) n FROM attempts WHERE quiz_id=? AND status='done'", z.id).n}`}</p>${a.feedback && html`<p class="pre">${a.feedback}</p>`}</section>` : html`<div class="flash warn">Your written answers are being marked. The total will show here.</div>`}
${z.closes_at < t || z.results === 'instant' ? review(z, a) : ''}`));
  }
  res.send(page(req, z.title, html`${intro}<section class="panel narrow">${z.instructions && html`<p class="pre">${z.instructions}</p>`}<dl class="facts"><dt>Questions</dt><dd>${count}</dd><dt>Total marks</dt><dd>${num(total)}</dd><dt>Time allowed</dt><dd>${z.duration} minutes</dd><dt>Opens</dt><dd>${dateTime(z.opens_at)}</dd><dt>Closes</dt><dd>${dateTime(z.closes_at)}</dd></dl>
${z.opens_at > t ? html`<p>Come back when it opens. <b data-until="${z.opens_at}" data-reload></b></p>` : z.closes_at < t ? html`<p>This paper has closed.</p>` : html`<p>You can sit this once. The timer keeps running if you close the page, and your answers save as you go.</p><form method="post" action="/quizzes/${z.id}/start">${btn('Start now', 'big')}</form>`}</section>`));
});
const review = (z, a) => { const ans = JSON.parse(a.answers); const w = JSON.parse(a.written); return html`<h2>Your answers</h2><ol class="review">${questionsOf(z.id).map((q) => html`<li><p class="pre"><b>${q.text}</b></p>${pic(q)}${q.type === 'mcq' ? html`<ul>${q.options.map((o, i) => html`<li class="${i === q.correct ? 'right' : ans[q.id] === i ? 'wrong' : ''}">${o}${i === q.correct ? html` <em>Correct answer${ans[q.id] === i ? ', and yours' : ''}</em>` : ans[q.id] === i ? html` <em>Your answer</em>` : ''}</li>`)}</ul>${ans[q.id] == null && html`<p class="mute">You did not answer this one.</p>`}` : html`<p class="pre answer">${ans[q.id] || 'No typed answer.'}</p>${w[q.id] != null && html`<p>${num(w[q.id])} / ${num(q.marks)} marks</p>`}`}</li>`)}</ol>`; };

r.post('/quizzes/:id/start', need('student'), (req, res) => {
  const [z] = open(req.user, 'quizzes', req.params.id); const t = now();
  const old = one('SELECT id FROM attempts WHERE quiz_id=? AND user_id=?', z.id, req.user.id); if (old) return res.redirect(303, '/quizzes/' + z.id);
  if (z.opens_at > t || z.closes_at < t) fail(400, 'This paper is not open right now.');
  const qs = questionsOf(z.id); const lay = qs.map((q) => ({ q: q.id, o: z.shuffle ? shuffle(q.options.map((_, i) => i)) : q.options.map((_, i) => i) })); if (z.shuffle) shuffle(lay);
  const end = plus(t, z.duration);
  run('INSERT OR IGNORE INTO attempts(quiz_id,user_id,layout,started_at,deadline) VALUES(?,?,?,?,?)', z.id, req.user.id, JSON.stringify(lay), t, end < z.closes_at ? end : z.closes_at);
  res.redirect(303, '/attempts/' + one('SELECT id FROM attempts WHERE quiz_id=? AND user_id=?', z.id, req.user.id).id + '/paper');
});
const mine = (req) => { const a = one('SELECT * FROM attempts WHERE id=? AND user_id=?', Number(req.params.id), req.user.id) || fail(404, 'That paper could not be found.'); if (a.status === 'open' && pastDeadline(a)) { finalise(a.id, a.deadline); a.status = 'marking'; } return a; };
r.get('/attempts/:id/paper', need('student'), (req, res) => {
  const a = mine(req); if (a.status !== 'open') return res.redirect('/quizzes/' + a.quiz_id);
  const z = one('SELECT * FROM quizzes WHERE id=?', a.quiz_id); const by = new Map(questionsOf(z.id).map((q) => [q.id, q])); const ans = JSON.parse(a.answers); const lay = JSON.parse(a.layout).filter((l) => by.has(l.q));
  const hasWritten = lay.some((l) => by.get(l.q).type === 'written'); const ups = filesOf('attempt', a.id);
  res.set('Cache-Control', 'no-store').send(page(req, z.title, html`<form id="paper" data-id="${a.id}" data-left="${new Date(a.deadline) - Date.now()}" method="post" action="/attempts/${a.id}/submit">
<header class="exambar"><b>${z.title}</b><span id="saved" role="status">Answers save as you go</span><span class="clock" id="clock" role="timer"></span></header>
<ol class="paper">${lay.map((l, n) => { const q = by.get(l.q); return html`<li id="q${n + 1}"><fieldset data-q="${q.id}"><legend><span class="pre">${q.text}</span> <small>${num(q.marks)} ${q.marks === 1 ? 'mark' : 'marks'}</small></legend>${pic(q)}${q.type === 'mcq' ? l.o.map((i) => html`<label class="opt"><input type="radio" name="${q.id}" value="${i}" ${ans[q.id] === i ? raw('checked') : ''}><span>${q.options[i]}</span></label>`) : html`<textarea name="${q.id}" rows="7" aria-label="Your answer">${ans[q.id] || ''}</textarea>`}</fieldset></li>`; })}</ol>
${hasWritten && html`<section class="panel"><h2>Photos of written answers</h2><p>If you wrote answers on paper, add clear photos or a PDF before time runs out.</p><input type="file" id="shots" accept=".jpg,.jpeg,.png,.webp,.pdf" multiple aria-label="Add photos or a PDF"><ul id="shotlist">${ups.map((f) => html`<li>${f.name}</li>`)}</ul></section>`}
<nav class="qnav" aria-label="Questions">${lay.map((l, n) => html`<a href="#q${n + 1}" data-n="${l.q}" class="${ans[l.q] != null && ans[l.q] !== '' ? 'done' : ''}">${n + 1}</a>`)}</nav>${btn('Finish and hand in', 'big')}</form>`));
});
r.post('/attempts/:id/save', need('student'), (req, res) => {
  const a = mine(req); if (a.status !== 'open') return res.status(409).json({ closed: true });
  const types = new Map(all('SELECT id,type,options FROM questions WHERE quiz_id=?', a.quiz_id).map((q) => [String(q.id), q])); const cur = JSON.parse(a.answers);
  for (const [k, v] of Object.entries(req.body?.answers || {})) { const q = types.get(k); if (!q) continue; if (q.type === 'mcq') { const n = Number(v); if (Number.isInteger(n) && n >= 0 && n < JSON.parse(q.options).length) cur[k] = n; } else cur[k] = String(v).slice(0, 20000); }
  run("UPDATE attempts SET answers=? WHERE id=? AND status='open'", JSON.stringify(cur), a.id); res.json({ ok: true, left: new Date(a.deadline) - Date.now() });
});
r.post('/attempts/:id/upload', need('student'), upload.array('files', 10), (req, res) => {
  const a = mine(req); if (a.status !== 'open') fail(409, 'Time is up.'); if (filesOf('attempt', a.id).length + (req.files?.length || 0) > 20) fail(400, 'You can add up to 20 files.');
  saveFiles(req.files, 'attempt', a.id, req.user.id); res.json({ names: filesOf('attempt', a.id).map((f) => f.name) });
});
r.post('/attempts/:id/submit', need('student'), (req, res) => { const a = mine(req); finalise(a.id); res.done('/quizzes/' + a.quiz_id, 'Paper handed in.'); });

// ---------- Teacher: build, publish and mark ----------
function builder(req, res, z, c) {
  const qs = questionsOf(z.id); const at = all('SELECT t.*, u.name FROM attempts t JOIN users u ON u.id=t.user_id WHERE quiz_id=? ORDER BY score DESC, u.name', z.id); const total = totalMarks(z.id); const locked = at.length > 0; const done = at.filter((a) => a.status === 'done');
  res.send(page(req, z.title, html`${back(c)}<div class="split"><h1>${z.title}</h1><a class="btn small quiet" href="/quizzes/${z.id}/edit"><span>Edit details</span></a></div>
<p>${z.kind === 'exam' ? 'Exam' : 'Quiz'}, ${z.duration} minutes. Opens ${dateTime(z.opens_at)}, closes ${dateTime(z.closes_at)}. ${qs.length} questions, ${num(total)} marks.</p>
<form method="post" action="/quizzes/${z.id}/publish">${z.published ? html`<em class="tag good">Published</em> ${!locked && html`<button class="link" name="on" value="0">Unpublish</button>`}` : html`${btn('Publish to students')}<input type="hidden" name="on" value="1">`}</form>
${at.length > 0 && html`<h2>Results</h2>${done.length > 0 && html`<p>Average ${pct(done.reduce((s, a) => s + a.score, 0), done.length * total)}%. Highest ${num(Math.max(...done.map((a) => a.score)))}, lowest ${num(Math.min(...done.map((a) => a.score)))}.</p>`}<div class="scroll"><table><thead><tr><th>Student</th><th>Handed in</th><th>Marks</th><th>Grade</th></tr></thead><tbody>${at.map((a) => html`<tr><td><a href="/attempts/${a.id}">${a.name}</a></td><td>${a.status === 'open' ? 'Writing now' : dateTime(a.submitted_at)}</td><td>${a.status === 'done' ? `${num(a.score)} / ${num(total)}` : a.status === 'marking' ? html`<em class="tag warn">Needs marking</em>` : ''}</td><td>${a.status === 'done' && grade(pct(a.score, total))}</td></tr>`)}</tbody></table></div>`}
<h2>Questions</h2>${locked && html`<div class="flash warn">Students have started, so questions are fixed. You can still correct the right answer, and every paper is marked again.</div>`}
<ol class="review">${qs.map((q) => html`<li><div class="split"><p class="pre"><b>${q.text}</b></p>${!locked && html`<form method="post" action="/questions/${q.id}/delete" data-confirm="Delete this question?"><button class="link">Delete</button></form>`}</div>${pic(q)}${q.type === 'mcq' ? html`<ul>${q.options.map((o, i) => html`<li class="${i === q.correct ? 'right' : ''}">${o}${i === q.correct ? html` <em>Correct answer</em>` : ''}</li>`)}</ul><form method="post" action="/questions/${q.id}/key" class="inline tight">${field('Right answer', 'correct', { value: q.correct, options: q.options.map((o, i) => [i, `${i + 1}. ${o.slice(0, 40)}`]) })}${btn('Change', 'small quiet')}</form>` : html`<p class="mute">Written answer</p>`}<small>${num(q.marks)} marks</small></li>`)}</ol>
${!locked && html`<div class="two"><form class="panel" method="post" action="/quizzes/${z.id}/questions" enctype="multipart/form-data"><h3>Add one question</h3>${field('Type', 'type', { options: [['mcq', 'Multiple choice'], ['written', 'Written answer']] })}${field('Question', 'text', { rows: 3, required: true })}${field('Graph or picture (optional)', 'files', { type: 'file', accept: '.jpg,.jpeg,.png,.webp' })}<div id="opts">${field('Answers, one on each line', 'options', { rows: 5, hint: 'For multiple choice, 2 to 6 answers.' })}${field('Right answer', 'correct', { options: [1, 2, 3, 4, 5, 6].map((i) => [i, `Line ${i}`]) })}</div>${field('Marks', 'marks', { type: 'number', min: 0.5, max: 200, step: 0.5, value: 1 })}${btn('Add question')}</form>
<form class="panel" method="post" action="/quizzes/${z.id}/import"><h3>Paste many questions</h3><p>Put the question first, then each answer on its own line. Start the right answer with a star. Leave an empty line between questions.</p>${field('Questions', 'text', { rows: 11, required: true, placeholder: 'What happens to price when demand rises?\n*It rises\nIt falls\nIt stays the same\n\nNext question...' })}${field('Marks for each', 'marks', { type: 'number', min: 0.5, max: 100, step: 0.5, value: 1 })}${btn('Add all')}</form></div>`}`));
}
const editable = (req, id) => { const [z] = manage(req.user, 'quizzes', id); if (one('SELECT 1 FROM attempts WHERE quiz_id=?', z.id)) fail(400, 'Students have already started this paper, so its questions are fixed.'); return z; };
const marksOf = (v) => { const m = Number(v); return m > 0 && m <= 200 ? m : 1; };
r.post('/quizzes/:id/publish', staff, (req, res) => { const [z] = manage(req.user, 'quizzes', req.params.id); const on = req.body.on === '1'; if (on && !questionsOf(z.id).length) return res.done('/quizzes/' + z.id, 'Add at least one question first.', 'bad'); if (!on) editable(req, z.id); run('UPDATE quizzes SET published=? WHERE id=?', on ? 1 : 0, z.id); res.done('/quizzes/' + z.id, on ? 'Published. Students can see it now.' : 'Hidden from students.'); });
r.post('/quizzes/:id/questions', staff, (req, res, next) => { editable(req, req.params.id); next(); }, upload.array('files', 1), (req, res) => {
  const z = editable(req, req.params.id); const b = req.body; const text = str(b.text); if (!text) fail(400, 'Write the question.'); let row = { type: 'written', options: '[]', correct: null };
  if (b.type !== 'written') { const o = str(b.options).split('\n').map((x) => x.trim()).filter(Boolean); const k = int(b.correct, 1, 6, 1) - 1; if (o.length < 2 || o.length > 6) fail(400, 'Give 2 to 6 answers, one on each line.'); if (k >= o.length) fail(400, 'The right answer points to a line that is empty.'); row = { type: 'mcq', options: JSON.stringify(o), correct: k }; }
  const id = insert('questions', { quiz_id: z.id, text, marks: marksOf(b.marks), ...row }); saveFiles(req.files, 'question', id, req.user.id); res.done('/quizzes/' + z.id, 'Question added.');
});
r.post('/quizzes/:id/import', staff, (req, res) => {
  const z = editable(req, req.params.id); const m = marksOf(req.body.marks);
  const qs = str(req.body.text, 200000).split(/\r?\n\s*\r?\n/).filter((x) => x.trim()).map((b, n) => { const [text, ...o] = b.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); const k = o.findIndex((x) => x.startsWith('*')); if (o.length < 2 || o.length > 6 || k < 0 || o.filter((x) => x.startsWith('*')).length > 1) fail(400, `Question ${n + 1} needs 2 to 6 answers with exactly one starred. Go back and fix it. Nothing was added.`); return { text, o: o.map((x) => x.replace(/^\*\s*/, '')), k }; });
  tx(() => qs.forEach((q) => insert('questions', { quiz_id: z.id, type: 'mcq', text: q.text, options: JSON.stringify(q.o), correct: q.k, marks: m }))); res.done('/quizzes/' + z.id, `${qs.length} questions added.`);
});
const quest = (req) => one('SELECT * FROM questions WHERE id=?', Number(req.params.id)) || fail(404, 'That question was deleted.');
r.post('/questions/:id/delete', staff, (req, res) => { const q = quest(req); editable(req, q.quiz_id); run('DELETE FROM questions WHERE id=?', q.id); removeFiles('question', q.id); res.done('/quizzes/' + q.quiz_id, 'Question deleted.'); });
r.post('/questions/:id/key', staff, (req, res) => { const q = quest(req); manage(req.user, 'quizzes', q.quiz_id); const k = Number(req.body.correct); if (q.type !== 'mcq' || !(Number.isInteger(k) && k >= 0 && k < JSON.parse(q.options).length)) fail(400, 'Choose one of the answers.'); tx(() => { run('UPDATE questions SET correct=? WHERE id=?', k, q.id); for (const a of all("SELECT id FROM attempts WHERE quiz_id=? AND status<>'open'", q.quiz_id)) score(a.id); }); res.done('/quizzes/' + q.quiz_id, 'Right answer changed and papers marked again.'); });

const forMarking = (req) => { const a = one('SELECT t.*, u.name FROM attempts t JOIN users u ON u.id=t.user_id WHERE t.id=?', Number(req.params.id)) || fail(404, 'That paper could not be found.'); const [z, c] = manage(req.user, 'quizzes', a.quiz_id); return { a, z, c }; };
r.get('/attempts/:id', staff, (req, res) => {
  const { a, z } = forMarking(req); const ans = JSON.parse(a.answers); const w = JSON.parse(a.written); const qs = questionsOf(z.id); const wq = qs.filter((q) => q.type === 'written'); const f = filesOf('attempt', a.id);
  res.send(page(req, a.name, html`<p><a href="/quizzes/${z.id}">Back to ${z.title}</a></p><h1>${a.name}</h1><p>${a.status === 'open' ? 'Still writing.' : html`Handed in ${dateTime(a.submitted_at)}. ${a.status === 'done' && `${num(a.score)} / ${num(totalMarks(z.id))} marks.`}`}</p>${f.length > 0 && html`<section class="panel"><h2>Uploaded answers</h2><ul class="files">${f.map((x) => html`<li><a href="/files/${x.id}" target="_blank">${x.name}</a></li>`)}</ul></section>`}
${wq.length > 0 && a.status !== 'open' && html`<form class="panel" method="post" action="/attempts/${a.id}/mark"><h2>Written answers</h2>${wq.map((q) => html`<div class="wq"><p class="pre"><b>${q.text}</b></p><p class="pre answer">${ans[q.id] || 'No typed answer. Check the uploaded files.'}</p>${field(`Marks out of ${num(q.marks)}`, 'm' + q.id, { type: 'number', min: 0, max: q.marks, step: 0.5, value: w[q.id], required: true })}</div>`)}${field('Feedback', 'feedback', { rows: 3, value: a.feedback })}${btn('Save marks')}</form>`}${a.status !== 'open' && review(z, a)}`));
});
r.post('/attempts/:id/mark', staff, (req, res) => {
  const { a, z } = forMarking(req); if (a.status === 'open') fail(400, 'This student is still writing.'); const w = {};
  for (const q of questionsOf(z.id).filter((x) => x.type === 'written')) { const v = req.body['m' + q.id]; const m = Number(v); if (v === '' || v == null || !(m >= 0 && m <= q.marks)) fail(400, `Enter marks from 0 to ${num(q.marks)} for each answer.`); w[q.id] = m; }
  run('UPDATE attempts SET written=?, feedback=? WHERE id=?', JSON.stringify(w), str(req.body.feedback, 2000), a.id); score(a.id); res.done('/marking', `Marks saved for ${a.name}.`);
});
export default r;
