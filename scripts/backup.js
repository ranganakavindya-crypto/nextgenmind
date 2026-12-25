// Copies the database (safely, while the site runs) and all uploads into backups/<date>. Keeps the newest 14.
import { DATA_DIR, UPLOAD_DIR } from '../src/env.js';
import { db } from '../src/db.js';
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(process.env.BACKUP_DIR || path.join(DATA_DIR, '..', 'backups')); const dir = path.join(root, new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'));
fs.mkdirSync(dir, { recursive: true }); await db.backup(path.join(dir, 'lms.db')); fs.cpSync(UPLOAD_DIR, path.join(dir, 'uploads'), { recursive: true }); db.close();
for (const d of fs.readdirSync(root).filter((x) => /^\d{4}-\d\d-\d\d-\d\d-\d\d$/.test(x)).sort().slice(0, -14)) fs.rmSync(path.join(root, d), { recursive: true });
console.log('Backup saved to', dir);
