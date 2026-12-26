// Run with:  npm test      (no dependencies; starts the server on a temp data dir + a mock Google Sheets endpoint)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { effectiveSyllabus, buildGpa, buildCgpa, gpaFromRows, deriveFromGpaRecords, requiredGpa, semCredits } from '../public/js/calc.js';
import { DEFAULT_SCALE } from '../public/js/syllabus.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, `got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`);

/* ----------------------------------------------------------- engine tests */
console.log('\nCalculation engine');
const syllabus = effectiveSyllabus({});
const ctx = { syllabus, scale: DEFAULT_SCALE };
const form = { name: 'Test Student', regNo: '24TH0001', dept: 'IT', year: 1, semester: 1 };
const gradesFor = (dept, sem, list) => Object.fromEntries(syllabus[dept].sems[sem].courses.map((c, i) => [c.id, list[i]]));

// IT sem 1: credits 4,3,3,2,2,3,1,0 ; grades A+,A,B+,A+,A,B,A+,(none, non-credit)
const g1 = gradesFor('IT', 1, ['A+', 'A', 'B+', 'A+', 'A', 'B', 'A+', '']);
let r = buildGpa(ctx, { form, grades: g1 });
ok(r.ok && r.record.credits === 18 && r.record.points === 160 && r.record.value === 8.89, 'IT sem 1 hand-checked GPA = 8.89 (160/18)', JSON.stringify(r.errors || r.record?.value));
const gE = gradesFor('ECE', 1, ['B', 'A+', 'A+', 'A+', 'A+', 'A+', 'A+', 'A+', '']);
r = buildGpa(ctx, { form: { ...form, dept: 'ECE' }, grades: gE });
ok(r.ok && r.record.credits === 19 && r.record.points === 181 && r.record.value === 9.53, 'ECE sem 1 hand-checked GPA = 9.53 (181/19)', JSON.stringify(r.errors || r.record?.value));
ok(!syllabus.ECE.pending && Object.keys(syllabus.ECE.sems).length === 8, 'ECE syllabus is loaded for all 8 semesters');
{ const want = { 1: 19, 2: 21, 3: 20, 4: 20, 5: 23, 6: 21, 7: 18, 8: 18 };
  ok(Object.entries(want).every(([n, t]) => semCredits(syllabus.ECE.sems[n]) === t), 'ECE semester credit totals match the printed totals (19,21,20,20,23,21,18,18)'); }
r = buildGpa(ctx, { form, grades: { ...g1, '1.1': 'FR' } });
ok(r.ok && r.record.credits === 15 && r.record.points === 133 && r.record.value === 8.87, 'FR is excluded from credits and points (133/15 = 8.87)');
r = buildGpa(ctx, { form, grades: { ...g1, '1.6': 'F' } });
ok(r.ok && r.record.value === 8.33 && r.record.failCount === 1, 'F counts as 0 points but its credits still count (150/18 = 8.33)');
r = buildGpa(ctx, { form, grades: { ...g1, '1.0': '' } });
ok(!r.ok && /Mathematics-I/.test(r.errors.grades), 'Missing required grade is rejected with the subject name');
r = buildGpa(ctx, { form: { ...form, semester: 3 }, grades: {} });
ok(!r.ok && r.errors.semester, 'Semester outside the chosen year is rejected');
r = buildGpa(ctx, { form: { ...form, regNo: 'x' }, grades: g1 });
ok(!r.ok && r.errors.regNo, 'Bad register number is rejected');
for (const bad of ['24TH00XX', '24THXXXX', '24TH12', '24TH12345', 'ABTH0012', '24CS0012', '24THL0XX', '24THL100', '24TH-0012x', '']) {
  r = buildGpa(ctx, { form: { ...form, regNo: bad }, grades: g1 });
  ok(!r.ok && r.errors.regNo, `register number "${bad}" is rejected`);
}
for (const good of ['24TH0012', '24TH0099', '23TH0105', '24THL012', '25THL001', ' 24th 0012 ']) {
  r = buildGpa(ctx, { form: { ...form, regNo: good }, grades: g1 });
  ok(r.ok, `register number "${good}" is accepted`);
}
r = buildGpa(ctx, { form: { ...form, dept: 'ECE' }, grades: {} });
ok(!r.ok && r.errors.grades, 'ECE with no grades chosen is rejected (no fake result)');
r = buildGpa(ctx, { form: { ...form, dept: 'ECE' }, grades: gE, customs: [{ title: 'Circuits', credits: 4, grade: 'A' }, { title: 'Signals', credits: 3, grade: 'B' }] });
ok(r.ok && r.record.credits === 26 && r.record.value === 9.15, 'Custom subjects add to the syllabus ((181 + 57) / 26 = 9.15)', JSON.stringify(r.errors || r.record));

