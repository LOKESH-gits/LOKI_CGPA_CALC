// LOKI_CGPA CALC — browser edition. The same API the Node server exposes, answered locally from the viewer's
// browser storage, so the whole three-role app runs as a single self-contained page.
// Data lives in this browser only (localStorage). The creator can export/restore a backup.
import { DEPT_ORDER, YEAR_LABELS, DEFAULT_SCALE } from './syllabus.js';
import { effectiveSyllabus, buildGpa, buildCgpa, gpaFromRows, cgpaFromSemesters, round2, GRADES, normCourses, regNoError } from './calc.js';

class ApiError extends Error { constructor(status, msg, data) { super(msg); this.status = status; this.data = data; } }
const bad = (msg, data) => new ApiError(400, msg, data);
const now = () => new Date().toISOString();
const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const uid = (p = '') => p + randHex(6);
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

/* ------------------------------------------------------------- storage */
const KEY = 'lcc_artifact_db_v1';
const SKEY = 'lcc_artifact_session_v1';
const mem = {};
export let storageOk = true;
function sget(store, k) {
  if (k in mem) return mem[k];
  try { return store.getItem(k); } catch { storageOk = false; return null; }
}
function sset(store, k, v) {
  try { store.setItem(k, v); delete mem[k]; } catch { mem[k] = v; storageOk = false; }
}
const ls = () => { try { return localStorage; } catch { return { getItem() { throw 0; }, setItem() { throw 0; } }; } };
const ss = () => { try { return sessionStorage; } catch { return { getItem() { throw 0; }, setItem() { throw 0; } }; } };
try { localStorage.setItem('lcc_probe', '1'); localStorage.removeItem('lcc_probe'); } catch { storageOk = false; }

/* ------------------------------------------------------------------ db */
const DEFAULT_PROFILE = {
  name: 'LOKESH B',
  role: 'Creator & Developer · IT Undergraduate',
  intro: "I'm Lokesh B, an IT undergraduate at RGCET, Pondicherry University. I like turning everyday campus problems into tidy, working software.",
  philosophy: 'Every number you rely on should be one you can verify. LOKI_CGPA CALC follows the published grade scale, shows its working, and never hides a credit.',
  why: 'Working out GPA by hand after results is slow and easy to get wrong. I built this so any student can get an exact GPA or CGPA in a minute, keep their history, and see where they stand.',
  photo: '',
  links: { github: '', linkedin: '', email: '' },
};
const defaultDb = () => ({
  v: 1,
  users: [], records: [], log: [], audit: [],
  counters: { public: { gpa: 0, cgpa: 0 }, account: { gpa: 0, cgpa: 0 } },
  creator: { username: '', passHash: '', profile: { ...DEFAULT_PROFILE, links: { ...DEFAULT_PROFILE.links } }, updatedAt: null },
  settings: {
    siteName: 'LOKI_CGPA CALC', introLine1: 'Developed by LOKESH B', introLine2: 'IT · RGCET · Pondicherry University',
    allowSignups: true, logPublic: true, syllabusOverrides: {}, gradeScale: { ...DEFAULT_SCALE },
  },
});
function mergeDb(loaded) {
  const d = defaultDb();
  const out = { ...d, ...loaded, counters: { ...d.counters, ...loaded.counters }, creator: { ...d.creator, ...loaded.creator }, settings: { ...d.settings, ...loaded.settings } };
  out.counters.public = { ...d.counters.public, ...loaded.counters?.public };
  out.counters.account = { ...d.counters.account, ...loaded.counters?.account };
  out.creator.profile = { ...DEFAULT_PROFILE, ...loaded.creator?.profile, links: { ...DEFAULT_PROFILE.links, ...loaded.creator?.profile?.links } };
  for (const k of ['users', 'records', 'log', 'audit']) if (!Array.isArray(out[k])) out[k] = [];
  return out;
}
let db;
try { const raw = sget(ls(), KEY); db = raw ? mergeDb(JSON.parse(raw)) : defaultDb(); } catch { db = defaultDb(); }
const persist = () => sset(ls(), KEY, JSON.stringify(db));
const audit = (action, detail = '') => { db.audit.unshift({ id: uid('a'), ts: now(), action, detail: str(detail, 200) }); db.audit.length = Math.min(db.audit.length, 300); persist(); };

