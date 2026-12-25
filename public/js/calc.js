// LOKI_CGPA CALC — calculation engine. Pure functions, shared by the browser and the Node server.
// GPA  = sum(credit x grade point) / sum(credits)           (FR courses excluded)
// CGPA = sum(semester GPA x semester credits) / sum(credits)
// %    = (CGPA - 0.5) x 10

import { DEFAULT_SYLLABUS, DEFAULT_SCALE, DEPT_ORDER, YEAR_LABELS } from './syllabus.js';

export const GRADES = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'F', 'FR'];
export const KINDS = ['core', 'elective', 'extra', 'noncredit'];

export const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
export const toPercent = (cgpa) => round2((cgpa - 0.5) * 10);
export const yearOfSemester = (s) => Math.ceil(s / 2);
export const semestersOfYear = (y) => [2 * y - 1, 2 * y];
export const romanSem = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][n - 1] || String(n);

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

/* ---------------------------------------------------------------- syllabus */
export function normCourses(list, sem) {
  return (list || []).map((c, i) => {
    const credits = Math.max(0, Math.min(30, Number(c.credits) || 0));
    const kind = KINDS.includes(c.kind) ? c.kind : credits === 0 ? 'noncredit' : 'core';
    return { id: `${sem}.${i}`, code: clip(c.code, 20), title: clip(c.title, 90), credits, kind };
  });
}

/** Defaults merged with creator overrides ({DEPT:{sem:{courses,printedTotal}}}). */
export function effectiveSyllabus(overrides = {}) {
  const out = {};
  for (const d of DEPT_ORDER) {
    const def = DEFAULT_SYLLABUS[d];
    out[d] = { name: def.name, pending: false, sems: {} };
    let any = false;
    for (let s = 1; s <= 8; s++) {
      const ov = overrides?.[d]?.[s];
      const base = def.sems[s];
      const courses = normCourses(ov ? ov.courses : base?.courses, s);
      const printedTotal = ov ? (ov.printedTotal ?? null) : base?.printedTotal ?? null;
      if (courses.length) any = true;
      out[d].sems[s] = { courses, printedTotal, custom: !!ov };
    }
    out[d].pending = !any;
  }
  return out;
}

/** Credits of the semester as printed in the syllabus (extra open electives are not part of it). */
export const semCredits = (sem) =>
  round2((sem?.courses || []).filter((c) => c.kind !== 'extra').reduce((a, c) => a + c.credits, 0));

/* ------------------------------------------------------------ identity form */
export function cleanForm(f = {}) {
  return {
    name: clip(f.name, 60).replace(/\s+/g, ' '),
    regNo: clip(f.regNo, 20).toUpperCase().replace(/\s+/g, ''),
    dept: clip(f.dept, 8),
    year: Number(f.year) || 0,
    semester: Number(f.semester) || 0,
  };
}

/**
 * Register number rules (RGCET, Pondicherry University):
 *   regular student : 24TH00XX   -> 2-digit year + "TH" + 4 digits   (XX must be real digits, never the letters XX)
 *   lateral entry   : 24THL0XX   -> 2-digit year + "TH" + "L0" + 2 digits
 * Returns an error message, or '' when the number is valid. Input is expected already upper-cased without spaces.
 */
export const REG_PLACEHOLDER = '24TH00XX';
export const REG_REGULAR = /^\d{2}TH\d{4}$/;
export const REG_LATERAL = /^\d{2}THL0\d{2}$/;
export function regNoError(v) {
  const r = String(v || '');
  if (!r) return 'Enter your register number, e.g. 24TH0012';
  if (REG_REGULAR.test(r) || REG_LATERAL.test(r)) return '';
  if (/X/.test(r)) return 'Replace the XX with your own two digits, e.g. 24TH0012';
  if (/^\d{2}THL/.test(r)) return 'Lateral entry format is 24THL0XX with the last two digits filled, e.g. 24THL012';
  return 'Use the format 24TH00XX with real digits, e.g. 24TH0012 (lateral entry: 24THL012)';
}

export function validateIdentity(f, needSemester = true) {
  const e = {};
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,59}$/u.test(f.name)) e.name = 'Enter your full name (letters only)';
  const rerr = regNoError(f.regNo);
  if (rerr) e.regNo = rerr;
  if (!DEPT_ORDER.includes(f.dept)) e.dept = 'Choose a department';
  if (!(f.year >= 1 && f.year <= 4)) e.year = 'Choose a year';
  if (needSemester) {
    if (!(f.semester >= 1 && f.semester <= 8)) e.semester = 'Choose a semester';
    else if (f.year && yearOfSemester(f.semester) !== f.year) e.semester = 'This semester is not in the chosen year';
  }
  return e;
}

/* ---------------------------------------------------------------------- GPA */
export function gpaFromRows(rows, scale = DEFAULT_SCALE) {
  let credits = 0, points = 0, fr = 0, fails = 0;
  const out = [];
  const missing = [];
  for (const r of rows) {
    const c = Number(r.credits) || 0;
    const g = r.grade || '';
    const row = { ...r, credits: c, grade: g, gp: null, counted: false };
    out.push(row);
    if (c <= 0) continue; // non-credit course
    if (!g) {
      if (r.kind !== 'extra' && r.kind !== 'custom') missing.push(r.title || r.code);
      continue;
    }
    if (g === 'FR') { fr++; continue; } // excluded from GPA and CGPA
    const gp = scale[g];
    if (typeof gp !== 'number') { missing.push(r.title || r.code); continue; }
    row.gp = gp;
    row.counted = true;
    credits += c;
    points += c * gp;
    if (g === 'F') fails++;
  }
  return {
    rows: out,
    missing,
    credits: round2(credits),
    points: round2(points),
    value: credits > 0 ? round2(points / credits) : 0,
    raw: credits > 0 ? points / credits : 0,
    frCount: fr,
    failCount: fails,
  };
}

