const $ = (s, r = document) => r.querySelector(s); const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Ask before deleting; stop double taps from sending a form twice
document.addEventListener('submit', (e) => {
  const f = e.target; const m = f.dataset.confirm;
  if ((m && !confirm(m)) || f.dataset.sent) return e.preventDefault();
  if (f.method === 'post') { f.dataset.sent = 1; setTimeout(() => delete f.dataset.sent, 8000); }
});
addEventListener('pageshow', () => $$('form[data-sent]').forEach((f) => delete f.dataset.sent));
$$('[data-back]').forEach((b) => b.addEventListener('click', () => history.back()));

// Countdowns
const span = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60); return d ? `in ${d} ${d === 1 ? 'day' : 'days'}, ${h} hr` : h ? `in ${h} hr ${m % 60} min` : m ? `in ${m} min` : 'in less than a minute'; };
const tick = () => $$('[data-until]').forEach((n) => { const left = new Date(n.dataset.until) - Date.now(); n.textContent = left > 0 ? span(left) : ''; if (left <= 0 && 'reload' in n.dataset) { delete n.dataset.reload; setTimeout(() => location.reload(), 500 + Math.random() * 2500); } });
if ($('[data-until]')) { tick(); setInterval(tick, 5000); }

// Exam year filter on the front page
const years = $$('[data-year]'); const show = (y) => { years.forEach((b) => b.setAttribute('aria-pressed', b.dataset.year === y)); $$('.catalog li').forEach((l) => { l.hidden = l.dataset.y !== y; }); };
years.forEach((b) => b.addEventListener('click', () => show(b.dataset.year))); const y0 = $('[data-year][aria-pressed=true]'); if (y0) show(y0.dataset.year);

// Demand curve
const svg = $('#curve');
if (svg) {
  const h = $('#handle'); let s = 0; const MAX = 80;
  const draw = (user) => {
    const x = 277.5 + s / 2; const y = 230 - 0.4 * s;
    $('#demand').setAttribute('d', `M${90 + s} 80 ${450 + s} 368`); $('#dl').setAttribute('x', 458 + s);
    $('#eq').setAttribute('cx', x); $('#eq').setAttribute('cy', y); $('#drop').setAttribute('d', `M50 ${y}H${x}V410`);
    h.setAttribute('transform', `translate(${170 + s} 144)`); h.setAttribute('aria-valuenow', Math.round(s));
    if (user) { const t = s > 4 ? 'Demand rose. The price and the quantity sold both go up.' : s < -4 ? 'Demand fell. The price and the quantity sold both go down.' : 'Back where it started. The market is in balance.'; h.setAttribute('aria-valuetext', t); if ($('#say').textContent !== t) $('#say').textContent = t; }
  };
  const set = (v) => { s = Math.max(-MAX, Math.min(MAX, v)); draw(true); };
  let from = null;
  h.addEventListener('pointerdown', (e) => { h.setPointerCapture(e.pointerId); from = { x: e.clientX, s, k: 560 / svg.getBoundingClientRect().width }; });
  h.addEventListener('pointermove', (e) => { if (from) set(from.s + (e.clientX - from.x) * from.k); });
  ['pointerup', 'pointercancel'].forEach((n) => h.addEventListener(n, () => { from = null; }));
  h.addEventListener('keydown', (e) => { const d = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key]; if (d) { e.preventDefault(); set(s + d); } });
  draw();
}

// Recording player: our own full screen keeps the student's name over the video
$$('[data-full]').forEach((b) => b.addEventListener('click', () => { const p = document.getElementById(b.dataset.full); (p.requestFullscreen || p.webkitRequestFullscreen)?.call(p); }));
const wm = $('.mark'); if (wm) setInterval(() => { wm.style.left = 4 + Math.random() * 60 + '%'; wm.style.top = 8 + Math.random() * 72 + '%'; }, 12000);

// Question builder
const type = $('select[name=type]'); const opts = $('#opts');
if (type && opts) { const f = () => { opts.hidden = type.value === 'written'; }; type.addEventListener('change', f); f(); }