/* ------------------------------------------------------------ passwords */
const enc = new TextEncoder();
async function pbkdf2(pw, saltHex) {
  if (!crypto?.subtle) throw new ApiError(500, 'This browser cannot hash passwords securely, so accounts are unavailable here.');
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 120000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hashPw(pw) { const salt = randHex(16); return `p1$${salt}$${await pbkdf2(pw, salt)}`; }
async function checkPw(pw, stored) {
  try {
    const [v, salt, h] = String(stored).split('$');
    if (v !== 'p1') return false;
    const x = await pbkdf2(pw, salt);
    let diff = x.length ^ h.length;
    for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ (h.charCodeAt(i) || 0);
    return diff === 0;
  } catch (e) { if (e instanceof ApiError) throw e; return false; }
}

/* -------------------------------------------------------------- session */
let sess = null;
try { const raw = sget(ss(), SKEY); if (raw) sess = JSON.parse(raw); } catch { /* none */ }
const setSess = (s) => { sess = s; sset(ss(), SKEY, JSON.stringify(s)); };
function getSession() {
  if (!sess) return null;
  if (sess.role === 'creator') return db.creator.passHash ? { role: 'creator' } : null;
  const u = db.users.find((x) => x.id === sess.id);
  if (!u || u.status === 'blocked') return null;
  return { role: 'user', user: u, imp: !!sess.imp };
}

/* -------------------------------------------------------------- helpers */
const publicUser = (u) => u && ({
  id: u.id, username: u.username, name: u.name, regNo: u.regNo, dept: u.dept, year: u.year, email: u.email || '',
  phone: u.phone || '', bio: u.bio || '', photo: u.photo || '', status: u.status || 'active', createdAt: u.createdAt, updatedAt: u.updatedAt,
});
const attempts = new Map();
function rateLimit(key, max, windowMs) {
  const t = Date.now(); const b = attempts.get(key);
  if (!b || b.reset < t) { attempts.set(key, { n: 1, reset: t + windowMs }); return; }
  if (++b.n > max) throw new ApiError(429, 'Too many attempts. Please wait a few minutes and try again.');
}
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
function cleanPhoto(v, maxBytes = 450000) {
  if (v === '' || v == null) return '';
  if (typeof v !== 'string' || !PHOTO_RE.test(v) || v.length > maxBytes * 1.37) throw bad('Photo must be a JPEG, PNG or WebP image under 450 KB.');
  return v;
}
const ctxCalc = () => ({ syllabus: effectiveSyllabus(db.settings.syllabusOverrides), scale: db.settings.gradeScale });
function cleanProfileFields(b, { requireAll = false } = {}) {
  const out = {}; const has = (k) => b[k] !== undefined;
  if (requireAll || has('name')) {
    out.name = str(b.name, 60).replace(/\s+/g, ' ');
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,59}$/u.test(out.name)) throw bad('Enter your full name (letters only).');
  }
  if (requireAll || has('regNo')) {
    out.regNo = str(b.regNo, 20).toUpperCase().replace(/\s+/g, '');
    const rerr = regNoError(out.regNo);
    if (rerr) throw bad(rerr + '.');
  }
  if (requireAll || has('dept')) { out.dept = str(b.dept, 8); if (!DEPT_ORDER.includes(out.dept)) throw bad('Choose a department.'); }
  if (requireAll || has('year')) { out.year = Number(b.year); if (!(out.year >= 1 && out.year <= 4)) throw bad('Choose a year.'); }
  if (has('email')) { out.email = str(b.email, 80); if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw bad('Enter a valid email address.'); }
  if (has('phone')) { out.phone = str(b.phone, 16); if (out.phone && !/^[+0-9 ()-]{6,16}$/.test(out.phone)) throw bad('Enter a valid phone number.'); }
  if (has('bio')) out.bio = str(b.bio, 200);
  if (has('photo')) out.photo = cleanPhoto(b.photo);
  return out;
}
function cleanUsername(v) {
  const u = str(v, 24).toLowerCase();
  if (!/^[a-z0-9_.]{3,24}$/.test(u)) throw bad('Username must be 3–24 characters: letters, numbers, dot or underscore.');
  return u;
}
function cleanPassword(v) {
  const p = String(v ?? '');
  if (p.length < 8 || p.length > 72) throw bad('Password must be 8–72 characters.');
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) throw bad('Password needs at least one letter and one number.');
  return p;
}
const usernameTaken = (u, exceptId) => db.users.some((x) => x.username === u && x.id !== exceptId) || db.creator.username === u;
function removeUser(id) {
  db.records = db.records.filter((r) => r.userId !== id);
  db.users = db.users.filter((x) => x.id !== id);
  persist();
}

