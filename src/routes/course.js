import { Router } from 'express';
import { html, page, icon, empty, btn, field, check, raw, bar } from '../html.js';
import { one, all, run, insert, update, tx } from '../db.js';
import { need } from '../auth.js';
import { now, plus, dateTime, date, time, localInput, fromLocal, monthName, thisMonth, isMonth, str, int, num, pct, grade, embed, httpUrl, csv, money, fail } from '../util.js';
import { course, item, manages, mustManage, mustView, paidMonths, unlocked, open, manage } from '../access.js';
import { upload, saveFiles, removeFiles, filesOf, sendFile, sweepFiles, ACCEPT } from '../files.js';
import { totalMarks } from '../grading.js';
import { label } from './home.js';
import { zoomReady, createMeeting } from '../zoom.js';

const r = Router();
const staff = need('teacher', 'admin');
const students = (cid) => all('SELECT u.id,u.name,u.login,u.exam_year,u.guardian_phone,e.created_at joined FROM enrolments e JOIN users u ON u.id=e.user_id WHERE e.course_id=? ORDER BY u.name', cid);

const top = (u, c, tab) => html`<header class="course"><h1>${c.subject}</h1><p>${c.title_si && html`<span lang="si" class="si">${c.title_si}.</span>`} Grade ${c.grade}${c.exam_year && `, ${c.exam_year} A/L`}${c.teacher && `. Teacher: ${c.teacher}`}</p>
<nav class="tabs" aria-label="Class pages">${[['', 'Lessons'], ['/questions', 'Questions'], ...(manages(u, c) ? [['/students', 'Students'], ['/attendance', 'Attendance'], ['/marks', 'Mark sheet']] : [])].map(([p, l]) => html`<a href="/courses/${c.id}${p}" ${p === tab ? raw('aria-current="page"') : ''}>${l}</a>`)}</nav></header>`;

// ---------- Lessons ----------
r.get('/courses/:id', need(), (req, res) => {
  const u = req.user; const c = course(req.params.id); const boss = manages(u, c);
  if (u.role === 'student' && !one('SELECT 1 FROM enrolments WHERE course_id=? AND user_id=?', c.id, u.id)) {
    if (!c.published) fail(404, 'That class could not be found.');
    return res.send(page(req, c.subject, html`${top(u, c, '')}<section class="panel narrow">${c.about && html`<p class="pre">${c.about}</p>`}<p>${c.fee ? `${money(c.fee)} a month.` : 'No monthly fee.'}</p><form method="post" action="/courses/${c.id}/enrol">${btn('Join this class', 'big')}</form></section>`));
  }
  mustView(u, c); const paid = paidMonths(u, c); const t = now();
  const items = [
    ...all('SELECT k.*, (SELECT status FROM attendance a WHERE a.class_id=k.id AND a.user_id=?) att FROM classes k WHERE course_id=?', u.id, c.id).map((k) => { const end = plus(k.starts_at, k.duration); const live = plus(k.starts_at, -15) <= t && end > t;
      return { ...k, type: 'classes', ic: 'live', href: boss ? `/classes/${k.id}` : live ? `/classes/${k.id}/join` : null, sort: k.starts_at, live, meta: `Live class, ${dateTime(k.starts_at)}`, tag: live ? ['Join now', 'live'] : end < t ? (boss ? null : k.att ? [{ present: 'Attended', late: 'Late', absent: 'Absent' }[k.att], k.att === 'absent' ? 'bad' : 'good'] : null) : ['Upcoming', ''] }; }),
    ...all('SELECT * FROM materials WHERE course_id=?', c.id).map((m) => ({ ...m, type: 'materials', ic: m.kind === 'recording' ? 'play' : 'file', href: `/materials/${m.id}`, sort: m.created_at, meta: m.kind === 'recording' ? 'Recording' : 'Tute' })),
    ...all('SELECT a.*, s.id sid, s.marks FROM assignments a LEFT JOIN submissions s ON s.assignment_id=a.id AND s.user_id=? WHERE course_id=?', u.id, c.id).map((a) => ({ ...a, type: 'assignments', ic: 'pen', href: `/assignments/${a.id}`, sort: a.created_at, meta: `Assignment, due ${dateTime(a.due_at)}`, tag: boss ? null : a.marks != null ? [`${num(a.marks)} / ${num(a.max_marks)}`, 'good'] : a.sid ? ['Handed in', 'good'] : a.due_at < t ? ['Missed', 'bad'] : ['To do', 'warn'] })),
    ...all('SELECT q.*, s.status st FROM quizzes q LEFT JOIN attempts s ON s.quiz_id=q.id AND s.user_id=? WHERE course_id=?', u.id, c.id).filter((q) => boss || q.published).map((q) => ({ ...q, type: 'quizzes', ic: 'quiz', href: `/quizzes/${q.id}`, sort: q.opens_at, meta: `${q.kind === 'exam' ? 'Exam' : 'Quiz'}, ${q.duration} min. ${q.opens_at > t ? 'Opens ' + dateTime(q.opens_at) : 'Closes ' + dateTime(q.closes_at)}`, tag: boss ? (q.published ? null : ['Draft', 'warn']) : q.st === 'open' ? ['In progress', 'live'] : q.st ? ['Finished', 'good'] : q.closes_at < t ? ['Missed', 'bad'] : q.opens_at > t ? ['Upcoming', ''] : ['Open', 'warn'] })),
  ];
  const months = [...Map.groupBy(items, (i) => i.month)].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  res.send(page(req, c.subject, html`${top(u, c, '')}
${boss && html`<nav class="adders" aria-label="Add to this class"><b>Add</b>${[['classes', 'live', 'Live class'], ['recordings', 'play', 'Recording'], ['tutes', 'file', 'Tute'], ['assignments', 'pen', 'Assignment'], ['quizzes', 'quiz', 'Quiz or exam']].map(([k, i, l]) => html`<a href="/courses/${c.id}/new/${k}">${icon(i)}${l}</a>`)}</nav>`}
${months.length ? months.map(([m, list]) => { const openM = boss || c.fee === 0 || paid.has(m); list.sort((a, b) => (a.sort < b.sort ? 1 : -1));
    return html`<section class="month"><div class="split"><h2>${monthName(m)}</h2>${!openM && html`<a class="btn small" href="/payments?course=${c.id}&month=${m}"><span>Pay to open</span></a>`}</div>
<ul class="rows">${list.map((i) => { const ok = openM || i.free; const inner = html`${icon(ok ? i.ic : 'lock')}<span><b>${i.title}</b><small>${i.meta}</small></span>${i.free && !openM ? html`<em class="tag good">Free</em>` : boss && i.free ? html`<em class="tag">Free</em>` : ''}${i.tag && ok && html`<em class="tag ${i.tag[1]}">${i.tag[0]}</em>`}`; return html`<li class="${ok ? '' : 'locked'}">${ok && i.href ? html`<a href="${i.href}">${inner}</a>` : html`<div>${inner}</div>`}</li>`; })}</ul></section>`; })
    : empty(boss ? 'This class is empty. Add the first live class or tute above.' : 'Lessons will appear here when your teacher adds them.')}`));
});