// CSE sem 3: optional open elective (kind extra) is skipped when blank, counted when graded
const cse3 = syllabus.CSE.sems[3].courses;
const cseGrades = Object.fromEntries(cse3.filter((c) => c.kind !== 'extra').map((c) => [c.id, 'A']));
const cseForm = { ...form, dept: 'CSE', year: 2, semester: 3 };
r = buildGpa(ctx, { form: cseForm, grades: cseGrades });
ok(r.ok && r.record.credits === 19.5 && r.record.value === 9, 'CSE sem 3: optional open elective left blank -> 19.5 credits, GPA 9');
const extraId = cse3.find((c) => c.kind === 'extra').id;
r = buildGpa(ctx, { form: cseForm, grades: { ...cseGrades, [extraId]: 'B' }, titles: { [extraId]: 'Python Basics' } });
ok(r.ok && r.record.credits === 22.5 && r.record.value === 8.73 && r.record.rows.some((x) => x.title === 'Python Basics'), 'CSE sem 3 with graded open elective: (175.5+21)/22.5 = 8.73, custom title kept');

// BME sem 7 totals (screenshot prints 18, listed credits sum to 17)
ok(semCredits(syllabus.BME.sems[7]) === 17, 'BME sem 7 listed credits sum to 17 (printed total is 18, flagged in Studio)');

// CGPA
r = buildCgpa(ctx, { form: { ...form, semester: 0 }, semesters: [{ sem: 1, gpa: 8.89, credits: 18 }, { sem: 2, gpa: 9, credits: 23 }] });
ok(r.ok && r.record.value === 8.95 && r.record.percent === 84.5, 'CGPA weighted by credits = 8.95, percentage (8.95-0.5)x10 = 84.5');
r = buildCgpa(ctx, { form: { ...form, semester: 0 }, semesters: [{ sem: 3, gpa: 8, credits: 24 }] });
ok(!r.ok, 'CGPA rejects a semester beyond the selected year');
r = buildCgpa(ctx, { form: { ...form, semester: 0 }, semesters: [{ sem: 1, gpa: 11, credits: 18 }] });
ok(!r.ok, 'CGPA rejects GPA above 10');
r = buildCgpa(ctx, { form: { ...form, semester: 0 }, semesters: [] });
ok(!r.ok, 'CGPA needs at least one semester');
const d = deriveFromGpaRecords([
  { type: 'gpa', semester: 1, value: 7, credits: 18, createdAt: '2026-01-01' },
  { type: 'gpa', semester: 1, value: 8, credits: 18, createdAt: '2026-02-01' },
  { type: 'gpa', semester: 2, value: 9, credits: 23, createdAt: '2026-01-05' },
]);
ok(d.semRows.length === 2 && d.semRows[0].gpa === 8 && d.value === 8.56, 'Saved GPAs: latest per semester wins, CGPA 8.56');
eq(requiredGpa(9, 160, 18, 23), 9.09, 'Goal planner: GPA needed in the next 23 credits to reach CGPA 9.00');
ok(gpaFromRows([{ credits: 3, grade: 'A+', kind: 'core' }], DEFAULT_SCALE).value === 10, 'A+ = 10 points');