/* ------------------------------------------------------------ export rows */
const YEAR = (n) => YEAR_LABELS[n - 1] || String(n);
export const EXPORT_HEADERS = {
  accounts: ['id', 'username', 'passwordHash', 'name', 'registerNo', 'department', 'year', 'email', 'phone', 'status', 'createdAt', 'updatedAt', 'bio', 'hasPhoto'],
  creator: ['key', 'value'],
  records: ['id', 'userId', 'username', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'gradePoints', 'result', 'percent', 'savedAt', 'details'],
  log: ['id', 'time', 'source', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'result'],
};
const rowUser = (u) => [u.id, u.username, u.passHash, u.name, u.regNo, u.dept, YEAR(u.year), u.email || '', u.phone || '', u.status || 'active', u.createdAt, u.updatedAt, u.bio || '', u.photo ? 'yes' : ''];
const rowRecord = (r) => [r.id, r.userId, db.users.find((x) => x.id === r.userId)?.username || '', r.type.toUpperCase(), r.name, r.regNo, r.dept, YEAR(r.year), r.type === 'gpa' ? `Semester ${r.semester}` : 'All entered', r.credits, r.points, r.value, r.type === 'cgpa' ? r.percent : '',
  r.createdAt, JSON.stringify(r.type === 'gpa' ? r.rows.map((x) => [x.code, x.title, x.credits, x.grade]) : r.semRows.map((x) => [x.sem, x.gpa, x.credits]))];
const rowLog = (l) => [l.id, l.ts, l.source, l.type.toUpperCase(), l.name, l.regNo, l.dept, YEAR(l.year), l.semester || 'All entered', l.credits, l.value];

/* --------------------------------------------------------------- routes */
const routes = [];
const route = (method, pattern, auth, fn) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, auth, fn });
};

route('GET', '/config', 'public', () => ({
  site: { name: db.settings.siteName, introLine1: db.settings.introLine1, introLine2: db.settings.introLine2, allowSignups: db.settings.allowSignups },
  gradeScale: db.settings.gradeScale, syllabus: effectiveSyllabus(db.settings.syllabusOverrides), depts: DEPT_ORDER, years: YEAR_LABELS,
  creator: db.creator.profile, creatorReady: !!db.creator.passHash, persistent: storageOk,
  counts: { calculations: db.counters.public.gpa + db.counters.public.cgpa + db.counters.account.gpa + db.counters.account.cgpa },
}));
route('GET', '/me', 'public', ({ session }) => {
  if (!session) return { role: null };
  if (session.role === 'creator') return { role: 'creator', creator: { username: db.creator.username } };
  return { role: 'user', imp: session.imp, user: publicUser(session.user) };
});

