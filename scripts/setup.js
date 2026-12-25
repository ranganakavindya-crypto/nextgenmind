// First-time setup: creates your admin account and the class list. Safe to run again.
import '../src/env.js';
import { one, insert, db } from '../src/db.js';
import { hash } from '../src/auth.js';
import { normLogin, now } from '../src/util.js';
import { COURSES } from './courses.js';

if (!one("SELECT 1 FROM users WHERE role='admin'")) {
  const login = normLogin(process.env.ADMIN_LOGIN); const pw = process.env.ADMIN_PASSWORD || '';
  if (!login || pw.length < 10) { console.error('Set ADMIN_LOGIN and ADMIN_PASSWORD (10+ characters) in .env or in your host\'s Environment page, then run this again.'); process.exit(1); }
  insert('users', { login, name: 'Admin', role: 'admin', password: await hash(pw), created_at: now() });
  console.log('Admin account created for', login);
} else console.log('An admin already exists. Nothing changed.');
if (!one('SELECT 1 FROM courses')) { for (const c of COURSES) insert('courses', c); console.log(COURSES.length, 'classes added.'); }
db.close();