// Exam paper: saves as you go, keeps a copy on the phone if the connection drops, hands in when time is up
const paper = $('#paper');
if (paper) {
  const id = paper.dataset.id; const key = 'ngm-paper-' + id; const end = performance.now() + Number(paper.dataset.left); const say = $('#saved'); const clock = $('#clock'); let dirty = {}; let busy = false; let timer; let over = false; let uploads = 0;
  const store = () => { try { localStorage.setItem(key, JSON.stringify(dirty)); } catch { /* storage may be off */ } };
  const status = (t, bad) => { say.textContent = t; say.className = bad ? 'bad' : ''; };
  const mark = (q, on) => $(`.qnav [data-n="${q}"]`)?.classList.toggle('done', on);
  async function save() {
    clearTimeout(timer); if (busy) { timer = setTimeout(save, 400); return false; } if (!Object.keys(dirty).length) return true;
    busy = true; const sent = { ...dirty }; status('Saving');
    try {
      const r = await fetch(`/attempts/${id}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: sent }), signal: AbortSignal.timeout(12000) });
      if (r.status === 409) { over = true; try { localStorage.removeItem(key); } catch { /* fine */ } location.href = location.pathname; return true; }
      if (!r.ok) throw new Error(r.status);
      for (const k in sent) if (dirty[k] === sent[k]) delete dirty[k]; store(); status('All answers saved'); busy = false; return true;
    } catch { status('No connection. Keep going, we will save when it returns.', true); busy = false; timer = setTimeout(save, 4000); return false; }
  }
  const change = (e) => { const t = e.target; if (!t.name || t.type === 'file') return; dirty[t.name] = t.type === 'radio' ? Number(t.value) : t.value; store(); mark(t.name, t.value !== ''); clearTimeout(timer); timer = setTimeout(save, t.type === 'radio' ? 300 : 1200); };
  paper.addEventListener('input', change);
  try { // bring back answers that never reached the server
    const old = JSON.parse(localStorage.getItem(key) || '{}');
    for (const [q, v] of Object.entries(old)) { const r = $(`input[name="${q}"][value="${v}"]`, paper); const t = $(`textarea[name="${q}"]`, paper); if (r) r.checked = true; else if (t) t.value = v; else continue; dirty[q] = v; mark(q, true); }
    if (Object.keys(dirty).length) save();
  } catch { /* nothing to restore */ }
  async function finish(auto) {
    if (over) return;
    if (!auto) { const left = $$('.qnav a:not(.done)').length; if (uploads) return alert('Your photos are still uploading. Wait a moment.'); if (!confirm(left ? `${left} ${left === 1 ? 'question has' : 'questions have'} no answer. Hand in anyway?` : 'Hand in your paper? You cannot change it after this.')) return; }
    over = true; while (busy) await new Promise((r) => setTimeout(r, 150));
    const ok = await save(); if (!ok && !auto) { over = false; return alert('There is no connection, so the paper is not handed in yet. Your answers are kept on this phone. Try again in a moment.'); }
    if (ok) { try { localStorage.removeItem(key); } catch { /* fine */ } } HTMLFormElement.prototype.submit.call(paper);
  }
  paper.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); finish(false); });
  const run = () => { const s = Math.max(0, Math.ceil((end - performance.now()) / 1000)); const hh = Math.floor(s / 3600); clock.textContent = (hh ? hh + ':' : '') + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); clock.classList.toggle('low', s <= 300); if (s === 0) finish(true); };
  run(); setInterval(run, 1000);
  const shots = $('#shots');
  shots?.addEventListener('change', async () => {
    if (!shots.files.length) return; const d = new FormData(); for (const f of shots.files) d.append('files', f); uploads++; status('Uploading photos');
    try { const r = await fetch(`/attempts/${id}/upload`, { method: 'POST', body: d }); const j = await r.json(); if (!r.ok) throw new Error(j.error); $('#shotlist').replaceChildren(...j.names.map((n) => Object.assign(document.createElement('li'), { textContent: n }))); status('Photos added'); } catch (e) { status(e.message === 'Failed to fetch' ? 'Upload failed. Choose the photos again.' : e.message, true); }
    uploads--; shots.value = '';
  });
  addEventListener('beforeunload', (e) => { if (!over && Object.keys(dirty).length) e.preventDefault(); });
}
