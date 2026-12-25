import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';

process.env.NODE_ENV = 'test'; process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lms-'));
let zoomBody; const zoom = http.createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { s.setHeader('Content-Type', 'application/json'); if (q.url.startsWith('/oauth')) return s.end('{"access_token":"t","expires_in":3600}'); zoomBody = JSON.parse(b); s.end('{"join_url":"https://zoom.us/j/999","password":"pw1"}'); }); });
await new Promise((r) => zoom.listen(0, r)); const zu = `http://127.0.0.1:${zoom.address().port}`;
Object.assign(process.env, { ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c', ZOOM_OAUTH_URL: zu + '/oauth', ZOOM_API_URL: zu });
const { app } = await import('../src/app.js'); const { insert, one, run, db } = await import('../src/db.js'); const { hash } = await import('../src/auth.js');
const { now, plus, thisMonth, localInput, embed, csv, fromLocal } = await import('../src/util.js'); const { sweepAttempts } = await import('../src/grading.js');
let srv, B, id = {}; const PW = 'test-pass-123'; const m = thisMonth(); const jar = {};

async function call(who, method, url, body, headers = {}) {
  const opt = { method, redirect: 'manual', headers: { Origin: B, ...(jar[who] ? { Cookie: jar[who] } : {}), ...headers } };
  if (body instanceof FormData) opt.body = body; else if (body?.json) { opt.body = JSON.stringify(body.json); opt.headers['Content-Type'] = 'application/json'; } else if (body) opt.body = new URLSearchParams(body);
  const r = await fetch(B + url, opt); const c = r.headers.getSetCookie().find((x) => x.startsWith('ngm_session=')); if (c) jar[who] = c.split(';')[0];
  return { status: r.status, text: await r.text(), to: r.headers.get('location'), h: r.headers };
}
const get = (w, u) => call(w, 'GET', u); const post = (w, u, b, h) => call(w, 'POST', u, b, h);
before(async () => {
  srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); }); B = `http://127.0.0.1:${srv.address().port}`; const password = await hash(PW);
  for (const [k, role] of [['admin', 'admin'], ['teach', 'teacher'], ['other', 'teacher'], ['amal', 'student'], ['bimal', 'student'], ['out', 'student']]) { id[k] = insert('users', { login: k + '@t.lk', name: k, role, password, created_at: now() }); assert.equal((await post(k, '/login', { login: k + '@t.lk', password: PW })).to, '/home'); }
  id.c = insert('courses', { title: 'Economics', subject: 'Economics', level: 'A/L', grade: '13', exam_year: '2027', fee: 1500, teacher_id: id.teach });
  for (const s of ['amal', 'bimal']) run('INSERT INTO enrolments VALUES(?,?,?)', id.c, id[s], now());
});
after(() => { srv.close(); srv.closeAllConnections(); zoom.close(); zoom.closeAllConnections(); db.close(); fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); });

