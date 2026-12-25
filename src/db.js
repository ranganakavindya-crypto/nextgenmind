import Database from 'better-sqlite3';
import path from 'node:path';
import { DATA_DIR } from './env.js';

export const db = new Database(path.join(DATA_DIR, 'lms.db'));
db.pragma('journal_mode = WAL');      // readers never block the writer
db.pragma('synchronous = NORMAL');
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

// Times are stored as UTC ISO strings. Months are stored as "YYYY-MM".
db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','teacher','student')),
  password TEXT NOT NULL, exam_year TEXT, guardian_phone TEXT,
  active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_sess_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS courses(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, title_si TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL, level TEXT NOT NULL, grade TEXT NOT NULL, exam_year TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT '', fee INTEGER NOT NULL DEFAULT 0,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL, published INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS enrolments(
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL, PRIMARY KEY(course_id,user_id));
CREATE INDEX IF NOT EXISTS ix_enrol_user ON enrolments(user_id);
CREATE TABLE IF NOT EXISTS payments(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending'
  CHECK(status IN ('pending','approved','rejected')),
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, decided_at TEXT, decided_by INTEGER,
  UNIQUE(course_id,user_id,month));
CREATE INDEX IF NOT EXISTS ix_pay_status ON payments(status);
CREATE TABLE IF NOT EXISTS classes(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  month TEXT NOT NULL, free INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL,
  starts_at TEXT NOT NULL, duration INTEGER NOT NULL, zoom_url TEXT NOT NULL DEFAULT '',
  passcode TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_class ON classes(course_id,starts_at);
CREATE TABLE IF NOT EXISTS attendance(
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('present','late','absent')), joined_at TEXT,
  PRIMARY KEY(class_id,user_id));
CREATE TABLE IF NOT EXISTS materials(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  month TEXT NOT NULL, free INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK(kind IN ('recording','tute')), title TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_mat ON materials(course_id);
CREATE TABLE IF NOT EXISTS assignments(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  month TEXT NOT NULL, free INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '', due_at TEXT NOT NULL, max_marks REAL NOT NULL,
  allow_late INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_asg ON assignments(course_id);
CREATE TABLE IF NOT EXISTS submissions(
  id INTEGER PRIMARY KEY, assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL DEFAULT '', submitted_at TEXT NOT NULL,
  marks REAL, feedback TEXT NOT NULL DEFAULT '', graded_at TEXT, UNIQUE(assignment_id,user_id));
CREATE TABLE IF NOT EXISTS quizzes(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  month TEXT NOT NULL, free INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK(kind IN ('quiz','exam')), title TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '', opens_at TEXT NOT NULL, closes_at TEXT NOT NULL,
  duration INTEGER NOT NULL, shuffle INTEGER NOT NULL DEFAULT 1,
  results TEXT NOT NULL DEFAULT 'after_close' CHECK(results IN ('instant','after_close')),
  published INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_quiz ON quizzes(course_id);
CREATE TABLE IF NOT EXISTS questions(
  id INTEGER PRIMARY KEY, quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK(type IN ('mcq','written')), text TEXT NOT NULL,
  options TEXT NOT NULL DEFAULT '[]', correct INTEGER, marks REAL NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS ix_q ON questions(quiz_id);
CREATE TABLE IF NOT EXISTS attempts(
  id INTEGER PRIMARY KEY, quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  layout TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '{}', written TEXT NOT NULL DEFAULT '{}',
  started_at TEXT NOT NULL, deadline TEXT NOT NULL, submitted_at TEXT,
  score REAL, feedback TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','marking','done')),
  UNIQUE(quiz_id,user_id));
CREATE INDEX IF NOT EXISTS ix_att ON attempts(status,deadline);
CREATE TABLE IF NOT EXISTS files(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('material','assignment','question','submission','attempt','slip')),
  ref_id INTEGER NOT NULL, owner_id INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_files ON files(scope,ref_id);
CREATE TABLE IF NOT EXISTS posts(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_posts ON posts(course_id);
CREATE TABLE IF NOT EXISTS notices(
  id INTEGER PRIMARY KEY, course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
`);

const cache = new Map();
const prep = (sql) => { let s = cache.get(sql); if (!s) cache.set(sql, s = db.prepare(sql)); return s; };
export const one = (sql, ...p) => prep(sql).get(...p);
export const all = (sql, ...p) => prep(sql).all(...p);
export const run = (sql, ...p) => prep(sql).run(...p);
export const tx = (fn) => db.transaction(fn)();
// insert('table', {col: value}) -> new id. Column names always come from our code, never from users.
export const insert = (table, row) => {
  const k = Object.keys(row);
  return Number(run(`INSERT INTO ${table}(${k}) VALUES(${k.map(() => '?')})`, ...Object.values(row)).lastInsertRowid);
};
export const update = (table, id, row) => {
  const k = Object.keys(row);
  run(`UPDATE ${table} SET ${k.map((c) => c + '=?')} WHERE id=?`, ...Object.values(row), id);
};

const DEFAULTS = { bank: '', phone: '0775313940', whatsapp: '94776053940',
  youtube: 'https://youtube.com/@nextgen-l7m', email: 'nextgeneconbsbysn@gmail.com', registration: '1' };
export const setting = (k) => one('SELECT value FROM settings WHERE key=?', k)?.value ?? DEFAULTS[k] ?? '';
export const setSetting = (k, v) => run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
