import { Router } from 'express';
import { html, page, icon, empty, btn, field, bar } from '../html.js';
import { one, all, insert, run } from '../db.js';
import { need } from '../auth.js';
import { now, plus, dateTime, time, dayName, localInput, monthName, thisMonth, isMonth, money, str, pct, grade, num, fail } from '../util.js';
import { course, enrolled, paidMonths, unlocked } from '../access.js';
import { resultsVisible, rank, totalMarks } from '../grading.js';
import { setting } from '../db.js';
import { upload, saveFiles, removeFiles, discard } from '../files.js';

const r = Router();
export const myCourses = (u) => (u.role === 'admin' ? all('SELECT * FROM courses ORDER BY level,exam_year,subject,grade')
  : u.role === 'teacher' ? all('SELECT * FROM courses WHERE teacher_id=? ORDER BY exam_year,subject,grade', u.id)
    : all('SELECT c.* FROM courses c JOIN enrolments e ON e.course_id=c.id WHERE e.user_id=? ORDER BY subject,grade', u.id));
export const label = (c) => `${c.subject}, Grade ${c.grade}${c.exam_year ? ` (${c.exam_year} A/L)` : ''}`;
const scope = (u) => (u.role === 'admin' ? ['SELECT id FROM courses WHERE ?>0'] : u.role === 'teacher' ? ['SELECT id FROM courses WHERE teacher_id=?'] : ['SELECT course_id FROM enrolments WHERE user_id=?'])[0];
const upcoming = (u, limit = 60) => all(`SELECT k.*, c.subject, c.grade, c.exam_year, c.fee, c.teacher_id FROM classes k JOIN courses c ON c.id=k.course_id
  WHERE k.course_id IN (${scope(u)}) AND k.starts_at>? ORDER BY k.starts_at LIMIT ?`, u.id, plus(now(), -360), limit).filter((k) => plus(k.starts_at, k.duration) > now());
const isLive = (k) => k.starts_at <= plus(now(), 15);
const notices = (u) => all(`SELECT n.*, u.name, c.subject FROM notices n JOIN users u ON u.id=n.user_id LEFT JOIN courses c ON c.id=n.course_id
  WHERE n.course_id IS NULL OR n.course_id IN (${scope(u)}) ORDER BY n.created_at DESC LIMIT 5`, u.id);

const nextBand = (k, verb) => (k ? html`<section class="next ${isLive(k) ? 'live' : ''}"><div><p>${isLive(k) ? (k.starts_at <= now() ? 'Live now' : 'Starting soon') : 'Next class'}</p><h2>${k.title}</h2><p>${label(k)}</p></div>
<div class="when"><b>${time(k.starts_at)}</b><span>${dayName(k.starts_at)}</span>${isLive(k) ? html`<a class="btn big" href="/classes/${k.id}/join"><span>${verb}</span></a>` : html`<span data-until="${k.starts_at}"></span>`}</div></section>` : '');
const noticeList = (list) => list.length > 0 && html`<section><h2>Announcements</h2><ul class="notices">${list.map((n) => html`<li><b>${n.title}</b>${n.text && html`<p class="pre">${n.text}</p>`}<small>${n.subject || 'Everyone'}, ${dateTime(n.created_at)}</small></li>`)}</ul></section>`;