export function gradeCounts(rows) {
  const o = {};
  for (const r of rows) if (r.counted) o[r.grade] = (o[r.grade] || 0) + 1;
  return o;
}

/**
 * ctx   = { syllabus, scale }
 * input = { form, grades:{courseId:grade}, titles:{courseId:string}, customs:[{title,credits,grade}] }
 */
export function buildGpa(ctx, input) {
  const form = cleanForm(input?.form);
  const errors = validateIdentity(form, true);
  if (Object.keys(errors).length) return { ok: false, errors };
  const sem = ctx.syllabus?.[form.dept]?.sems?.[form.semester];
  const courses = sem?.courses || [];
  const grades = input?.grades || {};
  const titles = input?.titles || {};
  const rows = courses.map((c) => ({
    code: c.code,
    title: (c.kind === 'elective' || c.kind === 'extra') && titles[c.id] ? clip(titles[c.id], 60) : c.title,
    baseTitle: c.title,
    credits: c.credits,
    kind: c.kind,
    grade: clip(grades[c.id], 3),
  }));
  const customs = Array.isArray(input?.customs) ? input.customs.slice(0, 12) : [];
  for (const cu of customs) {
    const credits = Number(cu?.credits);
    const title = clip(cu?.title, 60);
    if (!title || !(credits > 0 && credits <= 12)) continue;
    rows.push({ code: 'CUSTOM', title, baseTitle: title, credits, kind: 'custom', grade: clip(cu.grade, 3) });
  }
  if (!rows.length)
    return { ok: false, errors: { _: 'No syllabus is loaded for this department and semester yet.' } };
  const calc = gpaFromRows(rows, ctx.scale || DEFAULT_SCALE);
  if (calc.missing.length)
    return { ok: false, errors: { grades: `Select a grade for: ${calc.missing.join(', ')}` }, missing: calc.missing };
  if (calc.credits <= 0)
    return { ok: false, errors: { grades: 'Nothing to calculate: every credit course is marked FR.' } };
  return {
    ok: true,
    record: {
      type: 'gpa', ...form, rows: calc.rows, credits: calc.credits, points: calc.points, value: calc.value,
      frCount: calc.frCount, failCount: calc.failCount,
    },
  };
}

/* --------------------------------------------------------------------- CGPA */
export function cgpaFromSemesters(semRows) {
  let credits = 0, points = 0;
  for (const r of semRows) { credits += r.credits; points += r.gpa * r.credits; }
  const value = credits > 0 ? round2(points / credits) : 0;
  return { credits: round2(credits), points: round2(points), value, percent: toPercent(value) };
}

/** input = { form, semesters:[{sem, gpa, credits, source?}] } */
export function buildCgpa(ctx, input) {
  const form = cleanForm(input?.form);
  const errors = validateIdentity(form, false);
  if (Object.keys(errors).length) return { ok: false, errors };
  const maxSem = form.year * 2;
  const seen = new Set();
  const semRows = [];
  for (const s of Array.isArray(input?.semesters) ? input.semesters : []) {
    const sem = Number(s?.sem);
    const gpa = Number(s?.gpa);
    const credits = Number(s?.credits);
    if (!Number.isInteger(sem) || sem < 1 || sem > 8) return { ok: false, errors: { semesters: 'Invalid semester number.' } };
    if (sem > maxSem) return { ok: false, errors: { semesters: `Semester ${sem} is beyond the selected year.` } };
    if (seen.has(sem)) return { ok: false, errors: { semesters: `Semester ${sem} is entered twice.` } };
    if (!(gpa >= 0 && gpa <= 10)) return { ok: false, errors: { [`gpa${sem}`]: 'GPA must be between 0 and 10' } };
    if (!(credits > 0 && credits <= 40)) return { ok: false, errors: { [`cr${sem}`]: 'Credits must be between 0 and 40' } };
    seen.add(sem);
    semRows.push({ sem, gpa: round2(gpa), credits: round2(credits), source: s.source === 'saved' ? 'saved' : 'manual' });
  }
  if (!semRows.length) return { ok: false, errors: { semesters: 'Enter the GPA of at least one semester.' } };
  semRows.sort((a, b) => a.sem - b.sem);
  const c = cgpaFromSemesters(semRows);
  return { ok: true, record: { type: 'cgpa', ...form, semester: 0, semRows, credits: c.credits, points: c.points, value: c.value, percent: c.percent } };
}

/** Latest saved GPA per semester -> CGPA (used by the account dashboard & CGPA auto-fill). */
export function deriveFromGpaRecords(records) {
  const latest = {};
  for (const r of [...records].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))))
    if (r.type === 'gpa') latest[r.semester] = r;
  const semRows = Object.values(latest)
    .sort((a, b) => a.semester - b.semester)
    .map((r) => ({ sem: r.semester, gpa: r.value, credits: r.credits, source: 'saved', recordId: r.id }));
  const c = semRows.length ? cgpaFromSemesters(semRows) : { credits: 0, points: 0, value: 0, percent: 0 };
  return { semRows, ...c };
}

/** GPA needed on average over the remaining credits to reach a target CGPA. */
export function requiredGpa(target, currentPoints, currentCredits, remainingCredits) {
  if (remainingCredits <= 0) return null;
  return round2((target * (currentCredits + remainingCredits) - currentPoints) / remainingCredits);
}