route('POST', '/auth/signup', 'public', async ({ body }) => {
  if (!db.settings.allowSignups) throw new ApiError(403, 'New accounts are switched off right now.');
  rateLimit('signup', 10, 3600_000);
  const username = cleanUsername(body.username); const password = cleanPassword(body.password);
  const f = cleanProfileFields(body, { requireAll: true });
  if (usernameTaken(username)) throw new ApiError(409, 'That username is taken. Try another.');
  const t = now();
  const user = { id: uid('u'), username, passHash: await hashPw(password), ...f, email: str(body.email, 80), phone: '', bio: '', photo: '', status: 'active', createdAt: t, updatedAt: t };
  if (user.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) throw bad('Enter a valid email address.');
  db.users.push(user); persist();
  setSess({ role: 'user', id: user.id });
  return { user: publicUser(user) };
});
route('POST', '/auth/login', 'public', async ({ body }) => {
  const username = str(body.username, 24).toLowerCase();
  rateLimit(`login:${username}`, 8, 600_000);
  const password = String(body.password ?? '');
  const fail = () => new ApiError(401, 'Invalid username or password.');
  if (body.role === 'creator') {
    if (!db.creator.passHash) throw new ApiError(409, 'Creator access has not been set up yet.');
    if (username !== db.creator.username || !(await checkPw(password, db.creator.passHash))) throw fail();
    setSess({ role: 'creator' }); audit('creator login');
    return { role: 'creator' };
  }
  const user = db.users.find((u) => u.username === username);
  if (!user || !(await checkPw(password, user.passHash))) throw fail();
  if (user.status === 'blocked') throw new ApiError(403, 'This account has been disabled. Contact the creator.');
  setSess({ role: 'user', id: user.id });
  return { role: 'user', user: publicUser(user) };
});
route('POST', '/auth/setup-creator', 'public', async ({ body }) => {
  if (db.creator.passHash) throw new ApiError(403, 'Creator access is already set up.');
  const username = cleanUsername(body.username); const password = cleanPassword(body.password);
  db.creator.username = username; db.creator.passHash = await hashPw(password); persist();
  setSess({ role: 'creator' }); audit('creator access created');
  return { role: 'creator' };
});
route('POST', '/auth/logout', 'public', () => { setSess(null); return { ok: true }; });
route('POST', '/auth/return-to-creator', 'public', () => {
  if (!sess?.back) throw new ApiError(403, 'Not available.');
  setSess({ role: 'creator' });
  return { role: 'creator' };
});

route('POST', '/log', 'public', ({ body, session }) => {
  const ctx = ctxCalc();
  const r = body.type === 'cgpa' ? buildCgpa(ctx, body) : buildGpa(ctx, body);
  if (!r.ok) throw bad('Could not verify the calculation.', { errors: r.errors });
  const rec = r.record;
  const source = session?.role === 'creator' ? 'creator' : session?.role === 'user' ? 'account' : 'public';
  if (source !== 'creator') {
    db.counters[source][rec.type]++;
    if (db.settings.logPublic) {
      db.log.unshift({ id: uid('l'), ts: now(), source, userId: session?.user?.id || '', type: rec.type, name: rec.name, regNo: rec.regNo, dept: rec.dept, year: rec.year, semester: rec.type === 'gpa' ? rec.semester : 0, credits: rec.credits, value: rec.value });
      if (db.log.length > 1000) db.log.length = 1000;
    }
  }
  persist();
  return { ok: true, value: rec.value, credits: rec.credits };
});

