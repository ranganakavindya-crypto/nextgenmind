import { Router } from 'express';
import { html, publicPage, page, field, btn, icon } from '../html.js';
import { one, all, run, insert, setting } from '../db.js';
import { hash, verify, DUMMY, startSession, endSession, need, limited, clearLimit, clientIp } from '../auth.js';
import { str, now, normLogin, money, fail } from '../util.js';

const r = Router();
export const examYears = () => { const y = new Date().getFullYear(); return [y, y + 1, y + 2, y + 3].map((v) => [String(v), String(v)]); };

r.get('/', (req, res) => {
  const courses = all('SELECT * FROM courses WHERE published=1 ORDER BY level, exam_year, subject, grade');
  const years = [...new Set(courses.filter((c) => c.exam_year).map((c) => c.exam_year))];
  const groups = [...years.map((y) => [y, `${y} A/L`]), ...(courses.some((c) => !c.exam_year) ? [['ol', 'O/L']] : [])];
  const d = new Date(); const nextExam = String(d.getFullYear() + (d.getMonth() >= 8 ? 1 : 0)); const first = groups.some(([v]) => v === nextExam) ? nextExam : groups[0]?.[0];
  const wa = setting('whatsapp'); const yt = setting('youtube');
  res.send(publicPage(req, '', html`
<section class="hero"><div class="hero-text"><h1>Drag the curve. Watch the price move.</h1>
<p>Economics makes sense when you can touch it. NextGen Minds teaches A/L Commerce and O/L subjects with live classes, recordings, papers and marks in one place.</p>
<p lang="si" class="si">NextGen එකට සෙට් වෙන GenZ එකේ ඉගැන්වීම</p>
<div class="row"><a class="btn big" href="/register"><span>Register as a student</span></a><a class="btn big quiet" href="#classes"><span>See the classes</span></a></div></div>
<figure class="graph"><svg id="curve" viewBox="0 0 560 460" role="group" aria-label="Demand and supply graph">
<path class="axis" d="M50 20V410H540"/><text x="50" y="12" class="ax">Price</text><text x="540" y="436" class="ax" text-anchor="end">Quantity</text>
<path id="drop" class="drop"/><path class="supply" d="M90 380 490 60"/><text x="496" y="56" class="ln">S</text>
<path class="ghost" d="M90 80 450 368"/><path id="demand" class="demand" d="M90 80 450 368"/><text id="dl" x="458" y="376" class="ln">D</text>
<circle id="eq" class="eq" r="9"/><g id="handle" class="handle" tabindex="0" role="slider" aria-label="Demand" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0"><circle r="24"/><path d="M-9 -5-15 0-9 5M9 -5 15 0 9 5M-13 0H13"/></g></svg>
<figcaption id="say" aria-live="polite">Drag the round handle to shift demand left or right.</figcaption></figure></section>

<section class="band" id="classes"><div class="wrap"><h2>Choose your class</h2>
${groups.length ? html`<div class="tabs" role="group" aria-label="Exam year">${groups.map(([v, l]) => html`<button type="button" data-year="${v}" aria-pressed="${v === first ? 'true' : 'false'}">${l}</button>`)}</div>
<ul class="catalog">${courses.map((c) => html`<li data-y="${c.exam_year || 'ol'}"><a href="${req.user ? '/courses/' + c.id : '/register'}">
<strong>${c.subject}</strong><span class="si" lang="si">${c.title_si}</span><span>Grade ${c.grade}</span><span class="fee">${c.fee ? money(c.fee) + ' a month' : ''}</span></a></li>`)}</ul>` : html`<p>Classes will be listed here soon.</p>`}</div></section>

<section class="wrap how"><h2>How it works</h2><ol><li><b>Register</b><p>Use your phone number. It takes a minute.</p></li><li><b>Join your classes</b><p>Pick your subjects. For paid classes, upload your bank slip and the month opens once it is approved.</p></li>
<li><b>Learn from any phone</b><p>Join live on Zoom, replay the recording, download the tute, then sit the paper and see your marks.</p></li></ol></section>

<footer class="foot"><div class="wrap"><img src="/img/logo.png" alt="NextGen Minds" width="866" height="172"><p>
<a href="tel:${setting('phone')}">Call ${setting('phone')}</a><a href="https://wa.me/${wa}">WhatsApp</a>${yt && html`<a href="${yt}">YouTube</a>`}<a href="mailto:${setting('email')}">Email</a></p></div></footer>`, 'landing'));
});

const authBox = (title, body) => html`<section class="auth"><h1>${title}</h1>${body}</section>`;
const safeNext = (v) => (/^\/(?![\/\\])[\w\-./?=&%]*$/.test(v || '') ? v : '/home');