r.get('/home', need(), (req, res) => {
  const u = req.user; const first = u.name.split(' ')[0]; const next = upcoming(u, 5)[0]; const list = myCourses(u);
  if (u.role === 'student') {
    const todo = [
      ...all(`SELECT a.id,a.title,a.due_at at,a.month,a.free,a.course_id,'assignments' t FROM assignments a WHERE a.course_id IN (${scope(u)}) AND a.due_at>? AND NOT EXISTS(SELECT 1 FROM submissions s WHERE s.assignment_id=a.id AND s.user_id=?)`, u.id, now(), u.id),
      ...all(`SELECT q.id,q.title,q.closes_at at,q.opens_at,q.month,q.free,q.course_id,'quizzes' t FROM quizzes q WHERE q.published=1 AND q.course_id IN (${scope(u)}) AND q.closes_at>? AND NOT EXISTS(SELECT 1 FROM attempts s WHERE s.quiz_id=q.id AND s.user_id=? AND s.status<>'open')`, u.id, now(), u.id),
    ].sort((a, b) => (a.at < b.at ? -1 : 1)).slice(0, 8);
    const mine = new Set(list.map((c) => c.id)); const m = thisMonth();
    const others = all('SELECT * FROM courses WHERE published=1 ORDER BY level,exam_year,subject,grade').filter((c) => !mine.has(c.id));
    const yr = (u.exam_year || '').split(' '); const fits = (c) => (yr[1] === 'A/L' ? c.exam_year === yr[0] : c.level === 'O/L');
    const pick = [...others.filter(fits), ...others.filter((c) => !fits(c))];
    return res.send(page(req, 'Home', html`<h1>Hello, ${first}</h1>${nextBand(next, 'Join class')}
${list.length > 0 && html`<div class="two"><section><h2>My classes</h2><ul class="rows">${list.map((c) => { const paid = c.fee === 0 || paidMonths(u, c).has(m); return html`<li><a href="/courses/${c.id}">${icon('book')}<span><b>${c.subject}</b><small>Grade ${c.grade}${c.exam_year && `, ${c.exam_year} A/L`}</small></span>${!paid && html`<em class="tag warn">${monthName(m).split(' ')[0]} fee due</em>`}</a></li>`; })}</ul></section>
<section><h2>To do</h2>${todo.length ? html`<ul class="rows">${todo.map((t) => html`<li><a href="/${t.t}/${t.id}">${icon(t.t === 'quizzes' ? 'quiz' : 'pen')}<span><b>${t.title}</b><small>${t.opens_at > now() ? `Opens ${dateTime(t.opens_at)}` : `${t.t === 'quizzes' ? 'Closes' : 'Due'} ${dateTime(t.at)}`}</small></span></a></li>`)}</ul>` : empty('Nothing due. Your next paper or assignment will show here.')}</section></div>`}
${noticeList(notices(u))}
${pick.length > 0 && html`<section><h2>${list.length ? 'Add another class' : 'Choose your classes'}</h2><ul class="rows grid">${pick.slice(0, list.length ? 6 : 40).map((c) => html`<li><form method="post" action="/courses/${c.id}/enrol"><span><b>${c.subject}</b><small>Grade ${c.grade}${c.exam_year && `, ${c.exam_year} A/L`}${c.fee ? `. ${money(c.fee)} a month` : ''}</small></span><button class="btn small quiet"><span>Join</span></button></form></li>`)}</ul></section>`}`));
  }
  const marking = one(`SELECT (SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.marks IS NULL AND a.course_id IN (${scope(u)})) +
    (SELECT COUNT(*) FROM attempts t JOIN quizzes q ON q.id=t.quiz_id WHERE t.status='marking' AND q.course_id IN (${scope(u)})) n`, u.id, u.id).n;
  const counts = new Map(all('SELECT course_id, COUNT(*) n FROM enrolments GROUP BY course_id').map((x) => [x.course_id, x.n]));
  const pend = u.role === 'admin' && one("SELECT COUNT(*) n FROM payments WHERE status='pending'").n;
  const st = u.role === 'admin' && one("SELECT COUNT(*) n FROM users WHERE role='student' AND active=1").n;
  const inc = u.role === 'admin' && one("SELECT COALESCE(SUM(amount),0) n FROM payments WHERE status='approved' AND month=?", thisMonth()).n;
  res.send(page(req, 'Home', html`<h1>Hello, ${first}</h1>${nextBand(next, 'Start class')}
<ul class="jobs">${u.role === 'admin' && html`<li><a href="/admin/payments"><b>${pend}</b> ${pend === 1 ? 'payment slip' : 'payment slips'} to check</a></li><li><a href="/admin/users"><b>${st}</b> active students</a></li><li><a href="/admin/payments?status=approved"><b>${money(inc)}</b> approved for ${monthName(thisMonth())}</a></li>`}<li><a href="/marking"><b>${marking}</b> ${marking === 1 ? 'paper' : 'papers'} to mark</a></li></ul>
<div class="two"><section><h2>${u.role === 'admin' ? 'All classes' : 'My classes'}</h2>${list.length ? html`<ul class="rows">${list.map((c) => html`<li><a href="/courses/${c.id}">${icon('book')}<span><b>${c.subject}</b><small>Grade ${c.grade}${c.exam_year && `, ${c.exam_year} A/L`}</small></span><em>${counts.get(c.id) || 0} students</em></a></li>`)}</ul>` : empty(u.role === 'admin' ? 'No classes yet.' : 'No classes are assigned to you yet. Ask the admin to add you as the teacher.', u.role === 'admin' && html`<a class="btn" href="/admin/courses"><span>Add a class</span></a>`)}</section>
<section><h2>New announcement</h2><form method="post" action="/notices" class="panel">${field('Send to', 'course_id', { options: [...(u.role === 'admin' ? [['', 'Everyone']] : []), ...list.map((c) => [c.id, label(c)])] })}${field('Title', 'title', { required: true, maxlength: 120 })}${field('Message', 'text', { rows: 3, maxlength: 2000 })}${btn('Post announcement')}</form></section></div>${noticeList(notices(u))}`));
});
r.post('/notices', need('admin', 'teacher'), (req, res) => {
  const cid = Number(req.body.course_id) || null; const title = str(req.body.title, 120);
  if (cid) { const c = course(cid); if (req.user.role !== 'admin' && c.teacher_id !== req.user.id) fail(403, 'You can only post to your own classes.'); } else if (req.user.role !== 'admin') fail(403, 'Choose one of your classes.');
  if (!title) fail(400, 'Give the announcement a title.');
  insert('notices', { course_id: cid, user_id: req.user.id, title, text: str(req.body.text, 2000), created_at: now() });
  res.done('/home', 'Announcement posted.');
});
r.post('/courses/:id/enrol', need('student'), (req, res) => {
  const c = course(req.params.id); if (!c.published) fail(404, 'That class is not open.');
  run('INSERT OR IGNORE INTO enrolments VALUES(?,?,?)', c.id, req.user.id, now());
  res.done('/courses/' + c.id, c.fee ? `You joined ${c.subject}. Pay for a month to open its lessons.` : `You joined ${c.subject}.`);
});

