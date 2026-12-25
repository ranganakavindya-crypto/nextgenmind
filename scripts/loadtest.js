// Exam-day rehearsal on a temporary database. Usage: npm run loadtest -- 200
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const N = Number(process.argv[2]) || 200; const QN = 40; const PORT = 3999; const B = `http://127.0.0.1:${PORT}`;
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lms-load-')); process.env.NODE_ENV = 'test';
const { insert, run, tx, one, db } = await import('../src/db.js'); const { hash } = await import('../src/auth.js'); const { now, plus, thisMonth } = await import('../src/util.js');
const password = await hash('load-test-pass'); let c, z; const key = {};
tx(() => { c = insert('courses', { title: 'E', subject: 'Economics', level: 'A/L', grade: '13', exam_year: '2027' }); z = insert('quizzes', { course_id: c, month: thisMonth(), kind: 'exam', title: 'Exam', opens_at: plus(now(), -5), closes_at: plus(now(), 120), duration: 60, published: 1, created_at: now() });
  for (let i = 0; i < QN; i++) key[insert('questions', { quiz_id: z, type: 'mcq', text: 'Question ' + i, options: '["a","b","c","d","e"]', correct: i % 5 })] = i % 5;
  for (let i = 0; i < N; i++) run('INSERT INTO enrolments VALUES(?,?,?)', c, insert('users', { login: `s${i}@x.lk`, name: 'S' + i, role: 'student', password, created_at: now() }), now()); });
const srv = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, PORT }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const T = {}; let errors = 0; const cookies = []; const attempt = [];
const hit = async (name, i, url, body, json) => { const s = performance.now(); const r = await fetch(B + url, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { Origin: B, Cookie: cookies[i] || '', ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: body && (json ? JSON.stringify(body) : new URLSearchParams(body)) }); await r.text(); (T[name] ??= []).push(performance.now() - s); if (r.status >= 400) errors++; return r; };
const everyone = (f) => Promise.all(Array.from({ length: N }, (_, i) => f(i)));
await everyone(async (i) => { const r = await hit('Log in', i, '/login', { login: `s${i}@x.lk`, password: 'load-test-pass' }); cookies[i] = r.headers.getSetCookie()[0].split(';')[0]; });
await everyone((i) => hit('Home page', i, '/home')); await everyone((i) => hit('Class page', i, '/courses/' + c));
await everyone(async (i) => { attempt[i] = (await hit('Start exam', i, `/quizzes/${z}/start`, {})).headers.get('location').split('/')[2]; }); await everyone((i) => hit('Open paper', i, `/attempts/${attempt[i]}/paper`));
for (const [q, k] of Object.entries(key)) await everyone((i) => hit('Save answer', i, `/attempts/${attempt[i]}/save`, { answers: { [q]: i % 2 ? k : (k + 1) % 5 } }, true));
await everyone((i) => hit('Hand in', i, `/attempts/${attempt[i]}/submit`, {}));
const right = one("SELECT COUNT(*) n FROM attempts t JOIN users u ON u.id=t.user_id WHERE t.status='done' AND t.score=CASE WHEN CAST(substr(u.login,2) AS INTEGER)%2=1 THEN ? ELSE 0 END", QN).n;
console.log(`${N} students, every step fired at the same moment\n`); for (const [k, v] of Object.entries(T)) { v.sort((a, b) => a - b); console.log(k.padEnd(14), String(v.length).padStart(6), 'requests   half within', String(Math.round(v[v.length >> 1])).padStart(5), 'ms   95% within', String(Math.round(v[Math.floor(v.length * .95)])).padStart(5), 'ms'); }
console.log(`\nErrors: ${errors}. Papers with exactly the right score: ${right} of ${N}`);
srv.kill(); db.close(); fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); process.exit(errors || right !== N ? 1 : 0);