// ---------- Adding and editing lessons ----------
const common = (v) => html`${field('Month', 'month', { type: 'month', value: v.month || thisMonth(), required: true, pattern: '20\\d\\d-\\d\\d', hint: 'Students who paid for this month can open it.' })}${check('Free for every enrolled student', 'free', v.free)}`;
const when = (l, n, v, hint) => field(l, n, { type: 'datetime-local', value: localInput(v), required: true, hint });
const files = (scope, v) => { const f = v.id ? filesOf(scope, v.id) : []; return html`${f.length > 0 && html`<p>Current files: ${f.map((x) => html`<a href="/files/${x.id}">${x.name}</a> `)}</p>`}`; };
const FORMS = {
  classes: { one: 'live class', table: 'classes',
    form: (v) => html`${field('Title', 'title', { value: v.title, required: true, maxlength: 150 })}${when('Starts', 'starts_at', v.starts_at)}${field('Length in minutes', 'duration', { type: 'number', min: 10, max: 600, value: v.duration || 120, required: true })}
${field('Zoom link', 'zoom_url', { type: 'url', value: v.zoom_url, required: !zoomReady, hint: zoomReady ? 'Leave blank to create the Zoom meeting automatically.' : 'Paste the invite link from Zoom.' })}${field('Zoom passcode (optional)', 'passcode', { value: v.passcode, maxlength: 40 })}`,
    parse: async (b) => { const o = { title: str(b.title, 150), starts_at: fromLocal(b.starts_at), duration: int(b.duration, 10, 600, 120), zoom_url: httpUrl(b.zoom_url), passcode: str(b.passcode, 40) };
      if (!o.starts_at) fail(400, 'Choose when the class starts.');
      if (o.title && !o.zoom_url && zoomReady) { try { Object.assign(o, await createMeeting(o)); } catch (e) { console.error(e.message); fail(502, 'Zoom did not create the meeting. Go back and paste a Zoom link instead.'); } }
      if (!o.zoom_url) fail(400, 'Paste a Zoom link that starts with https://'); return o; } },
  recordings: { one: 'recording', table: 'materials', scope: 'material', kind: 'recording',
    form: (v) => html`${field('Title', 'title', { value: v.title, required: true, maxlength: 150 })}${field('Google Drive or YouTube link', 'url', { type: 'url', value: v.url, required: true, hint: 'In Drive, set sharing to "Anyone with the link" as Viewer, and turn off downloads.' })}`,
    parse: (b) => { const url = httpUrl(b.url); if (!embed(url)) fail(400, 'That is not a Google Drive file link or a YouTube link. Copy the link of the video file, not the folder.'); return { title: str(b.title, 150), url, kind: 'recording' }; } },
  tutes: { one: 'tute', table: 'materials', scope: 'material', kind: 'tute',
    form: (v) => html`${field('Title', 'title', { value: v.title, required: true, maxlength: 150 })}${files('material', v)}${field(v.id ? 'Replace files' : 'Files', 'files', { type: 'file', accept: ACCEPT, multiple: true, hint: 'PDF, Word, PowerPoint, Excel or photos. Up to 20 MB each.' })}${field('Or a link', 'url', { type: 'url', value: v.url })}`,
    parse: (b, f, v) => { const url = httpUrl(b.url); if (!url && !f?.length && !(v.id && filesOf('material', v.id).length)) fail(400, 'Attach a file or paste a link.'); return { title: str(b.title, 150), url, kind: 'tute' }; } },
  assignments: { one: 'assignment', table: 'assignments', scope: 'assignment',
    form: (v) => html`${field('Title', 'title', { value: v.title, required: true, maxlength: 150 })}${field('Instructions', 'instructions', { value: v.instructions, rows: 5 })}${files('assignment', v)}${field(v.id ? 'Replace question paper' : 'Question paper (optional)', 'files', { type: 'file', accept: ACCEPT, multiple: true })}${when('Due', 'due_at', v.due_at)}${field('Total marks', 'max_marks', { type: 'number', min: 1, max: 1000, value: v.max_marks || 100, required: true })}${check('Accept late work', 'allow_late', v.allow_late)}`,
    parse: (b) => { const o = { title: str(b.title, 150), instructions: str(b.instructions), due_at: fromLocal(b.due_at), max_marks: int(b.max_marks, 1, 1000, 100), allow_late: b.allow_late ? 1 : 0 }; if (!o.due_at) fail(400, 'Choose a due date.'); return o; } },
  quizzes: { one: 'quiz or exam', table: 'quizzes',
    form: (v) => html`${field('Type', 'kind', { value: v.kind, options: [['quiz', 'Quiz'], ['exam', 'Exam (students see their rank)']] })}${field('Title', 'title', { value: v.title, required: true, maxlength: 150 })}${field('Instructions', 'instructions', { value: v.instructions, rows: 3 })}${when('Opens', 'opens_at', v.opens_at)}${when('Closes', 'closes_at', v.closes_at, 'Every paper is collected at this time.')}${field('Time allowed in minutes', 'duration', { type: 'number', min: 1, max: 600, value: v.duration || 60, required: true })}${field('Show results', 'results', { value: v.results, options: [['after_close', 'After the paper closes'], ['instant', 'As soon as a student finishes']] })}${check('Shuffle questions and answers', 'shuffle', v.id ? v.shuffle : 1)}`,
    parse: (b) => { const o = { kind: b.kind === 'exam' ? 'exam' : 'quiz', title: str(b.title, 150), instructions: str(b.instructions), opens_at: fromLocal(b.opens_at), closes_at: fromLocal(b.closes_at), duration: int(b.duration, 1, 600, 60), results: b.results === 'instant' ? 'instant' : 'after_close', shuffle: b.shuffle ? 1 : 0 }; if (!o.opens_at || !o.closes_at || o.closes_at <= o.opens_at) fail(400, 'The closing time must be after the opening time.'); return o; } },
};
const FKEYS = (row, table) => (table === 'materials' ? (row.kind === 'recording' ? 'recordings' : 'tutes') : table);
const formPage = (req, c, F, v, action) => page(req, v.id ? 'Edit' : 'Add', html`<p><a href="/courses/${c.id}">Back to ${label(c)}</a></p><h1>${v.id ? `Edit ${F.one}` : `Add ${F.one}`}</h1><form class="panel narrow" method="post" action="${action}" enctype="multipart/form-data">${F.form(v)}${common(v)}${btn(v.id ? 'Save changes' : F.table === 'quizzes' ? 'Save and add questions' : `Add ${F.one}`)}</form>
${v.id && html`<form method="post" action="/${F.table}/${v.id}/delete" data-confirm="Delete “${v.title}”? This also deletes any answers, marks or attendance inside it. You cannot undo this.">${btn('Delete', 'danger')}</form>`}`);

