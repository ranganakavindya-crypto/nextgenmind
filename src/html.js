// html`...` escapes every value by default. Only other html`...` results are inserted as markup.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const val = (v) => (v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v));
export const html = (s, ...v) => new Raw(s.reduce((o, p, i) => o + val(v[i - 1]) + p));
export const raw = (s) => new Raw(s);

const P = {
  home: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z', book: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14',
  live: 'M3 7h11v10H3zM14 11l7-4v10l-7-4', play: 'M4 5h16v14H4zM10 9l5 3-5 3z', file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  pen: 'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4', quiz: 'M4 6l2 2 3-3M4 16l2 2 3-3M12 7h8M12 17h8', chart: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
  cash: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5M6 12h0M18 12h0', cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 010 6.5M18 14.5c2.5.8 3.5 3 3.5 5.5',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', me: 'M12 12a4 4 0 100-8 4 4 0 000 8M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7',
};
export const icon = (n) => raw(`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`);

const NAV = {
  student: [['/home', 'Home', 'home'], ['/timetable', 'Timetable', 'cal'], ['/marks', 'Marks', 'chart'], ['/payments', 'Payments', 'cash'], ['/account', 'Account', 'me']],
  teacher: [['/home', 'Home', 'home'], ['/timetable', 'Timetable', 'cal'], ['/marking', 'Marking', 'pen'], ['/account', 'Account', 'me']],
  admin: [['/home', 'Home', 'home'], ['/admin/payments', 'Payments', 'cash'], ['/admin/users', 'People', 'users'], ['/admin/courses', 'Courses', 'book'], ['/admin/settings', 'Settings', 'gear'], ['/account', 'Account', 'me']],
};
const head = (title) => html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title ? title + ' | ' : ''}NextGen Minds</title><meta name="theme-color" content="#4b44d4">
<meta name="description" content="A/L Commerce and O/L classes from NextGen Minds: live classes, recordings, tutes, papers and marks in one place.">
<link rel="icon" href="/img/icon-192.png"><link rel="apple-touch-icon" href="/img/icon-192.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/css/app.css"><script src="/js/app.js" defer></script></head>`;

const flash = (req) => { const f = req.flash; return f && html`<div class="flash ${f.type}" role="status">${f.text}</div>`; };

export function page(req, title, body) {
  const u = req.user;
  const nav = NAV[u.role].map(([h, l, i]) => html`<a href="${h}" ${req.path === h ? raw('aria-current="page"') : ''}>${icon(i)}<span>${l}</span></a>`);
  return html`${head(title)}<body class="app"><a class="skip" href="#main">Skip to content</a>
<aside class="side"><a href="/home" class="logo"><img src="/img/logo.png" alt="NextGen Minds" width="866" height="172"></a><nav aria-label="Main">${nav}</nav>
<form method="post" action="/logout" class="who"><b>${u.name}</b><button class="link">Log out</button></form></aside>
<main id="main">${flash(req)}${body}</main></body></html>`.s;
}
export const publicPage = (req, title, body, cls = '') => html`${head(title)}<body class="pub ${cls}"><a class="skip" href="#main">Skip to content</a>
<header class="top"><a href="/" class="logo"><img src="/img/logo.png" alt="NextGen Minds" width="866" height="172"></a>
<nav aria-label="Main"><a href="/#classes" class="hide-s">Classes</a>${req.user ? html`<a class="btn" href="/home"><span>Open my classes</span></a>` : html`<a href="/login">Log in</a><a class="btn" href="/register"><span>Register</span></a>`}</nav></header>
<main id="main">${flash(req)}${body}</main></body></html>`.s;

// Form helpers
let n = 0;
export const field = (label, name, o = {}) => {
  const id = 'f' + (n = (n + 1) % 1e6); const { hint, value, type = 'text', options, rows, ...rest } = o;
  const at = raw(Object.entries(rest).filter(([, v]) => v !== false && v != null).map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(' ') + (hint ? ` aria-describedby="${id}h"` : ''));
  const ctl = options ? html`<select id="${id}" name="${name}" ${at}>${options.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value ?? '') ? raw('selected') : ''}>${l}</option>`)}</select>`
    : rows ? html`<textarea id="${id}" name="${name}" rows="${rows}" ${at}>${value ?? ''}</textarea>`
      : html`<input id="${id}" name="${name}" type="${type}" value="${value ?? ''}" ${at}>`;
  return html`<div class="field"><label for="${id}">${label}</label>${ctl}${hint && html`<small id="${id}h">${hint}</small>`}</div>`;
};
export const check = (label, name, on) => html`<label class="check"><input type="checkbox" name="${name}" value="1" ${on ? raw('checked') : ''}> <span>${label}</span></label>`;
export const btn = (label, cls = '') => html`<button class="btn ${cls}"><span>${label}</span></button>`;
export const empty = (text, link) => html`<div class="empty"><p>${text}</p>${link}</div>`;
export const bar = (p, cls = '') => html`<span class="bar ${cls}" role="img" aria-label="${p}%"><svg viewBox="0 0 100 8" preserveAspectRatio="none"><rect class="t" width="100" height="8"/><rect class="f" width="${Math.max(0, Math.min(100, p))}" height="8"/></svg></span>`;