const loginForm = (req, res, err, login = '') => res.status(err ? 400 : 200).send(publicPage(req, 'Log in', authBox('Log in', html`
${err && html`<div class="flash bad" role="alert">${err}</div>`}<form method="post" action="/login"><input type="hidden" name="next" value="${safeNext(req.query.next || req.body?.next)}">
${field('Phone number or email', 'login', { value: login, required: true, autocomplete: 'username' })}${field('Password', 'password', { type: 'password', required: true, autocomplete: 'current-password' })}${btn('Log in', 'big')}</form>
<p>New here? <a href="/register">Register as a student</a>.</p><p>Forgot your password? <a href="https://wa.me/${setting('whatsapp')}">Message us on WhatsApp</a> and we will reset it.</p>`)));
r.get('/login', (req, res) => (req.user ? res.redirect('/home') : loginForm(req, res)));
r.post('/login', async (req, res) => {
  const login = normLogin(req.body.login); const key = 'login:' + login;
  if (limited(key, 10, 15) || limited('ip:' + clientIp(req), 400, 15)) return loginForm(req, res, 'Too many tries. Wait 15 minutes, then try again.', login);
  const u = one('SELECT * FROM users WHERE login=?', login);
  const ok = await verify(str(req.body.password, 200), u?.password || DUMMY);
  if (!u || !ok) return loginForm(req, res, 'That phone number and password do not match.', login);
  if (!u.active) return loginForm(req, res, 'This account is switched off. Contact the institute.', login);
  clearLimit(key); startSession(res, u); res.redirect(303, safeNext(req.body.next));
});
r.post('/logout', (req, res) => { endSession(req, res); res.redirect(303, '/'); });

const regForm = (req, res, err, v = {}) => res.status(err ? 400 : 200).send(publicPage(req, 'Register', authBox('Register as a student', setting('registration') !== '1' ? html`<p>Online registration is closed right now. <a href="https://wa.me/${setting('whatsapp')}">Message us on WhatsApp</a> to join.</p>` : html`
${err && html`<div class="flash bad" role="alert">${err}</div>`}<form method="post" action="/register">
${field('Full name', 'name', { value: v.name, required: true, maxlength: 80, autocomplete: 'name' })}
${field('Your phone number', 'login', { value: v.login, type: 'tel', required: true, placeholder: '07XXXXXXXX', autocomplete: 'tel', hint: 'You will log in with this number.' })}
${field('Parent or guardian phone (optional)', 'guardian_phone', { value: v.guardian_phone, type: 'tel', maxlength: 20 })}
${field('Exam', 'exam_year', { value: v.exam_year, options: [...examYears().map(([y]) => [y + ' A/L', y + ' A/L']), ...examYears().map(([y]) => [y + ' O/L', y + ' O/L'])] })}
${field('Password', 'password', { type: 'password', required: true, minlength: 8, autocomplete: 'new-password', hint: 'At least 8 characters.' })}${btn('Register', 'big')}</form><p>Already registered? <a href="/login">Log in</a>.</p>`)));
r.get('/register', (req, res) => (req.user ? res.redirect('/home') : regForm(req, res)));
r.post('/register', async (req, res) => {
  if (setting('registration') !== '1') fail(403, 'Online registration is closed.');
  const b = req.body; const login = normLogin(b.login); const name = str(b.name, 80);
  if (limited('reg:' + clientIp(req), 100, 60)) return regForm(req, res, 'Too many registrations from this connection. Try again in an hour.', b);
  if (name.length < 3) return regForm(req, res, 'Enter your full name.', b);
  if (!/^0\d{9}$/.test(login)) return regForm(req, res, 'Enter a 10-digit phone number, like 0771234567.', b);
  if (str(b.password, 200).length < 8) return regForm(req, res, 'Use a password with at least 8 characters.', b);
  if (one('SELECT 1 FROM users WHERE login=?', login)) return regForm(req, res, 'This phone number is already registered. Log in instead.', b);
  const id = insert('users', { login, name, role: 'student', password: await hash(str(b.password, 200)), exam_year: str(b.exam_year, 20), guardian_phone: str(b.guardian_phone, 20), created_at: now() });
  startSession(res, { id, role: 'student' }); res.done('/home', `Welcome, ${name.split(' ')[0]}. Choose your classes to start.`);
});

r.get('/account', need(), (req, res) => { const u = req.user; res.send(page(req, 'Account', html`<h1>Account</h1><section class="panel narrow"><dl class="facts"><dt>Name</dt><dd>${u.name}</dd><dt>Login</dt><dd>${u.login}</dd>${u.exam_year && html`<dt>Exam</dt><dd>${u.exam_year}</dd>`}</dl></section>
<section class="panel narrow"><h2>Change password</h2><form method="post" action="/account/password">${field('Current password', 'old', { type: 'password', required: true, autocomplete: 'current-password' })}${field('New password', 'password', { type: 'password', minlength: 8, required: true, autocomplete: 'new-password', hint: 'At least 8 characters.' })}${btn('Change password')}</form></section>
<form method="post" action="/logout" class="only-s">${btn('Log out', 'quiet')}</form>`)); });
r.post('/account/password', need(), async (req, res) => {
  if (limited('pw:' + req.user.id, 10, 15)) return res.done('/account', 'Too many tries. Wait 15 minutes.', 'bad');
  if (!(await verify(str(req.body.old, 200), one('SELECT password FROM users WHERE id=?', req.user.id).password))) return res.done('/account', 'The current password is not right.', 'bad');
  const pw = str(req.body.password, 200); if (pw.length < 8) return res.done('/account', 'Use at least 8 characters.', 'bad');
  run('UPDATE users SET password=?, must_change=0 WHERE id=?', await hash(pw), req.user.id);
  run('DELETE FROM sessions WHERE user_id=? AND token<>?', req.user.id, req.sessionId);
  res.done('/home', 'Password changed. Other devices were logged out.');
});
export default r;