r.get('/courses/:id/new/:kind', staff, (req, res) => { const c = mustManage(req.user, course(req.params.id)); const F = Object.hasOwn(FORMS, req.params.kind) && FORMS[req.params.kind] || fail(404, 'Page not found.'); res.send(formPage(req, c, F, {}, req.originalUrl.split('?')[0])); });
async function save(req, res, c, F, v) {
  const b = req.body; const o = await F.parse(b, req.files, v); if (!o.title) fail(400, 'Give it a title.'); if (!isMonth(b.month)) fail(400, 'Choose a month.');
  Object.assign(o, { month: b.month, free: b.free ? 1 : 0 }); let id = v.id;
  if (id) update(F.table, id, o); else id = insert(F.table, { ...o, course_id: c.id, created_at: now() });
  if (req.files?.length && F.scope) { removeFiles(F.scope, id); saveFiles(req.files, F.scope, id, req.user.id); }
  res.done(F.table === 'quizzes' ? `/quizzes/${id}` : `/courses/${c.id}`, v.id ? 'Changes saved.' : `“${o.title}” added.`);
}
const early = (table) => (req, res, next) => { if (table) manage(req.user, table, req.params.id); else mustManage(req.user, course(req.params.id)); next(); }; // permission first, upload after
r.post('/courses/:id/new/:kind', staff, early(), upload.array('files', 10), (req, res) => { const F = Object.hasOwn(FORMS, req.params.kind) && FORMS[req.params.kind] || fail(404, 'Page not found.'); return save(req, res, course(req.params.id), F, {}); });
for (const table of ['classes', 'materials', 'assignments', 'quizzes']) {
  r.get(`/${table}/:id/edit`, staff, (req, res) => { const [v, c] = manage(req.user, table, req.params.id); res.send(formPage(req, c, FORMS[FKEYS(v, table)], v, `/${table}/${v.id}/edit`)); });
  r.post(`/${table}/:id/edit`, staff, early(table), upload.array('files', 10), (req, res) => { const [v, c] = manage(req.user, table, req.params.id); return save(req, res, c, FORMS[FKEYS(v, table)], v); });
  r.post(`/${table}/:id/delete`, staff, (req, res) => { const [v, c] = manage(req.user, table, req.params.id); run(`DELETE FROM ${table} WHERE id=?`, v.id); sweepFiles(); res.done('/courses/' + c.id, `“${v.title}” deleted.`); });
}
const editLink = (table, v) => html`<a class="btn small quiet" href="/${table}/${v.id}/edit"><span>Edit</span></a>`;