r.get('/timetable', need(), (req, res) => {
  const days = Map.groupBy(upcoming(req.user), (k) => localInput(k.starts_at).slice(0, 10));
  res.send(page(req, 'Timetable', html`<h1>Timetable</h1>${days.size ? [...days.values()].map((ks) => html`<section class="day"><h2>${dayName(ks[0].starts_at)}</h2><ul class="rows">${ks.map((k) => html`<li><a href="/courses/${k.course_id}"><b class="t">${time(k.starts_at)}</b><span><b>${k.title}</b><small>${label(k)}, ${k.duration} min</small></span></a></li>`)}</ul></section>`) : empty('No classes are scheduled yet.')}`));
});

r.get('/marks', need('student'), (req, res) => {
  const u = req.user;
  const blocks = myCourses(u).map((c) => {
    const rows = [
      ...all(`SELECT q.*, t.id tid, t.score, t.status st, t.submitted_at at FROM attempts t JOIN quizzes q ON q.id=t.quiz_id WHERE t.user_id=? AND q.course_id=? AND t.status<>'open'`, u.id, c.id).map((q) => ({ at: q.at, title: q.title, href: '/quizzes/' + q.id, score: q.st === 'done' && resultsVisible(q) ? q.score : null, wait: q.st === 'done' ? 'Results come out after the paper closes' : 'Being marked', max: totalMarks(q.id), rank: q.kind === 'exam' && q.st === 'done' && resultsVisible(q) ? rank(q.id, q.score) : null })),
      ...all('SELECT a.title,a.id,a.max_marks,s.marks,s.submitted_at at FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.user_id=? AND a.course_id=?', u.id, c.id).map((a) => ({ at: a.at, title: a.title, href: '/assignments/' + a.id, score: a.marks, wait: 'Being marked', max: a.max_marks })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    const done = rows.filter((x) => x.score != null && x.max); const avg = done.length ? Math.round(done.reduce((s, x) => s + (x.score / x.max) * 100, 0) / done.length) : null;
    const held = one('SELECT COUNT(*) n FROM classes k JOIN enrolments e ON e.course_id=k.course_id AND e.user_id=? WHERE k.course_id=? AND julianday(k.starts_at)+k.duration/1440.0<julianday(?) AND k.starts_at>=e.created_at', u.id, c.id, now()).n;
    const came = one("SELECT COUNT(*) n FROM attendance t JOIN classes k ON k.id=t.class_id JOIN enrolments e ON e.course_id=k.course_id AND e.user_id=t.user_id WHERE t.user_id=? AND k.course_id=? AND t.status<>'absent' AND julianday(k.starts_at)+k.duration/1440.0<julianday(?) AND k.starts_at>=e.created_at", u.id, c.id, now()).n;
    return html`<section class="panel"><div class="split"><h2>${label(c)}</h2><p class="sum">${avg != null && html`Average <b>${avg}% (${grade(avg)})</b>`} ${held > 0 && html`Attendance <b>${came} of ${held}</b>`}</p></div>
${rows.length ? html`<div class="scroll"><table><thead><tr><th>Paper</th><th>Marks</th><th class="wide">Percent</th><th>Grade</th><th>Rank</th></tr></thead><tbody>${rows.map((x) => { const p = pct(x.score, x.max); return html`<tr><td><a href="${x.href}">${x.title}</a></td>${x.score == null ? html`<td colspan="4" class="mute">${x.wait}</td>` : html`<td>${num(x.score)} / ${num(x.max)}</td><td class="wide">${bar(p)} ${p}%</td><td><b>${grade(p)}</b></td><td>${x.rank ?? ''}</td>`}</tr>`; })}</tbody></table></div>` : html`<p class="mute">No marks yet. They appear here after your first paper.</p>`}</section>`;
  });
  res.send(page(req, 'Marks', html`<h1>Marks</h1>${blocks.length ? blocks : empty('Join a class to see your marks here.', html`<a class="btn" href="/home"><span>Choose classes</span></a>`)}`));
});

r.get('/payments', need('student'), (req, res) => {
  const u = req.user; const paidCourses = myCourses(u).filter((c) => c.fee > 0); const y = thisMonth();
  const months = [-2, -1, 0, 1].map((d) => { const x = new Date(Date.UTC(+y.slice(0, 4), +y.slice(5) - 1 + d, 15)); return x.toISOString().slice(0, 7); });
  const hist = all('SELECT p.*, c.subject, c.grade, c.exam_year FROM payments p JOIN courses c ON c.id=p.course_id WHERE p.user_id=? ORDER BY p.created_at DESC', u.id);
  const S = { pending: ['Being checked', 'warn'], approved: ['Approved', 'good'], rejected: ['Not accepted', 'bad'] };
  res.send(page(req, 'Payments', html`<h1>Payments</h1>${paidCourses.length ? html`<div class="two"><form class="panel" method="post" action="/payments" enctype="multipart/form-data"><h2>Upload a bank slip</h2>
${field('Class', 'course_id', { value: req.query.course, options: paidCourses.map((c) => [c.id, `${label(c)}: ${money(c.fee)}`]) })}${field('Month', 'month', { value: isMonth(req.query.month) ? req.query.month : y, options: [...new Set([...months, ...(isMonth(req.query.month) ? [req.query.month] : [])])].sort().map((m) => [m, monthName(m)]) })}
${field('Photo or PDF of the slip', 'slip', { type: 'file', accept: '.jpg,.jpeg,.png,.webp,.pdf', required: true })}${btn('Send slip')}</form>
<section class="panel"><h2>Where to pay</h2>${setting('bank') ? html`<p class="pre">${setting('bank')}</p>` : html`<p>Ask the institute for bank details on <a href="https://wa.me/${setting('whatsapp')}">WhatsApp</a>.</p>`}</section></div>` : empty('None of your classes have a monthly fee.')}
${hist.length > 0 && html`<h2>History</h2><div class="scroll"><table><thead><tr><th>Class</th><th>Month</th><th>Amount</th><th>Status</th></tr></thead><tbody>${hist.map((p) => html`<tr><td>${label(p)}</td><td>${monthName(p.month)}</td><td>${money(p.amount)}</td><td><em class="tag ${S[p.status][1]}">${S[p.status][0]}</em> ${p.note}</td></tr>`)}</tbody></table></div>`}`));
});
r.post('/payments', need('student'), upload.array('slip', 1), (req, res) => {
  const c = course(req.body.course_id); const { month } = req.body;
  if (!enrolled(req.user, c) || !isMonth(month)) fail(400, 'Choose a class and a month.');
  if (!req.files?.length) fail(400, 'Attach a photo or PDF of the slip.');
  const old = one('SELECT * FROM payments WHERE course_id=? AND user_id=? AND month=?', c.id, req.user.id, month);
  if (old && old.status !== 'rejected') { discard(req.files); return res.done('/payments', old.status === 'approved' ? 'That month is already paid.' : 'We already have a slip for that month. It is being checked.', 'warn'); }
  let id = old?.id;
  if (old) { removeFiles('slip', id); run("UPDATE payments SET status='pending', note='', amount=?, created_at=? WHERE id=?", c.fee, now(), id); } else id = insert('payments', { course_id: c.id, user_id: req.user.id, month, amount: c.fee, created_at: now() });
  saveFiles(req.files, 'slip', id, req.user.id);
  res.done('/payments', 'Slip sent. The month opens as soon as it is approved.');
});

r.get('/marking', need('teacher', 'admin'), (req, res) => {
  const u = req.user;
  const rows = [...all(`SELECT s.submitted_at at, u.name, a.title, c.subject, c.grade, c.exam_year, '/assignments/'||a.id||'#s'||s.id href FROM submissions s JOIN assignments a ON a.id=s.assignment_id JOIN users u ON u.id=s.user_id JOIN courses c ON c.id=a.course_id WHERE s.marks IS NULL AND a.course_id IN (${scope(u)}) ORDER BY 1 LIMIT 300`, u.id),
    ...all(`SELECT t.submitted_at at, u.name, q.title, c.subject, c.grade, c.exam_year, '/attempts/'||t.id href FROM attempts t JOIN quizzes q ON q.id=t.quiz_id JOIN users u ON u.id=t.user_id JOIN courses c ON c.id=q.course_id WHERE t.status='marking' AND q.course_id IN (${scope(u)}) ORDER BY 1 LIMIT 300`, u.id)].sort((a, b) => (a.at < b.at ? -1 : 1));
  res.send(page(req, 'Marking', html`<h1>Marking</h1>${rows.length ? html`<p>Oldest first. Multiple-choice answers are marked automatically.</p><ul class="rows">${rows.map((x) => html`<li><a href="${x.href}">${icon('pen')}<span><b>${x.name}</b><small>${x.title}. ${label(x)}</small></span><em>${dateTime(x.at)}</em></a></li>`)}</ul>` : empty('Everything is marked.')}`));
});
export default r;
