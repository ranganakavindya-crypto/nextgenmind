// Fills an empty database with sample people and lessons so you can try everything. Never use on the real site.
import '../src/env.js';
import { one, insert, run, db, setSetting } from '../src/db.js';
import { hash } from '../src/auth.js';
import { now, plus, thisMonth } from '../src/util.js';
import { COURSES } from './courses.js';

if (process.env.NODE_ENV === 'production') { console.error('Demo data is not allowed when NODE_ENV=production.'); process.exit(1); }
if (one('SELECT 1 FROM users')) { console.error('The database already has people in it. Delete the data folder first if you want fresh demo data.'); process.exit(1); }
const pw = await hash('demo-pass-123'); const t = now(); const m = thisMonth();
const person = (login, name, role, x = {}) => insert('users', { login, name, role, password: pw, created_at: t, ...x });
person('admin@demo.lk', 'Demo Admin', 'admin'); const teacher = person('teacher@demo.lk', 'Demo Teacher', 'teacher');
const names = ['Demo Student', 'Sample Nimal', 'Sample Kavindi', 'Sample Tharindu', 'Sample Dilki', 'Sample Ruwan', 'Sample Sachini', 'Sample Isuru'];
const st = names.map((n, i) => person('070000000' + (i + 1), n, 'student', { exam_year: '2027 A/L' }));
const ids = COURSES.map((c) => insert('courses', { ...c, teacher_id: teacher, fee: c.level === 'A/L' ? 2000 : 0 }));
const at = (s, y, g) => ids[COURSES.findIndex((c) => c.subject === s && c.exam_year === y && c.grade === g)];
const eco = at('Economics', '2027', '13'); const acc = at('Accounting', '2027', '13'); const bus = at('Business Studies', '2027', '13');
const old = plus(t, -14400);
for (const c of [eco, acc, bus]) st.forEach((s, i) => { run('INSERT INTO enrolments VALUES(?,?,?)', c, s, old); if (c !== bus) insert('payments', { course_id: c, user_id: s, month: m, amount: 2000, status: i === 5 ? 'pending' : 'approved', created_at: t }); });
const cls = (c, title, off, d = 120) => insert('classes', { course_id: c, month: m, title, starts_at: plus(t, off), duration: d, zoom_url: 'https://zoom.us/', created_at: t });
const past = cls(eco, 'Theory of demand', -4320); cls(eco, 'Price elasticity', -5); cls(acc, 'Partnership accounts', 1500); cls(bus, 'Marketing mix', 3000); cls(eco, 'Market equilibrium', 4400);
st.forEach((s, i) => run('INSERT INTO attendance VALUES(?,?,?,?)', past, s, i === 3 ? 'absent' : i === 4 ? 'late' : 'present', i === 3 ? null : plus(t, -4318)));
insert('materials', { course_id: eco, month: m, kind: 'recording', title: 'Theory of demand (recording)', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', created_at: t });
insert('materials', { course_id: eco, month: m, kind: 'tute', title: 'Tute 1: Demand and supply', url: 'https://en.wikipedia.org/wiki/Supply_and_demand', free: 1, created_at: t });
const asg = insert('assignments', { course_id: eco, month: m, title: 'Draw and explain a demand shift', instructions: 'Draw the demand curve for tea before and after incomes rise.\nExplain what happens to price and quantity.', due_at: plus(t, 5000), max_marks: 20, created_at: t });
st.slice(1, 4).forEach((s, i) => insert('submissions', { assignment_id: asg, user_id: s, text: 'Sample answer: when incomes rise, demand for a normal good shifts right.', submitted_at: t, ...(i ? { marks: 14 + i, feedback: 'Label both axes.', graded_at: t } : {}) }));
const quiz = (c, kind, title, o, cl, d, qs) => { const id = insert('quizzes', { course_id: c, month: m, kind, title, opens_at: plus(t, o), closes_at: plus(t, cl), duration: d, published: 1, created_at: t }); return [id, qs.map((q) => insert('questions', { quiz_id: id, type: q[1] ? 'mcq' : 'written', text: q[0], options: JSON.stringify(q[1] || []), correct: q[1] ? q[2] : null, marks: q[3] || 1 }))]; };
const Q = [['Demand rises and supply stays the same. What happens to the equilibrium price?', ['It rises', 'It falls', 'It stays the same', 'It becomes zero'], 0], ['Which of these moves along the demand curve instead of shifting it?', ['A change in income', 'A change in the good’s own price', 'A change in taste', 'A change in population'], 1], ['Two goods are substitutes. The price of one rises. What happens to demand for the other?', ['It rises', 'It falls', 'Nothing', 'Supply falls'], 0], ['Price elasticity of demand is 0.4. Demand is', ['Elastic', 'Inelastic', 'Unit elastic', 'Perfectly elastic'], 1], ['A price ceiling below equilibrium causes', ['A surplus', 'A shortage', 'No change', 'Higher supply'], 1]];
const [ex, qi] = quiz(eco, 'exam', 'Monthly paper: Demand', -4000, -3000, 60, Q);
st.forEach((s, i) => { const a = {}; let sc = 0; qi.forEach((q, k) => { const ok = (i * 3 + k * 5) % 7 < 5; a[q] = ok ? Q[k][2] : (Q[k][2] + 1) % 4; sc += ok; }); insert('attempts', { quiz_id: ex, user_id: s, layout: '[]', answers: JSON.stringify(a), started_at: plus(t, -3900), deadline: plus(t, -3840), submitted_at: plus(t, -3860 + i), score: sc, status: 'done' }); });
quiz(eco, 'quiz', 'Quick quiz: Elasticity', -60, 9000, 30, [...Q, ['Explain in your own words why demand for salt is inelastic.', null, null, 5]]);
insert('notices', { course_id: null, user_id: teacher, title: 'Sample announcement', text: 'Announcements from teachers and the institute appear here.', created_at: t });
insert('posts', { course_id: eco, user_id: st[1], text: 'Sample question: why does the supply curve slope upwards?', created_at: t });
setSetting('bank', 'Sample only. The admin types the real bank details in Settings.');
console.log(`Demo ready. Start with "npm start" and log in with password: demo-pass-123
  Admin    admin@demo.lk
  Teacher  teacher@demo.lk
  Student  0700000001`);
db.close();