test('links, time and spreadsheet helpers', () => {
  assert.equal(embed('https://drive.google.com/file/d/1AbC_def-9/view?usp=sharing'), 'https://drive.google.com/file/d/1AbC_def-9/preview');
  assert.match(embed('https://youtu.be/aqz-KE-bpKQ'), /embed\/aqz-KE-bpKQ/); assert.equal(embed('https://drive.google.com.evil.com/file/d/1AbCdefg/view'), null); assert.equal(embed('javascript:alert(1)'), null);
  assert.equal(fromLocal('2027-01-01T08:00'), '2027-01-01T02:30:00.000Z'); assert.match(csv([['=1+1']]), /"'=1\+1"/);
});
test('forged requests, wrong passwords and strangers are refused', async () => {
  assert.equal((await post('amal', '/logout', {}, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('x', '/login', { login: 'amal@t.lk', password: 'nope' })).status, 400);
  assert.match((await get('nobody', '/home')).to, /^\/login/); assert.equal((await post('y', '/login', { login: 'out@t.lk', password: PW, next: '//evil.example' })).to, '/home');
});
test('each role stays in its own area', async () => {
  for (const u of ['/admin/users', '/admin/payments', '/admin/settings', '/admin/courses']) for (const w of ['amal', 'teach']) assert.equal((await get(w, u)).status, 403, w + u);
  for (const u of ['', '/marks', '/students', '/attendance']) assert.equal((await get('other', `/courses/${id.c}${u}`)).status, 403);
  assert.equal((await get('amal', `/courses/${id.c}/marks`)).status, 403); assert.equal((await post('out', `/courses/${id.c}/questions`, { text: 'hi' })).status, 403);
  for (const u of ['/home', '/timetable', '/account']) for (const w of ['admin', 'teach', 'amal']) assert.equal((await get(w, u)).status, 200);
  for (const u of ['/admin/users', '/admin/payments', '/admin/settings', '/admin/courses', '/admin/courses/' + id.c]) assert.equal((await get('admin', u)).status, 200);
});
test('registration, and names are escaped', async () => {
  assert.equal((await post('new', '/register', { name: '<script>x</script>', login: '+94 77 123 4567', password: 'long-enough' })).status, 303);
  assert.equal(one("SELECT role FROM users WHERE login='0771234567'").role, 'student'); const h = await get('admin', '/admin/users'); assert.ok(!h.text.includes('<script>x')); assert.ok(h.text.includes('&lt;script&gt;x'));
});
test('Zoom class: made automatically, locked until paid, attendance on join', async () => {
  const f = new FormData(); for (const [k, v] of Object.entries({ title: 'Live 1', starts_at: localInput(plus(now(), -5)), duration: '60', zoom_url: '', month: m })) f.append(k, v);
  assert.equal((await post('teach', `/courses/${id.c}/new/classes`, f)).status, 303); const k = one('SELECT * FROM classes'); assert.equal(k.zoom_url, 'https://zoom.us/j/999'); assert.equal(zoomBody.timezone, 'Asia/Colombo');
  assert.equal((await get('amal', `/classes/${k.id}/join`)).status, 402); assert.ok(!(await get('amal', `/courses/${id.c}`)).text.includes('zoom.us'));
  const slip = new FormData(); slip.append('course_id', id.c); slip.append('month', m); slip.append('slip', new Blob(['x'], { type: 'image/png' }), 'slip.png'); assert.equal((await post('amal', '/payments', slip)).status, 303);
  const p = one('SELECT * FROM payments'); const file = one("SELECT id FROM files WHERE scope='slip'").id; assert.equal((await get('bimal', '/files/' + file)).status, 404); assert.equal((await get('teach', '/files/' + file)).status, 404); assert.equal((await get('admin', '/files/' + file)).status, 200);
  assert.equal((await post('amal', '/admin/payments/' + p.id, { do: 'approved' })).status, 403); await post('admin', '/admin/payments/' + p.id, { do: 'approved' });
  assert.equal((await get('amal', `/classes/${k.id}/join`)).to, 'https://zoom.us/j/999'); assert.equal(one('SELECT status FROM attendance WHERE user_id=?', id.amal).status, 'present');
  await post('teach', `/classes/${k.id}/attendance`, { rest: '1', ['a' + id.amal]: 'late' }); assert.equal(one('SELECT status FROM attendance WHERE user_id=?', id.bimal).status, 'absent'); assert.match((await get('teach', `/courses/${id.c}/attendance?csv`)).text, /late/);
});
test('assignment: hand in, private files, marks', async () => {
  const a = insert('assignments', { course_id: id.c, month: m, title: 'A1', due_at: plus(now(), 60), max_marks: 20, created_at: now() });
  const f = new FormData(); f.append('text', 'my answer'); f.append('files', new Blob(['%PDF-1.4']), 'පිළිතුර.pdf'); assert.equal((await post('bimal', `/assignments/${a}/submit`, f)).status, 402);
  const g = new FormData(); g.append('text', 'my answer'); g.append('files', new Blob(['%PDF-1.4']), 'පිළිතුර.pdf'); assert.equal((await post('amal', `/assignments/${a}/submit`, g)).status, 303);
  const file = one("SELECT * FROM files WHERE scope='submission'"); assert.equal(file.name, 'පිළිතුර.pdf'); for (const w of ['bimal', 'other', 'out']) assert.equal((await get(w, '/files/' + file.id)).status, 404); assert.equal((await get('teach', '/files/' + file.id)).status, 200);
  const bad = new FormData(); bad.append('files', new Blob(['<script>']), 'x.html'); assert.equal((await post('amal', `/assignments/${a}/submit`, bad)).status, 400);
  const s = one('SELECT id FROM submissions').id; assert.equal((await post('teach', `/submissions/${s}/mark`, { marks: '25' })).status, 400); assert.equal((await post('other', `/submissions/${s}/mark`, { marks: '15' })).status, 403);
  await post('teach', `/submissions/${s}/mark`, { marks: '15.5', feedback: 'Good' }); assert.match((await get('amal', '/marks')).text, /15\.5 \/ 20/); assert.equal((await get('teach', `/assignments/${a}`)).status, 200);
});
test('exam: answers stay secret, autosave, late papers collected, marking, corrected key', async () => {
  const f = new FormData(); for (const [k, v] of Object.entries({ kind: 'exam', title: 'E1', opens_at: localInput(plus(now(), -5)), closes_at: localInput(plus(now(), 60)), duration: '30', results: 'after_close', shuffle: '1', month: m })) f.append(k, v);
  const z = (await post('teach', `/courses/${id.c}/new/quizzes`, f)).to; assert.equal((await get('amal', z)).status, 404); // draft
  assert.equal((await post('teach', z + '/import', { text: 'Q1\n*Right\nWrong\n\nQ2\nNo\n*Yes\nMaybe', marks: '2' })).status, 303); assert.equal((await post('teach', z + '/import', { text: 'Q\nno star\nhere', marks: '1' })).status, 400);
  const w = new FormData(); w.append('type', 'written'); w.append('text', 'Explain'); w.append('marks', '6'); await post('teach', z + '/questions', w); await post('teach', z + '/publish', { on: '1' });
  run("INSERT INTO payments(course_id,user_id,month,amount,status,created_at) VALUES(?,?,?,1500,'approved',?)", id.c, id.bimal, m, now());
  const paper = (await post('amal', z + '/start')).to; const page = await get('amal', paper); assert.equal(page.status, 200); assert.ok(!/correct|Right answer/i.test(page.text)); assert.equal((await get('bimal', paper)).status, 404);
  const [q1, q2, q3] = db.prepare('SELECT * FROM questions ORDER BY id').all(); const at = paper.replace('/paper', '');
  assert.equal((await post('amal', at + '/save', { json: { answers: { [q1.id]: 0, [q2.id]: 2, [q3.id]: 'Because' } } })).status, 200); assert.equal((await post('bimal', at + '/save', { json: { answers: {} } })).status, 404);
  assert.equal((await post('teach', z + '/import', { text: 'Q9\n*a\nb', marks: '1' })).status, 400); // locked after start
  await post('amal', at + '/submit'); assert.equal((await post('amal', at + '/save', { json: { answers: { [q2.id]: 1 } } })).status, 409); assert.ok(!(await get('amal', z)).text.includes('Correct answer'));
  const p2 = (await post('bimal', z + '/start')).to.replace('/paper', ''); await post('bimal', p2 + '/save', { json: { answers: { [q1.id]: 0, [q2.id]: 1 } } }); run('UPDATE attempts SET deadline=? WHERE user_id=?', plus(now(), -2), id.bimal);
  sweepAttempts(); assert.equal(one('SELECT status FROM attempts WHERE user_id=?', id.bimal).status, 'marking');
  assert.equal((await post('teach', at + '/mark', { ['m' + q3.id]: '7' })).status, 400); await post('teach', at + '/mark', { ['m' + q3.id]: '5' }); await post('teach', p2 + '/mark', { ['m' + q3.id]: '0' });
  assert.equal(one('SELECT score FROM attempts WHERE user_id=?', id.amal).score, 7); assert.equal(one('SELECT score FROM attempts WHERE user_id=?', id.bimal).score, 4);
  await post('teach', `/questions/${q2.id}/key`, { correct: '2' }); assert.equal(one('SELECT score FROM attempts WHERE user_id=?', id.amal).score, 9);
  run('UPDATE quizzes SET closes_at=?', plus(now(), -1)); assert.match((await get('amal', z)).text, /Rank 1 of 2/); assert.equal((await get('teach', z)).status, 200); assert.equal((await get('teach', at)).status, 200); assert.match((await get('teach', `/courses/${id.c}/marks?csv`)).text, /"amal"/);
});
test('a new teacher must choose their own password; third device logs out the first', async () => {
  const r = await post('admin', '/admin/users', { role: 'teacher', name: 'New T', login: 'newt@t.lk' }); const pw = r.text.match(/<code>(.+?)<\/code>/)[1];
  await post('nt', '/login', { login: 'newt@t.lk', password: pw }); assert.equal((await get('nt', '/home')).to, '/account'); assert.equal((await post('nt', '/account/password', { old: pw, password: 'my-own-pass' })).to, '/home'); assert.equal((await get('nt', '/home')).status, 200);
  for (const d of ['d1', 'd2', 'd3']) await post(d, '/login', { login: 'out@t.lk', password: PW }); assert.equal((await get('d1', '/home')).status, 302); assert.equal((await get('d3', '/home')).status, 200);
});
test('deleting a class removes everything in it, files included', async () => { const n = fs.readdirSync(path.join(process.env.DATA_DIR, 'uploads')).length; assert.ok(n > 0); await post('admin', `/admin/courses/${id.c}/delete`); assert.equal(one('SELECT COUNT(*) n FROM files').n, 0); await new Promise((r) => setTimeout(r, 100)); assert.equal(fs.readdirSync(path.join(process.env.DATA_DIR, 'uploads')).filter((f) => !f.startsWith('.')).length, 0); });