// ---------- Live classes and attendance ----------
r.get('/classes/:id/join', need(), (req, res) => {
  const [k, c] = open(req.user, 'classes', req.params.id); const t = now();
  if (!manages(req.user, c)) {
    if (plus(k.starts_at, -15) > t) return res.done('/courses/' + c.id, `The class opens 15 minutes before it starts, at ${time(plus(k.starts_at, -15))}.`, 'warn');
    if (plus(k.starts_at, k.duration) < t) return res.done('/courses/' + c.id, 'This class has ended. Look for the recording.', 'warn');
    run('INSERT OR IGNORE INTO attendance VALUES(?,?,?,?)', k.id, req.user.id, plus(k.starts_at, 15) < t ? 'late' : 'present', t);
  }
  res.set('Referrer-Policy', 'no-referrer').redirect(k.zoom_url);
});
r.get('/classes/:id', staff, (req, res) => {
  const [k, c] = manage(req.user, 'classes', req.params.id); const at = new Map(all('SELECT * FROM attendance WHERE class_id=?', k.id).map((a) => [a.user_id, a])); const list = students(c.id);
  res.send(page(req, k.title, html`<p><a href="/courses/${c.id}">Back to ${label(c)}</a></p><div class="split"><h1>${k.title}</h1>${editLink('classes', k)}</div><p>${dateTime(k.starts_at)}, ${k.duration} minutes.${k.passcode && ` Passcode: ${k.passcode}`}</p><p><a class="btn" href="/classes/${k.id}/join"><span>Start class in Zoom</span></a></p>
<h2>Attendance</h2><p>Students are marked present when they join from the LMS, or late after 15 minutes. Correct anything below.</p>
${list.length ? html`<form method="post" action="/classes/${k.id}/attendance"><div class="scroll"><table><thead><tr><th>Student</th><th>Joined</th><th>Attendance</th></tr></thead><tbody>${list.map((s) => html`<tr><td>${s.name}</td><td>${time(at.get(s.id)?.joined_at)}</td><td><select name="a${s.id}" aria-label="Attendance for ${s.name}">${[['', 'Not marked'], ['present', 'Present'], ['late', 'Late'], ['absent', 'Absent']].map(([v, l]) => html`<option value="${v}" ${v === (at.get(s.id)?.status || '') ? raw('selected') : ''}>${l}</option>`)}</select></td></tr>`)}</tbody></table></div><div class="row">${btn('Save attendance')}<button class="btn quiet" name="rest" value="1"><span>Save and mark the rest absent</span></button></div></form>` : empty('No students have joined this class yet.')}`));
});
r.post('/classes/:id/attendance', staff, (req, res) => {
  const [k, c] = manage(req.user, 'classes', req.params.id);
  tx(() => { for (const s of students(c.id)) { let v = req.body['a' + s.id]; if (!v && req.body.rest) v = 'absent';
    if (['present', 'late', 'absent'].includes(v)) run('INSERT INTO attendance VALUES(?,?,?,NULL) ON CONFLICT DO UPDATE SET status=excluded.status', k.id, s.id, v); else if (v === '') run('DELETE FROM attendance WHERE class_id=? AND user_id=?', k.id, s.id); } });
  res.done('/classes/' + k.id, 'Attendance saved.');
});
const attendanceTable = (c) => { const ks = all('SELECT * FROM classes WHERE course_id=? AND starts_at<? ORDER BY starts_at', c.id, now()); const m = new Map(all('SELECT a.* FROM attendance a JOIN classes k ON k.id=a.class_id WHERE k.course_id=?', c.id).map((a) => [a.class_id + ':' + a.user_id, a.status])); return { ks, m, list: students(c.id) }; };
r.get('/courses/:id/attendance', staff, (req, res) => {
  const c = mustManage(req.user, course(req.params.id)); const { ks, m, list } = attendanceTable(c); const L = { present: 'Yes', late: 'Late', absent: 'No' };
  const rows = list.map((s) => { const a = ks.map((k) => m.get(k.id + ':' + s.id)); return { s, a, p: pct(a.filter((x) => x && x !== 'absent').length, ks.length) }; });
  if (req.query.csv !== undefined) return res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="attendance-${c.id}.csv"` }).send(csv([['Student', 'Phone', ...ks.map((k) => `${k.title} (${date(k.starts_at)})`), 'Percent'], ...rows.map((x) => [x.s.name, x.s.login, ...x.a.map((v) => v || ''), x.p])]));
  res.send(page(req, 'Attendance', html`${top(req.user, c, '/attendance')}${ks.length && list.length ? html`<p><a class="btn small quiet" href="?csv"><span>Download for Excel</span></a></p><div class="scroll"><table class="sheet"><thead><tr><th>Student</th><th>Total</th>${ks.map((k) => html`<th><a href="/classes/${k.id}">${date(k.starts_at)}</a></th>`)}</tr></thead><tbody>${rows.map((x) => html`<tr><th scope="row">${x.s.name}</th><td><b>${x.p}%</b></td>${x.a.map((v) => html`<td class="a-${v || 'none'}">${L[v] || ''}</td>`)}</tr>`)}</tbody></table></div>` : empty('Attendance appears here after the first live class.')}`));
});

// ---------- Recordings and tutes ----------
r.get('/materials/:id', need(), (req, res) => {
  const [m, c] = open(req.user, 'materials', req.params.id); const e = embed(m.url); const f = filesOf('material', m.id); const u = req.user;
  res.send(page(req, m.title, html`<p><a href="/courses/${c.id}">Back to ${label(c)}</a></p><div class="split"><h1>${m.title}</h1>${manages(u, c) && editLink('materials', m)}</div>
${e && html`<div class="player" id="player"><iframe src="${e}" title="${m.title}" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe>${u.role === 'student' && html`<span class="mark" aria-hidden="true">${u.name} ${u.login}</span>`}</div><p class="row"><button class="btn small quiet" type="button" data-full="player"><span>Full screen</span></button></p>`}
${m.url && !e && html`<p><a class="btn" href="${m.url}" target="_blank" rel="noopener noreferrer"><span>Open the link</span></a></p>`}
${f.length > 0 && html`<ul class="rows">${f.map((x) => html`<li><a href="/files/${x.id}" target="_blank">${icon('file')}<span><b>${x.name}</b><small>${num(x.size / 1048576)} MB</small></span><em>Open</em></a></li>`)}</ul>`}`));
});
r.get('/files/:id', need(), sendFile);

// ---------- Assignments ----------
r.get('/assignments/:id', need(), (req, res) => {
  const [a, c] = open(req.user, 'assignments', req.params.id); const u = req.user; const boss = manages(u, c); const fl = (l) => l.length > 0 && html`<ul class="files">${l.map((x) => html`<li><a href="/files/${x.id}" target="_blank">${x.name}</a></li>`)}</ul>`;
  const headr = html`<p><a href="/courses/${c.id}">Back to ${label(c)}</a></p><div class="split"><h1>${a.title}</h1>${boss && editLink('assignments', a)}</div><p>Due ${dateTime(a.due_at)}. ${num(a.max_marks)} marks.</p>${a.instructions && html`<p class="pre prose">${a.instructions}</p>`}${fl(filesOf('assignment', a.id))}`;
  if (boss) {
    const subs = all('SELECT s.*, u.name FROM submissions s JOIN users u ON u.id=s.user_id WHERE assignment_id=? ORDER BY (s.marks IS NOT NULL), u.name', a.id); const missing = students(c.id).filter((s) => !subs.some((x) => x.user_id === s.id));
    return res.send(page(req, a.title, html`${headr}<h2>Handed in: ${subs.length} of ${subs.length + missing.length}</h2>${subs.map((s) => html`<section class="panel" id="s${s.id}"><div class="split"><h3>${s.name}</h3><small>${dateTime(s.submitted_at)}${s.submitted_at > a.due_at && ' (late)'}</small></div>${s.text && html`<p class="pre prose">${s.text}</p>`}${fl(filesOf('submission', s.id))}
<form method="post" action="/submissions/${s.id}/mark" class="markrow">${field(`Marks out of ${num(a.max_marks)}`, 'marks', { type: 'number', min: 0, max: a.max_marks, step: 0.5, value: s.marks, required: true })}${field('Feedback', 'feedback', { value: s.feedback, maxlength: 1000 })}${btn(s.marks == null ? 'Save marks' : 'Update marks', 'small')}</form></section>`)}${missing.length > 0 && html`<h2>Not handed in</h2><p>${missing.map((s) => s.name).join(', ')}</p>`}`));
  }
  const s = one('SELECT * FROM submissions WHERE assignment_id=? AND user_id=?', a.id, u.id); const openNow = (a.due_at > now() || a.allow_late) && s?.marks == null;
  res.send(page(req, a.title, html`${headr}${s?.marks != null && html`<section class="result"><p class="big">${num(s.marks)} / ${num(a.max_marks)}</p>${bar(pct(s.marks, a.max_marks))}<p>Grade ${grade(pct(s.marks, a.max_marks))}</p>${s.feedback && html`<p class="pre">${s.feedback}</p>`}</section>`}
${s && html`<section class="panel narrow"><h2>Your answer</h2><p>Handed in ${dateTime(s.submitted_at)}</p>${s.text && html`<p class="pre">${s.text}</p>`}${fl(filesOf('submission', s.id))}</section>`}
${openNow ? html`<form class="panel narrow" method="post" action="/assignments/${a.id}/submit" enctype="multipart/form-data"><h2>${s ? 'Replace your answer' : 'Hand in your answer'}</h2>${field('Photos or PDF of your answer', 'files', { type: 'file', accept: ACCEPT, multiple: true, hint: 'Up to 10 files, 20 MB each.' })}${field('Or type it here', 'text', { rows: 5, value: s?.text })}${btn(s ? 'Replace answer' : 'Hand in')}</form>` : !s && html`<div class="flash bad">The due date has passed and late work is not accepted.</div>`}`));
});
r.post('/assignments/:id/submit', need('student'), (req, res, next) => { open(req.user, 'assignments', req.params.id); next(); }, upload.array('files', 10), (req, res) => {
  const [a] = open(req.user, 'assignments', req.params.id); if (a.due_at < now() && !a.allow_late) fail(400, 'The due date has passed.');
  const text = str(req.body.text, 20000); if (!text && !req.files?.length) fail(400, 'Attach your answer or type it in.');
  const old = one('SELECT * FROM submissions WHERE assignment_id=? AND user_id=?', a.id, req.user.id); if (old?.marks != null) fail(400, 'This is already marked, so it cannot be replaced.');
  let id = old?.id; if (id) run('UPDATE submissions SET text=?, submitted_at=? WHERE id=?', text, now(), id); else id = insert('submissions', { assignment_id: a.id, user_id: req.user.id, text, submitted_at: now() });
  if (req.files?.length) { removeFiles('submission', id); saveFiles(req.files, 'submission', id, req.user.id); }
  res.done('/assignments/' + a.id, 'Handed in.');
});
r.post('/submissions/:id/mark', staff, (req, res) => {
  const s = one('SELECT * FROM submissions WHERE id=?', Number(req.params.id)) || fail(404, 'That answer could not be found.'); const [a] = manage(req.user, 'assignments', s.assignment_id);
  const m = Number(req.body.marks); if (req.body.marks === '' || !(m >= 0 && m <= a.max_marks)) fail(400, `Enter marks from 0 to ${a.max_marks}.`);
  run('UPDATE submissions SET marks=?, feedback=?, graded_at=? WHERE id=?', m, str(req.body.feedback, 1000), now(), s.id); res.done(`/assignments/${a.id}#s${s.id}`, 'Marks saved.');
});