/* account holder */
route('PUT', '/me/profile', 'user', ({ body, session }) => {
  const u = session.user; Object.assign(u, cleanProfileFields(body), { updatedAt: now() }); persist();
  return { user: publicUser(u) };
});
route('PUT', '/me/password', 'user', async ({ body, session }) => {
  const u = session.user;
  if (!session.imp && !(await checkPw(String(body.current ?? ''), u.passHash))) throw new ApiError(403, 'Current password is incorrect.');
  u.passHash = await hashPw(cleanPassword(body.password)); u.updatedAt = now(); persist();
  return { ok: true };
});
route('DELETE', '/me', 'user', async ({ body, session }) => {
  const u = session.user;
  if (!session.imp && !(await checkPw(String(body.password ?? ''), u.passHash))) throw new ApiError(403, 'Password is incorrect.');
  removeUser(u.id); setSess(null);
  return { ok: true };
});
route('GET', '/records', 'user', ({ session }) => ({ records: db.records.filter((r) => r.userId === session.user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }));
route('POST', '/records', 'user', ({ body, session }) => {
  if (db.records.filter((r) => r.userId === session.user.id).length >= 300) throw bad('You have reached the 300 saved calculations limit. Delete some first.');
  const ctx = ctxCalc();
  const r = body.type === 'cgpa' ? buildCgpa(ctx, body) : buildGpa(ctx, body);
  if (!r.ok) throw bad('Could not verify the calculation.', { errors: r.errors });
  const t = now();
  const rec = { id: uid('r'), userId: session.user.id, ...r.record, createdAt: t, updatedAt: t };
  db.records.push(rec); persist();
  return { record: rec };
});
route('DELETE', '/records/:id', 'user', ({ params, session }) => {
  const rec = db.records.find((r) => r.id === params.id && r.userId === session.user.id);
  if (!rec) throw new ApiError(404, 'Record not found.');
  db.records = db.records.filter((r) => r !== rec); persist();
  return { ok: true };
});

/* creator */
route('GET', '/creator/stats', 'creator', () => {
  const days = [];
  for (let i = 13; i >= 0; i--) days.push({ day: new Date(Date.now() - i * 86400000).toISOString().slice(0, 10), public: 0, account: 0 });
  const byDept = {}; const byType = { gpa: 0, cgpa: 0 };
  for (const l of db.log) {
    const slot = days.find((d) => d.day === l.ts.slice(0, 10));
    if (slot) slot[l.source === 'public' ? 'public' : 'account']++;
    byDept[l.dept] = (byDept[l.dept] || 0) + 1; byType[l.type]++;
  }
  const today = new Date().toISOString().slice(0, 10);
  return { accounts: db.users.length, blocked: db.users.filter((u) => u.status === 'blocked').length, records: db.records.length, counters: db.counters, logKept: db.log.length,
    today: db.log.filter((l) => l.ts.startsWith(today)).length, days, byDept, byType, recent: db.log.slice(0, 12), persistent: storageOk };
});
route('GET', '/creator/users', 'creator', () => ({ users: db.users.map((u) => ({ ...publicUser(u), records: db.records.filter((r) => r.userId === u.id).length })) }));
route('PUT', '/creator/users/:id', 'creator', ({ params, body }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new ApiError(404, 'Account not found.');
  const f = cleanProfileFields(body);
  if (body.username !== undefined) { const nu = cleanUsername(body.username); if (usernameTaken(nu, u.id)) throw new ApiError(409, 'That username is taken.'); f.username = nu; }
  if (body.status !== undefined) { if (!['active', 'blocked'].includes(body.status)) throw bad('Invalid status.'); f.status = body.status; }
  Object.assign(u, f, { updatedAt: now() }); audit('edit account', u.username);
  return { user: publicUser(u) };
});
route('PUT', '/creator/users/:id/password', 'creator', async ({ params, body }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new ApiError(404, 'Account not found.');
  u.passHash = await hashPw(cleanPassword(body.password)); u.updatedAt = now(); audit('reset password', u.username);
  return { ok: true };
});
route('DELETE', '/creator/users/:id', 'creator', ({ params }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new ApiError(404, 'Account not found.');
  removeUser(u.id); audit('delete account', u.username);
  return { ok: true };
});
route('POST', '/creator/impersonate/:id', 'creator', ({ params }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new ApiError(404, 'Account not found.');
  setSess({ role: 'user', id: u.id, imp: true, back: true }); audit('opened account', u.username);
  return { user: publicUser(u) };
});
route('GET', '/creator/log', 'creator', ({ url }) => {
  const q = str(url.searchParams.get('q'), 40).toLowerCase(); const src = url.searchParams.get('source');
  let list = db.log;
  if (src) list = list.filter((l) => l.source === src);
  if (q) list = list.filter((l) => `${l.name} ${l.regNo} ${l.dept}`.toLowerCase().includes(q));
  return { log: list.slice(0, 300), total: list.length };
});
route('DELETE', '/creator/log/:id', 'creator', ({ params }) => { db.log = db.log.filter((l) => l.id !== params.id); persist(); return { ok: true }; });
route('GET', '/creator/records', 'creator', () => ({
  records: db.records.map((r) => ({ ...r, username: db.users.find((u) => u.id === r.userId)?.username || '' })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 400),
}));
route('PUT', '/creator/records/:id', 'creator', ({ params, body }) => {
  const rec = db.records.find((r) => r.id === params.id);
  if (!rec) throw new ApiError(404, 'Record not found.');
  if (rec.type === 'gpa') {
    if (!Array.isArray(body.grades) || body.grades.length !== rec.rows.length) throw bad('Send one grade per subject.');
    const rows = rec.rows.map((r, i) => ({ ...r, grade: str(body.grades[i], 3) }));
    if (rows.some((r) => r.grade && !GRADES.includes(r.grade))) throw bad('Unknown grade.');
    const calc = gpaFromRows(rows, db.settings.gradeScale);
    if (calc.credits <= 0) throw bad('Nothing left to calculate.');
    Object.assign(rec, { rows: calc.rows, credits: calc.credits, points: calc.points, value: calc.value, frCount: calc.frCount, failCount: calc.failCount });
  } else {
    if (!Array.isArray(body.semRows)) throw bad('Send semester rows.');
    const semRows = body.semRows.map((s) => ({ sem: Number(s.sem), gpa: round2(Number(s.gpa)), credits: round2(Number(s.credits)), source: 'manual' }));
    if (!semRows.length || semRows.some((s) => !(s.sem >= 1 && s.sem <= 8) || !(s.gpa >= 0 && s.gpa <= 10) || !(s.credits > 0 && s.credits <= 40))) throw bad('Check the semester values.');
    const c = cgpaFromSemesters(semRows);
    Object.assign(rec, { semRows, credits: c.credits, points: c.points, value: c.value, percent: c.percent });
  }
  rec.updatedAt = now(); audit('edit record', rec.id);
  return { record: rec };
});
route('DELETE', '/creator/records/:id', 'creator', ({ params }) => {
  const rec = db.records.find((r) => r.id === params.id);
  if (!rec) throw new ApiError(404, 'Record not found.');
  db.records = db.records.filter((r) => r !== rec); audit('delete record', rec.id);
  return { ok: true };
});
route('PUT', '/creator/profile', 'creator', ({ body }) => {
  const p = db.creator.profile;
  for (const [k, max] of Object.entries({ name: 60, role: 90, intro: 500, philosophy: 500, why: 700 })) if (body[k] !== undefined) p[k] = str(body[k], max);
  if (!p.name) throw bad('Name cannot be empty.');
  if (body.photo !== undefined) p.photo = cleanPhoto(body.photo, 650000);
  if (body.links) for (const k of ['github', 'linkedin', 'email']) if (body.links[k] !== undefined) p.links[k] = str(body.links[k], 120);
  db.creator.updatedAt = now(); audit('edit creator page');
  return { creator: p };
});
route('PUT', '/creator/site', 'creator', ({ body }) => {
  const s = db.settings;
  if (body.siteName !== undefined) s.siteName = str(body.siteName, 40) || s.siteName;
  if (body.introLine1 !== undefined) s.introLine1 = str(body.introLine1, 80);
  if (body.introLine2 !== undefined) s.introLine2 = str(body.introLine2, 100);
  if (body.allowSignups !== undefined) s.allowSignups = !!body.allowSignups;
  if (body.logPublic !== undefined) s.logPublic = !!body.logPublic;
  audit('edit site settings');
  return { ok: true };
});
route('PUT', '/creator/syllabus', 'creator', ({ body }) => {
  const dept = str(body.dept, 8); const sem = Number(body.sem);
  if (!DEPT_ORDER.includes(dept) || !(sem >= 1 && sem <= 8)) throw bad('Choose a department and semester.');
  const ov = db.settings.syllabusOverrides;
  if (body.reset) { if (ov[dept]) { delete ov[dept][sem]; if (!Object.keys(ov[dept]).length) delete ov[dept]; } }
  else {
    if (!Array.isArray(body.courses) || body.courses.length > 40) throw bad('Send up to 40 courses.');
    const courses = normCourses(body.courses, sem).map(({ code, title, credits, kind }) => ({ code, title, credits, kind }));
    if (courses.some((c) => !c.title)) throw bad('Every course needs a title.');
    const pt = body.printedTotal === '' || body.printedTotal == null ? null : Number(body.printedTotal);
    ov[dept] = ov[dept] || {}; ov[dept][sem] = { courses, printedTotal: Number.isFinite(pt) ? pt : null };
  }
  audit(body.reset ? 'reset syllabus' : 'edit syllabus', `${dept} sem ${sem}`);
  return { syllabus: effectiveSyllabus(ov) };
});
route('PUT', '/creator/grades', 'creator', ({ body }) => {
  const scale = {};
  for (const g of GRADES.filter((x) => x !== 'FR')) {
    const v = Number(body.scale?.[g]);
    if (!(v >= 0 && v <= 10)) throw bad(`Grade point for ${g} must be 0–10.`);
    scale[g] = v;
  }
  db.settings.gradeScale = scale; audit('edit grade scale');
  return { gradeScale: scale };
});
route('PUT', '/creator/password', 'creator', async ({ body }) => {
  if (!(await checkPw(String(body.current ?? ''), db.creator.passHash))) throw new ApiError(403, 'Current password is incorrect.');
  db.creator.passHash = await hashPw(cleanPassword(body.password)); audit('creator password changed');
  return { ok: true };
});
route('GET', '/creator/audit', 'creator', () => ({ audit: db.audit.slice(0, 100) }));

/* backup / export (replaces the live Google Sheet sync of the server edition) */
route('GET', '/creator/export', 'creator', () => ({
  headers: EXPORT_HEADERS,
  creator: [['username', db.creator.username || ''], ...['name', 'role', 'intro', 'philosophy', 'why'].map((k) => [k, db.creator.profile[k] || '']), ...['github', 'linkedin', 'email'].map((k) => [k, db.creator.profile.links?.[k] || '']), ['hasPhoto', db.creator.profile.photo ? 'yes' : '']],
  accounts: db.users.map(rowUser), records: db.records.map(rowRecord), log: db.log.slice().reverse().map(rowLog),
}));
route('GET', '/creator/backup', 'creator', () => ({ db }));
route('POST', '/creator/restore', 'creator', ({ body }) => {
  const b = body.db;
  if (!b || typeof b !== 'object' || b.v !== 1 || !Array.isArray(b.users) || !Array.isArray(b.records) || !b.creator || typeof b.creator !== 'object')
    throw bad('This file is not a LOKI_CGPA CALC backup.');
  db = mergeDb(b); persist(); audit('restore backup');
  return { ok: true, users: db.users.length, records: db.records.length };
});
route('POST', '/creator/wipe', 'creator', () => {
  db.users = []; db.records = []; db.log = [];
  db.counters = { public: { gpa: 0, cgpa: 0 }, account: { gpa: 0, cgpa: 0 } };
  audit('erase accounts and calculations');
  return { ok: true };
});

/* ----------------------------------------------------------------- entry */
export async function localApi(path, { method = 'GET', body } = {}) {
  const url = new URL(path, 'http://x');
  const match = routes.find((r) => r.method === method && r.re.test(url.pathname));
  if (!match) throw new ApiError(404, 'Not found.');
  const m = url.pathname.match(match.re);
  const params = Object.fromEntries(match.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
  const session = getSession();
  if (match.auth === 'user' && session?.role !== 'user') throw new ApiError(401, 'Please log in to your account.');
  if (match.auth === 'creator' && session?.role !== 'creator') throw new ApiError(401, 'Creator login required.');
  const input = body === undefined ? {} : JSON.parse(JSON.stringify(body));
  const out = await match.fn({ params, body: input, session, url });
  return JSON.parse(JSON.stringify(out ?? { ok: true }));
}