/* -------------------------------------------------------------- API tests */
console.log('\nAPI + Google Sheets sync');
const sheetHits = [];
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => {
    const j = JSON.parse(b);
    sheetHits.push(j);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(j.secret === 'sekret' ? { ok: true, message: 'mock ok' } : { ok: false, error: 'bad secret' }));
  });
});
await new Promise((r) => mock.listen(0, r));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lcc-'));
const PORT = 4300 + Math.floor(Math.random() * 500);
const srv = spawn('node', ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, PORT, DATA_DIR: dataDir, CREATOR_USERNAME: 'boss', CREATOR_PASSWORD: 'Creator123', SHEETS_WEBHOOK_URL: `http://127.0.0.1:${mock.address().port}/exec`, SHEETS_SECRET: 'sekret' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve) => srv.stdout.on('data', (c) => String(c).includes('http://localhost') && resolve()));

const BASE = `http://127.0.0.1:${PORT}`;
const jar = { user: '', creator: '' };
async function call(method, p, body, who) {
  const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(who && jar[who] ? { Cookie: jar[who] } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const sc = res.headers.getSetCookie?.() || [];
  const sess = sc.map((c) => c.split(';')[0]).find((c) => c.startsWith('lcc_session='));
  if (sess && who) jar[who] = sess + '; ' + (sc.map((c) => c.split(';')[0]).find((c) => c.startsWith('lcc_back=') && !c.endsWith('=')) || '');
  let json = {}; try { json = await res.json(); } catch {}
  return { status: res.status, json, setCookie: sc };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let x = await call('GET', '/api/config');
  ok(x.status === 200 && x.json.syllabus.IT.sems[1].courses.length === 8 && x.json.depts.length === 5, 'config exposes syllabus + 5 departments');
  ok(!JSON.stringify(x.json).includes('passHash'), 'config leaks no secrets');

  // public calculation log (no account)
  const pub = await call('POST', '/api/log', { type: 'gpa', form, grades: g1 });
  ok(pub.status === 200 && pub.json.value === 8.89, 'public calculation is re-computed and logged by the server');
  x = await call('POST', '/api/log', { type: 'gpa', form, grades: { ...g1, '1.0': '' } });
  ok(x.status === 400, 'server rejects an incomplete public calculation');

  // signup / auth
  x = await call('POST', '/api/auth/signup', { username: 'Lokesh_01', password: 'pass1234', name: 'Lokesh B', regNo: '24th0012', dept: 'IT', year: 3, email: 'l@x.com' }, 'user');
  ok(x.status === 200 && x.json.user.regNo === '24TH0012' && x.json.user.username === 'lokesh_01', 'signup normalises username + register number');
  ok(!JSON.stringify(x.json).includes('passHash'), 'signup response leaks no hash');
  x = await call('POST', '/api/auth/signup', { username: 'lokesh_01', password: 'pass1234', name: 'Dup', regNo: '24TH0013', dept: 'IT', year: 3 });
  ok(x.status === 409, 'duplicate username rejected');
  x = await call('POST', '/api/auth/signup', { username: 'weakpw', password: 'short', name: 'Weak', regNo: '24TH0014', dept: 'IT', year: 3 });
  ok(x.status === 400, 'weak password rejected');
  x = await call('GET', '/api/me', null, 'user');
  ok(x.json.role === 'user' && x.json.user.name === 'Lokesh B', 'session cookie works (/api/me)');
  x = await call('POST', '/api/auth/login', { username: 'lokesh_01', password: 'wrong', role: 'user' });
  ok(x.status === 401, 'wrong password rejected');

  // saving records
  const rec = await call('POST', '/api/records', { type: 'gpa', form, grades: g1 }, 'user');
  ok(rec.status === 200 && rec.json.record.value === 8.89, 'account holder saves a verified GPA record');
  const rec2 = await call('POST', '/api/records', { type: 'cgpa', form: { ...form, semester: 0 }, semesters: [{ sem: 1, gpa: 8.89, credits: 18, source: 'saved' }, { sem: 2, gpa: 9, credits: 23 }] }, 'user');
  ok(rec2.status === 200 && rec2.json.record.value === 8.95, 'account holder saves a CGPA record');
  x = await call('GET', '/api/records', null, 'user');
  ok(x.json.records.length === 2, 'records list returns both');
  x = await call('GET', '/api/records');
  ok(x.status === 401, 'records require login');

  // privilege boundaries
  x = await call('GET', '/api/creator/stats', null, 'user');
  ok(x.status === 401, 'account holder cannot reach creator API');
  x = await call('POST', '/api/auth/login', { username: 'lokesh_01', password: 'pass1234', role: 'creator' });
  ok(x.status === 401, 'account credentials do not work on the creator login');

  // creator
  x = await call('POST', '/api/auth/login', { username: 'boss', password: 'Creator123', role: 'creator' }, 'creator');
  ok(x.status === 200, 'creator logs in');
  x = await call('POST', '/api/storage/creator-upload', { contentType: 'image/png', size: 128 }, 'user');
  ok(x.status === 401, 'account holder cannot request creator photo upload tickets');
  x = await call('POST', '/api/storage/creator-upload', { contentType: 'image/gif', size: 128 }, 'creator');
  ok(x.status === 400, 'creator upload rejects unsupported image formats before storage access');
  x = await call('POST', '/api/storage/creator-upload/complete', { ticket: 'invalid-ticket' }, 'creator');
  ok(x.status === 403, 'creator upload completion rejects invalid signed tickets');
  x = await call('DELETE', '/api/storage/creator-photo', null, 'creator');
  ok(x.status === 200, 'creator photo removal route is available to the creator');
  x = await call('DELETE', '/api/storage/profile-photo', null, 'user');
  ok(x.status === 200, 'account holder photo removal route is available to the account holder');
  x = await call('GET', '/api/creator/stats', null, 'creator');
  ok(x.json.accounts === 1 && x.json.counters.public.gpa === 1 && x.json.records === 2, 'creator stats: 1 account, 1 public GPA calc, 2 saved records');
  x = await call('GET', '/api/creator/users', null, 'creator');
  const uidA = x.json.users[0].id;
  ok(x.json.users[0].records === 2 && !JSON.stringify(x.json).includes('passHash'), 'creator lists accounts (no hashes exposed)');
  x = await call('PUT', `/api/creator/users/${uidA}`, { name: 'Lokesh Edited', dept: 'CSE', status: 'active' }, 'creator');
  ok(x.status === 200 && x.json.user.name === 'Lokesh Edited' && x.json.user.dept === 'CSE', 'creator edits an account without its password');
  x = await call('PUT', `/api/creator/users/${uidA}/password`, { password: 'newpass99' }, 'creator');
  ok(x.status === 200, 'creator resets an account password');
  x = await call('POST', '/api/auth/login', { username: 'lokesh_01', password: 'newpass99', role: 'user' });
  ok(x.status === 200, 'account holder can log in with the reset password');
  x = await call('PUT', `/api/creator/records/${rec.json.record.id}`, { grades: rec.json.record.rows.map((r) => (r.credits > 0 ? 'A+' : '')) }, 'creator');
  ok(x.status === 200 && x.json.record.value === 10, 'creator edits a saved record and the GPA is re-computed (10.00)');

  // impersonation
  // (done with a raw fetch so the creator's own cookie jar is not replaced, like a second browser tab would)
  const impRes = await fetch(BASE + `/api/creator/impersonate/${uidA}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: jar.creator } });
  const impSc = impRes.headers.getSetCookie();
  ok(impRes.status === 200 && impSc.some((c) => c.startsWith('lcc_back=') && !c.startsWith('lcc_back=;')), 'creator can open an account (session + return cookie set)');
  const impCookie = impSc.map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
  const back = await fetch(BASE + '/api/auth/return-to-creator', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: impCookie } });
  ok(back.status === 200, 'creator can return from the opened account without logging in again');
  const meImp = await (await fetch(BASE + '/api/me', { headers: { Cookie: impCookie } })).json();
  ok(meImp.role === 'user' && meImp.imp === true, 'opened session is flagged as creator-impersonation');

  // content + grade scale + syllabus editing
  x = await call('PUT', '/api/creator/profile', { name: 'LOKESH B', role: 'Creator', intro: 'hi', links: { github: 'https://github.com/LOKESH-gits' } }, 'creator');
  ok(x.status === 200 && x.json.creator.links.github.includes('LOKESH-gits'), 'creator edits the public creator page');
  x = await call('PUT', '/api/creator/profile', { photo: 'data:text/html;base64,PHNjcmlwdD4=' }, 'creator');
  ok(x.status === 400, 'creator profile rejects direct photo data and requires secure upload');
  x = await call('PUT', '/api/creator/syllabus', { dept: 'ECE', sem: 1, courses: [{ code: 'ECA101', title: 'Circuit Theory', credits: 4 }, { code: 'ECA102', title: 'Lab', credits: 2 }], printedTotal: 6 }, 'creator');
  ok(x.status === 200 && x.json.syllabus.ECE.sems[1].courses.length === 2 && !x.json.syllabus.ECE.pending, 'creator can still override a semester of any syllabus');
  x = await call('PUT', '/api/creator/syllabus', { dept: 'ECE', sem: 1, reset: true }, 'creator');
  ok(x.status === 200 && x.json.syllabus.ECE.sems[1].courses.length === 9, 'resetting the override restores the built-in ECE semester 1');
  x = await call('PUT', '/api/creator/grades', { scale: { ...DEFAULT_SCALE, D: 4 } }, 'creator');
  ok(x.status === 200, 'creator saves the grade scale');

  // google sheets sync
  await wait(900);
  const sheets = new Set(sheetHits.map((h) => h.data?.sheet).filter(Boolean));
  ok(sheets.has('Accounts') && sheets.has('Records') && sheets.has('PublicLog'), 'account, record and public-log rows were pushed to the (mock) Google Sheet');
  const publicRows = sheetHits.filter((h) => h.data?.sheet === 'PublicLog').map((h) => h.data.row);
  ok(publicRows.every((row) => row[4] === '' && row[5] === ''), 'Google Sheets public analytics omit student names and register numbers');
  const acct = sheetHits.filter((h) => h.data?.sheet === 'Accounts').pop();
  ok(acct && acct.secret === 'sekret' && acct.data.row.length === 13 && !acct.data.row.join('|').includes('passHash') && !acct.data.row.join('|').includes('newpass99') && !acct.data.row.join('|').includes('pass1234'), 'sheet receives account profile data without passwords or password hashes');
  x = await call('POST', '/api/creator/sheets/test', null, 'creator');
  ok(x.status === 200, 'sheet connection test passes');
  x = await call('POST', '/api/creator/sheets/resync', null, 'creator');
  ok(x.status === 200 && /1 accounts/.test(x.json.message), 'full resync sends everything');

  // Profile metadata is synced; photo bytes are accepted only through signed TUS upload.
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADq0/1WX3AAAAAElFTkSuQmCC';
  x = await call('PUT', '/api/me/profile', { bio: 'Third-year IT, love cybersecurity.', profilePublic: true }, 'user');
  ok(x.status === 200 && x.json.user.bio.startsWith('Third-year') && x.json.user.photo === '', 'account holder saves profile description without raw photo data');

  // Public profile visibility is an allow-listed projection; account data stays private.
  x = await call('GET', '/api/profiles');
  const listedProfile = x.json.profiles.find((p) => p.id === uidA);
  ok(x.status === 200 && listedProfile?.bio.startsWith('Third-year') && !('photo' in listedProfile), 'public directory lists only lightweight public profile details');
  ok(listedProfile && !['regNo', 'email', 'phone', 'status', 'username', 'passHash'].some((k) => k in listedProfile), 'public directory omits register number, contact details and account identifiers');
  x = await call('GET', `/api/profiles/${uidA}`);
  ok(x.status === 200 && x.json.profile.name === 'Lokesh Edited' && x.json.profile.photo === '' && !('regNo' in x.json.profile), 'public profile detail excludes private account fields and raw Storage paths');

  // A second account must never see or alter the first account's private records.
  x = await call('POST', '/api/auth/signup', { username: 'other_student', password: 'student123', name: 'Other Student', regNo: '24TH0099', dept: 'CSE', year: 2 }, 'user2');
  const uidB = x.json.user.id;
  ok(x.status === 200 && x.json.user.profilePublic === false, 'second independent account is private in the public directory by default');
  x = await call('GET', '/api/profiles', null, 'user2');
  ok(x.json.profiles.some((p) => p.id === uidA) && !x.json.profiles.some((p) => p.id === uidB), 'account holder can view another opted-in public profile but not a private one');
  x = await call('GET', `/api/profiles/${uidA}`, null, 'user2');
  ok(x.status === 200 && x.json.profile.name === 'Lokesh Edited', 'another account can open a public profile without gaining account access');
  x = await call('GET', '/api/records', null, 'user2');
  ok(x.status === 200 && x.json.records.length === 0, 'second account sees only its own empty records');
  x = await call('DELETE', `/api/records/${rec.json.record.id}`, null, 'user2');
  ok(x.status === 404, "second account cannot delete another account's GPA record");
  x = await call('GET', `/api/creator/users/${uidA}`, null, 'user2');
  ok(x.status === 401, "second account cannot access creator account-management API");

  x = await call('PUT', '/api/me/profile', { profilePublic: false }, 'user');
  ok(x.status === 200, 'account holder can hide their public profile');
  x = await call('GET', '/api/profiles');
  ok(!x.json.profiles.some((p) => p.id === uidA), 'hidden profile is excluded from public directory');
  x = await call('GET', `/api/profiles/${uidA}`);
  ok(x.status === 404, 'hidden profile cannot be opened by direct URL');
  x = await call('PUT', '/api/me/profile', { profilePublic: true }, 'user');
  ok(x.status === 200, 'account holder can make their profile public again');
  x = await call('PUT', '/api/creator/profile', { intro: 'Creator intro text', philosophy: 'Verify every number', why: 'Built to save time' }, 'creator');
  ok(x.status === 200 && x.json.creator.why === 'Built to save time', 'creator saves page text without photo payloads');
  x = await call('GET', '/api/config');
  ok(x.json.creator?.photo === '' && x.json.creator.philosophy === 'Verify every number', 'public creator config exposes no raw Storage path when no photo is set');
  x = await call('PUT', '/api/creator/profile', { intro: 'hacked' });
  ok(x.status === 401, 'visitors cannot edit the creator page');
  await wait(1500);
  const acctRow = sheetHits.filter((h) => h.action === 'upsert' && h.data?.sheet === 'Accounts' && h.data.row[1] === 'lokesh_01').pop();
  ok(acctRow && acctRow.data.row[11] === 'Third-year IT, love cybersecurity.' && acctRow.data.row[12] === '' && !JSON.stringify(acctRow).includes('base64'), 'Accounts row carries metadata only and leaves photo metadata empty');
  const cRows = Object.fromEntries(sheetHits.filter((h) => h.action === 'upsert' && h.data?.sheet === 'Creator').map((h) => [h.data.id, h.data.row[1]]));
  ok(cRows.intro === 'Creator intro text' && cRows.philosophy === 'Verify every number' && cRows.why === 'Built to save time' && !Object.hasOwn(cRows, 'photo'), 'Creator tab receives text metadata only');
  x = await call('PUT', '/api/me/profile', { photo: PNG }, 'user');
  ok(x.status === 400, 'account profile rejects Base64 photo data and requires secure upload');
  ok(!sheetHits.some((h) => h.action === 'photo'), 'Google Sheets sync never queues Drive photo jobs');

  // delete flows
  x = await call('DELETE', `/api/creator/users/${uidA}`, null, 'creator');
  ok(x.status === 200, 'creator deletes an account');
  x = await call('DELETE', `/api/creator/users/${uidB}`, null, 'creator');
  ok(x.status === 200, 'creator can separately delete the second account');
  x = await call('GET', '/api/creator/stats', null, 'creator');
  ok(x.json.accounts === 0 && x.json.records === 0, 'account and its records are gone');

  // path traversal
  const t = await fetch(BASE + '/..%2f..%2fetc%2fpasswd');
  ok(t.status !== 200, 'static path traversal blocked');
  const idx = await fetch(BASE + '/');
  ok(idx.status === 200 && (await idx.text()).includes('LOKI_CGPA'), 'index.html served', '(index.html missing until UI is built)');
} finally {
  // Let the server finish its SIGTERM flush before deleting its temporary DATA_DIR.
  // Removing the directory first races the final atomic db.json write and creates
  // a misleading ENOENT warning even though the assertions have already passed.
  if (srv.exitCode === null) {
    srv.kill('SIGTERM');
    await once(srv, 'exit');
  }
  mock.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