// ---------- Students, mark sheet, questions ----------
r.get('/courses/:id/students', staff, (req, res) => {
  const c = mustManage(req.user, course(req.params.id)); const list = students(c.id); const m = thisMonth(); const paid = new Set(all("SELECT user_id FROM payments WHERE course_id=? AND month=? AND status='approved'", c.id, m).map((x) => x.user_id));
  res.send(page(req, 'Students', html`${top(req.user, c, '/students')}${req.user.role === 'admin' && html`<form method="post" action="/courses/${c.id}/students" class="inline">${field('Add a student by phone number', 'login', { required: true })}${btn('Add student')}</form>`}
${list.length ? html`<div class="scroll"><table><thead><tr><th>Student</th><th>Phone</th><th>Guardian</th><th>Joined</th>${c.fee > 0 && html`<th>${monthName(m)}</th>`}${req.user.role === 'admin' && html`<th></th>`}</tr></thead><tbody>${list.map((s) => html`<tr><td>${s.name}</td><td>${s.login}</td><td>${s.guardian_phone}</td><td>${date(s.joined)}</td>${c.fee > 0 && html`<td>${paid.has(s.id) ? html`<em class="tag good">Paid</em>` : html`<em class="tag warn">Not paid</em>`}</td>`}${req.user.role === 'admin' && html`<td><form method="post" action="/courses/${c.id}/students/${s.id}/remove" data-confirm="Remove ${s.name} from this class? Their marks are kept."><button class="link">Remove</button></form></td>`}</tr>`)}</tbody></table></div>` : empty('No students yet.')}`));
});
r.post('/courses/:id/students', need('admin'), async (req, res) => { const c = course(req.params.id); const { normLogin } = await import('../util.js'); const s = one("SELECT id,name FROM users WHERE login=? AND role='student'", normLogin(req.body.login)); if (!s) return res.done(`/courses/${c.id}/students`, 'No student has that phone number.', 'bad'); run('INSERT OR IGNORE INTO enrolments VALUES(?,?,?)', c.id, s.id, now()); res.done(`/courses/${c.id}/students`, `${s.name} added.`); });
r.post('/courses/:id/students/:uid/remove', need('admin'), (req, res) => { const c = course(req.params.id); run('DELETE FROM enrolments WHERE course_id=? AND user_id=?', c.id, Number(req.params.uid)); res.done(`/courses/${c.id}/students`, 'Student removed.'); });

