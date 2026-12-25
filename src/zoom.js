// Creates Zoom meetings when the three ZOOM_ values are set. Otherwise teachers paste a link.
const { ZOOM_ACCOUNT_ID: acc, ZOOM_CLIENT_ID: cid, ZOOM_CLIENT_SECRET: sec } = process.env;
export const zoomReady = !!(acc && cid && sec);
const OAUTH = process.env.ZOOM_OAUTH_URL || 'https://zoom.us/oauth/token';
const API = process.env.ZOOM_API_URL || 'https://api.zoom.us/v2';
let token = { v: '', until: 0 };
async function getToken() {
  if (token.until > Date.now()) return token.v;
  const r = await fetch(`${OAUTH}?grant_type=account_credentials&account_id=${encodeURIComponent(acc)}`, { method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${cid}:${sec}`).toString('base64') }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('Zoom sign-in failed: ' + r.status);
  const j = await r.json(); token = { v: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
  return token.v;
}
export async function createMeeting({ title, starts_at, duration }) {
  const r = await fetch(`${API}/users/me/meetings`, { method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: title, type: 2, start_time: starts_at.replace(/\.\d+Z$/, 'Z'), duration, timezone: 'Asia/Colombo', settings: { waiting_room: false, join_before_host: false, mute_upon_entry: true } }) });
  if (!r.ok) throw new Error('Zoom could not create the meeting: ' + r.status);
  const j = await r.json();
  return { zoom_url: j.join_url, passcode: j.password || '' };
}
