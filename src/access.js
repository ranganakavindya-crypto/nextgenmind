// One place that decides who can see what. Every route uses these functions.
import { one, all } from './db.js';
import { fail } from './util.js';

export const course = (id) => one('SELECT c.*, u.name teacher FROM courses c LEFT JOIN users u ON u.id=c.teacher_id WHERE c.id=?', Number(id) || 0) || fail(404, 'That class could not be found.');
export const manages = (u, c) => u.role === 'admin' || (u.role === 'teacher' && c.teacher_id === u.id);
export const enrolled = (u, c) => !!one('SELECT 1 FROM enrolments WHERE course_id=? AND user_id=?', c.id, u.id);
export const mustManage = (u, c) => { if (!manages(u, c)) fail(403, 'Only the teacher of this class can do that.'); return c; };
export const mustView = (u, c) => { if (!manages(u, c) && !(u.role === 'student' && enrolled(u, c))) fail(403, 'You are not enrolled in this class.'); return c; };
export const paidMonths = (u, c) => new Set(all("SELECT month FROM payments WHERE course_id=? AND user_id=? AND status='approved'", c.id, u.id).map((r) => r.month));
export const unlocked = (u, c, item, paid) => manages(u, c) || c.fee === 0 || !!item.free || (paid || paidMonths(u, c)).has(item.month);

const TABLES = new Set(['classes', 'materials', 'assignments', 'quizzes']);
export const item = (table, id) => (TABLES.has(table) && one(`SELECT * FROM ${table} WHERE id=?`, Number(id) || 0)) || fail(404, 'That item could not be found. It may have been deleted.');
// Loads an item with its course and checks that this person may open it.
export function open(u, table, id) {
  const it = item(table, id); const c = mustView(u, course(it.course_id));
  if (!unlocked(u, c, it)) fail(402, `This is part of the ${it.month} lessons. Pay that month's fee to open it.`);
  if (table === 'quizzes' && !it.published && !manages(u, c)) fail(404, 'That paper is not published yet.');
  return [it, c];
}
export function manage(u, table, id) { const it = item(table, id); return [it, mustManage(u, course(it.course_id))]; }