r.get('/courses/:id/marks', staff, (req, res) => {
  const c = mustManage(req.user, course(req.params.id)); const list = students(c.id);
  const cols = [...all('SELECT * FROM quizzes WHERE course_id=? AND published=1', c.id).map((q) => ({ key: 'q' + q.id, title: q.title, at: q.opens_at, max: totalMarks(q.id), href: '/quizzes/' + q.id })), ...all('SELECT * FROM assignments WHERE course_id=?', c.id).map((a) => ({ key: 'a' + a.id, title: a.title, at: a.created_at, max: a.max_marks, href: '/assignments/' + a.id }))].sort((a, b) => (a.at < b.at ? -1 : 1));
  const m = new Map([...all("SELECT 'q'||t.quiz_id||':'||t.user_id k, t.score v FROM attempts t JOIN quizzes q ON q.id=t.quiz_id WHERE q.course_id=? AND t.status='done'", c.id), ...all("SELECT 'a'||s.assignment_id||':'||s.user_id k, s.marks v FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.course_id=? AND s.marks IS NOT NULL", c.id)].map((x) => [x.k, x.v]));
  const rows = list.map((s) => { const v = cols.map((k) => m.get(k.key + ':' + s.id)); const p = v.map((x, i) => (x == null || !cols[i].max ? null : (x / cols[i].max) * 100)).filter((x) => x != null); return { s, v, avg: p.length ? Math.round(p.reduce((a, b) => a + b, 0) / p.length) : null }; }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
  if (req.query.csv !== undefined) return res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="marks-${c.id}.csv"` }).send(csv([['Student', 'Phone', ...cols.map((k) => `${k.title} (/${num(k.max)})`), 'Average %', 'Grade'], ...rows.map((x) => [x.s.name, x.s.login, ...x.v.map(num), x.avg ?? '', x.avg == null ? '' : grade(x.avg)])]));
  res.send(page(req, 'Mark sheet', html`${top(req.user, c, '/marks')}${cols.length && list.length ? html`<p>Highest average first. Averages use only the papers a student has marks for.</p><p><a class="btn small quiet" href="?csv"><span>Download for Excel</span></a></p><div class="scroll"><table class="sheet"><thead><tr><th>Student</th><th>Average</th>${cols.map((k) => html`<th><a href="${k.href}">${k.title}</a><small>out of ${num(k.max)}</small></th>`)}</tr></thead><tbody>${rows.map((x) => html`<tr><th scope="row">${x.s.name}</th><td>${x.avg != null && html`<b>${x.avg}% ${grade(x.avg)}</b>`}</td>${x.v.map((v) => html`<td>${num(v)}</td>`)}</tr>`)}</tbody></table></div>` : empty('Marks appear here after the first quiz or assignment.')}`));
});

r.get('/courses/:id/questions', need(), (req, res) => {
  const c = mustView(req.user, course(req.params.id)); const ps = all('SELECT p.*, u.name, u.role FROM posts p JOIN users u ON u.id=p.user_id WHERE course_id=? ORDER BY p.created_at DESC LIMIT 500', c.id); const kids = Map.groupBy(ps.filter((p) => p.parent_id).reverse(), (p) => p.parent_id); const may = (p) => p.user_id === req.user.id || manages(req.user, c);
  const post = (p) => html`<div class="post" id="p${p.id}"><p><b>${p.name}</b>${p.role !== 'student' && html` <em class="tag">Teacher</em>`} <small>${dateTime(p.created_at)}</small></p><p class="pre">${p.text}</p>${may(p) && html`<form method="post" action="/posts/${p.id}/delete" data-confirm="Delete this message?"><button class="link">Delete</button></form>`}</div>`;
  res.send(page(req, 'Questions', html`${top(req.user, c, '/questions')}<form class="panel" method="post" action="/courses/${c.id}/questions">${field('Ask the class a question', 'text', { rows: 3, required: true, maxlength: 2000 })}${btn('Post question')}</form>
${ps.filter((p) => !p.parent_id).map((p) => html`<section class="thread">${post(p)}${(kids.get(p.id) || []).map(post)}<form method="post" action="/courses/${c.id}/questions" class="reply"><input type="hidden" name="parent" value="${p.id}"><input name="text" aria-label="Reply to ${p.name}" placeholder="Write a reply" required maxlength="2000">${btn('Reply', 'small quiet')}</form></section>`)}`));
});
r.post('/courses/:id/questions', need(), (req, res) => {
  const c = mustView(req.user, course(req.params.id)); const text = str(req.body.text, 2000); if (!text) fail(400, 'Write something first.'); const pid = Number(req.body.parent) || null;
  if (pid && !one('SELECT 1 FROM posts WHERE id=? AND course_id=? AND parent_id IS NULL', pid, c.id)) fail(404, 'That question was deleted.');
  insert('posts', { course_id: c.id, parent_id: pid, user_id: req.user.id, text, created_at: now() }); res.done(`/courses/${c.id}/questions`, pid ? 'Reply posted.' : 'Question posted.');
});
r.post('/posts/:id/delete', need(), (req, res) => { const p = one('SELECT * FROM posts WHERE id=?', Number(req.params.id)) || fail(404, 'Already deleted.'); if (p.user_id !== req.user.id && !manages(req.user, course(p.course_id))) fail(403, 'You can only delete your own messages.'); run('DELETE FROM posts WHERE id=?', p.id); res.done(`/courses/${p.course_id}/questions`, 'Message deleted.'); });
export default r;
