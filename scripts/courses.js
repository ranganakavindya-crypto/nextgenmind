// The classes listed on nextgenminds4u.com. Fees start at 0: set the real ones in Admin > Courses.
const AL = [['Economics', 'ආර්ථික විද්‍යාව'], ['Business Studies', 'ව්‍යාපාර අධ්‍යයනය'], ['Accounting', 'ගිණුම්කරණය']];
const OL = [['Science', 'විද්‍යාව'], ['Sinhala', 'සිංහල']];
export const COURSES = [
  ...['2026', '2027', '2028'].flatMap((y) => AL.flatMap(([s, si]) => ['12', '13'].map((g) => ({ title: s, subject: s, title_si: si, level: 'A/L', grade: g, exam_year: y })))),
  ...OL.flatMap(([s, si]) => ['10', '11'].map((g) => ({ title: s, subject: s, title_si: si, level: 'O/L', grade: g, exam_year: '' }))),
];
