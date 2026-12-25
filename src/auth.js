import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { one, all, run } from './db.js';
import { now, plus, fail } from './util.js';
import { PROD } from './env.js';

const scrypt = promisify(crypto.scrypt);
export async function hash(pw) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + (await scrypt(pw, salt, 32)).toString('hex');
}
export async function verify(pw, stored) {
  const [s, h] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(pw, Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex'));
}
export const DUMMY = await hash(crypto.randomUUID()); // keeps timing equal when a login does not exist

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const COOKIE = 'ngm_session';
const DAYS = 14;
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${PROD && process.env.INSECURE_COOKIE !== '1' ? '; Secure' : ''}`;

export function startSession(res, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  // A student can be signed in on 2 devices at most, which discourages sharing one account.
  if (user.role === 'student') {
    for (const s of all('SELECT token FROM sessions WHERE user_id=? ORDER BY created_at DESC LIMIT -1 OFFSET 1', user.id)) run('DELETE FROM sessions WHERE token=?', s.token);
  }
  run('INSERT INTO sessions VALUES(?,?,?,?)', sha(token), user.id, now(), plus(now(), DAYS * 1440));
  res.append('Set-Cookie', cookie(token, DAYS * 86400));
}
export function endSession(req, res) {
  if (req.sessionId) run('DELETE FROM sessions WHERE token=?', req.sessionId);
  res.append('Set-Cookie', cookie('', 0));
}
const readCookie = (req, name) => (req.headers.cookie || '').split('; ').find((c) => c.startsWith(name + '='))?.slice(name.length + 1);

export function loadUser(req, res, next) {
  const t = readCookie(req, COOKIE);
  if (t) {
    const id = sha(t);
    const u = one(`SELECT u.id,u.login,u.name,u.role,u.exam_year,u.must_change FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token=? AND s.expires_at>? AND u.active=1`, id, now());
    if (u) { req.user = u; req.sessionId = id; }
  }
  const f = readCookie(req, 'ngm_flash');
  if (f && req.method === 'GET' && req.accepts('html')) {
    try { req.flash = JSON.parse(decodeURIComponent(f)); } catch { /* ignore a broken cookie */ }
    res.append('Set-Cookie', 'ngm_flash=; Path=/; Max-Age=0');
  }
  // res.done('/path', 'Saved.') redirects and shows one message on the next page
  res.done = (to, text, type = 'ok') => {
    if (text) res.append('Set-Cookie', `ngm_flash=${encodeURIComponent(JSON.stringify({ text, type }))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=30`);
    res.redirect(303, to);
  };
  next();
}
// Blocks forged requests: every change must come from a page on this same site.
export function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const src = req.headers.origin || req.headers.referer;
  let host = null; try { host = new URL(src).host; } catch { /* missing */ }
  if (host !== req.headers.host) fail(403, 'This request did not come from the NextGen Minds site. Reload the page and try again.');
  next();
}
export const need = (...roles) => (req, res, next) => {
  if (!req.user) return req.method === 'GET' ? res.redirect('/login?next=' + encodeURIComponent(req.originalUrl)) : fail(401, 'Your session ended. Log in again.');
  if (req.user.must_change && !['/account', '/account/password'].includes(req.path)) return res.done('/account', 'Choose your own password to continue.', 'warn');
  if (roles.length && !roles.includes(req.user.role)) fail(403, 'Your account does not have access to this page.');
  next();
};

// Render sits behind Cloudflare, which puts the visitor's real address in this header.
export const clientIp = (req) => (process.env.RENDER && req.headers['cf-connecting-ip']) || req.ip;

const hits = new Map();
export function limited(key, max, minutes) {
  const t = Date.now(); const h = hits.get(key);
  if (!h || h.until < t) { hits.set(key, { n: 1, until: t + minutes * 60000 }); return false; }
  return ++h.n > max;
}
export const clearLimit = (key) => hits.delete(key);
setInterval(() => { const t = Date.now(); for (const [k, h] of hits) if (h.until < t) hits.delete(k); run('DELETE FROM sessions WHERE expires_at<?', now()); }, 600000).unref();
