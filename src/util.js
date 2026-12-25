const TZ = 'Asia/Colombo';
export const now = () => new Date().toISOString();
export const plus = (iso, min) => new Date(new Date(iso).getTime() + min * 60000).toISOString();
const fmt = (o) => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }); return (iso) => (iso ? f.format(new Date(iso)) : ''); };
export const dateTime = fmt({ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
export const date = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
export const time = fmt({ hour: 'numeric', minute: '2-digit', hour12: true });
export const dayName = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
// Sri Lanka is always UTC+05:30, so form values convert with a fixed offset.
export const localInput = (iso) => (iso ? new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 16) : '');
export const fromLocal = (v) => {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v || '')) return null;
  const d = new Date(v + ':00+05:30'); return Number.isNaN(+d) ? null : d.toISOString();
};
export const thisMonth = () => localInput(now()).slice(0, 7);
export const isMonth = (m) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m || '');
export const monthName = (m) => new Date(m + '-15').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
export const money = (n) => 'Rs. ' + Number(n).toLocaleString('en-LK');
export const num = (n) => (n == null ? '' : String(Math.round(n * 100) / 100));
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const grade = (p) => (p >= 75 ? 'A' : p >= 65 ? 'B' : p >= 55 ? 'C' : p >= 35 ? 'S' : 'W');
export const str = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
export const int = (v, min, max, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== '' && v != null ? Math.min(max, Math.max(min, n)) : dflt; };
export const httpUrl = (v) => { try { const u = new URL(str(v, 2000)); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
export const normLogin = (v) => { const s = str(v, 100).toLowerCase(); const d = s.replace(/[\s()-]/g, ''); return /^(\+?94|0)\d{9}$/.test(d) ? d.replace(/^(\+?94)/, '0') : s; };

// Turns a Google Drive or YouTube link into an address that plays inside the LMS.
export function embed(url) {
  try {
    const u = new URL(url); const h = u.hostname.replace(/^(www|m)\./, '');
    const ok = (id) => /^[\w-]{6,}$/.test(id || '');
    if (h === 'drive.google.com') {
      const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || u.searchParams.get('id');
      const key = u.searchParams.get('resourcekey');
      return ok(id) ? `https://drive.google.com/file/d/${id}/preview${key ? '?resourcekey=' + encodeURIComponent(key) : ''}` : null;
    }
    let id = null;
    if (h === 'youtu.be') id = u.pathname.slice(1);
    if (h === 'youtube.com') id = u.searchParams.get('v') || u.pathname.match(/^\/(live|embed|shorts)\/([\w-]+)/)?.[2];
    return ok(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  } catch { return null; }
}
export const csv = (rows) => '\ufeff' + rows.map((r) => r.map((c) => {
  let s = String(c ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // stops spreadsheet formula injection
  return `"${s.replaceAll('"', '""')}"`;
}).join(',')).join('\r\n');
export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const fail = (status, msg) => { throw new HttpError(status, msg); };
