import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { UPLOAD_DIR } from './env.js';
import { one, all, run } from './db.js';
import { now, fail, HttpError } from './util.js';
import { open, manages, course } from './access.js';

const TYPES = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
export const ACCEPT = Object.keys(TYPES).join(',');
const ext = (n) => path.extname(n).toLowerCase();
export const upload = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (r, f, cb) => cb(null, crypto.randomUUID()) }),
  limits: { fileSize: 20 * 1024 * 1024, files: 10, fields: 60, fieldSize: 200 * 1024 },
  fileFilter: (r, f, cb) => (TYPES[ext(f.originalname)] ? cb(null, true) : cb(new HttpError(400, 'Upload a PDF, photo, Word, PowerPoint or Excel file.'))),
});
export const discard = (files) => { for (const f of files || []) fs.rm(f.path, { force: true }, () => {}); };
export function saveFiles(files, scope, ref, owner) {
  for (const f of files || []) {
    const name = Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 150); // keeps Sinhala file names
    run('INSERT INTO files VALUES(?,?,?,?,?,?,?)', f.filename, name, f.size, scope, ref, owner, now());
  }
}
export const filesOf = (scope, ref) => all('SELECT * FROM files WHERE scope=? AND ref_id=? ORDER BY created_at', scope, ref);
export function removeFiles(scope, ref) {
  for (const f of filesOf(scope, ref)) { run('DELETE FROM files WHERE id=?', f.id); fs.rm(path.join(UPLOAD_DIR, f.id), { force: true }, () => {}); }
}
// Removes uploads whose owner record has gone (for example after a class is deleted).
export function sweepFiles() {
  const T = { material: 'materials', assignment: 'assignments', question: 'questions', submission: 'submissions', attempt: 'attempts', slip: 'payments' };
  for (const [scope, t] of Object.entries(T)) for (const f of all(`SELECT ref_id FROM files WHERE scope=? AND ref_id NOT IN (SELECT id FROM ${t})`, scope)) removeFiles(scope, f.ref_id);
}

function mayRead(u, f) {
  if (f.scope === 'material') { open(u, 'materials', f.ref_id); return true; }
  if (f.scope === 'assignment') { open(u, 'assignments', f.ref_id); return true; }
  if (f.scope === 'slip') return u.role === 'admin' || f.owner_id === u.id;
  if (f.scope === 'question') {
    const q = one('SELECT q.id, z.course_id, q.quiz_id FROM questions q JOIN quizzes z ON z.id=q.quiz_id WHERE q.id=?', f.ref_id);
    return q && (manages(u, course(q.course_id)) || !!one('SELECT 1 FROM attempts WHERE quiz_id=? AND user_id=?', q.quiz_id, u.id));
  }
  const parent = f.scope === 'submission'
    ? one('SELECT s.user_id, a.course_id FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.id=?', f.ref_id)
    : one('SELECT t.user_id, z.course_id FROM attempts t JOIN quizzes z ON z.id=t.quiz_id WHERE t.id=?', f.ref_id);
  return parent && (parent.user_id === u.id || manages(u, course(parent.course_id)));
}
export function sendFile(req, res) {
  const f = one('SELECT * FROM files WHERE id=?', String(req.params.id));
  if (!f || !mayRead(req.user, f)) fail(404, 'That file could not be found.');
  const e = ext(f.name); const inline = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(e) && !('download' in req.query);
  res.set({ 'Content-Type': TYPES[e] || 'application/octet-stream', 'Cache-Control': 'private, max-age=600',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}` });
  res.sendFile(f.id, { root: UPLOAD_DIR, dotfiles: 'deny' }, (err) => { if (err && !res.headersSent) res.status(404).end(); });
}
