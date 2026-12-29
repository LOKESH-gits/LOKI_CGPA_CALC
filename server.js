// LOKI_CGPA CALC — zero-dependency Node server (static files + JSON API + Google Sheets sync).
// Run:  npm start      (PORT, DATA_DIR, CREATOR_USERNAME, CREATOR_PASSWORD, SHEETS_WEBHOOK_URL, SHEETS_SECRET)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DEPT_ORDER, YEAR_LABELS, DEFAULT_SCALE } from './public/js/syllabus.js';
import {
  effectiveSyllabus, buildGpa, buildCgpa, gpaFromRows, cgpaFromSemesters, round2, toPercent, GRADES, normCourses, regNoError,
} from './public/js/calc.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT) || 3000;
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''; // legacy env fallback
const USE_SUPABASE = !!(SUPABASE_URL && SUPABASE_SECRET_KEY);

// PRIVATE SUPABASE PROFILE PHOTO STORAGE
const PHOTO_BUCKET = 'profile-photos';
const ACCOUNT_PHOTO_MAX_BYTES = 30 * 1024 * 1024;
const CREATOR_PHOTO_MAX_BYTES = 50 * 1024 * 1024;
const PHOTO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// Generate temporary access URLs for private profile photos.
async function deleteStoredPhoto(objectPath) {
  if (!objectPath) return false;

  const path = String(objectPath);
  const segments = path.split('/');

  if (
    path.startsWith('/') ||
    path.includes('\\') ||
    segments.length !== 2 ||
    segments.some(part => !part || part === '.' || part === '..')
  ) {
    throw new HttpError(400, 'Invalid profile photo path.');
  }

  const encodedPath = segments.map(encodeURIComponent).join('/');
  await storageRequest(
    `/object/${PHOTO_BUCKET}/${encodedPath}`,
    { method: 'DELETE' }
  );

  return true;
}

async function signedPhotoUrl(objectPath, expiresIn = 3600) {
  if (!objectPath) return '';

  const path = String(objectPath);
  const segments = path.split('/');

  if (
    path.startsWith('/') ||
    path.includes('\\') ||
    segments.length !== 2 ||
    segments.some(part => !part || part === '.' || part === '..')
  ) {
    throw new HttpError(400, 'Invalid profile photo path.');
  }

  const encodedPath = segments.map(encodeURIComponent).join('/');
  const result = await storageRequest(
    `/object/sign/${PHOTO_BUCKET}/${encodedPath}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expiresIn: Math.max(60, Math.min(Number(expiresIn) || 3600, 86400))
      })
    }
  );

  if (!result || typeof result.signedURL !== 'string' || !result.signedURL) {
    throw new HttpError(502, 'Supabase did not return a signed photo URL.');
  }

  const signedPath = String(result.signedURL);
  if (/^https?:\/\//i.test(signedPath)) return new URL(signedPath).toString();

  const relativePath = signedPath.replace(/^\/+/, '');
  const storagePath = relativePath.startsWith('storage/v1/')
    ? `/${relativePath}`
    : `/storage/v1/${relativePath}`;

  return new URL(storagePath, `${SUPABASE_URL}/`).toString();
}


function storageAuthHeaders(extra = {}) {
  if (!USE_SUPABASE) throw new HttpError(503, 'Supabase Storage is not configured.');
  const headers = { apikey: SUPABASE_SECRET_KEY, ...extra };
  if (!SUPABASE_SECRET_KEY.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${SUPABASE_SECRET_KEY}`;
  }
  return headers;
}

async function storageRequest(endpoint, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/storage/v1${endpoint}`, {
    ...options,
    headers: storageAuthHeaders(options.headers || {}),
    signal: AbortSignal.timeout(25000)
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch {}
  if (!response.ok) {
    console.error('Supabase Storage request failed:', response.status);
    throw new HttpError(502, 'Supabase photo storage request failed.');
  }
  return data;
}

function photoMime(value) {
  const mime = String(value || '').toLowerCase().trim();
  if (!PHOTO_MIME_TYPES.has(mime)) throw bad('Choose a JPEG, PNG or WebP image.');
  return mime;
}

function photoExtension(mime) {
  return mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'webp';
}

function photoObjectPath(ownerId, mime) {
  const safeOwner = String(ownerId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (!safeOwner) throw bad('Invalid photo owner.');
  return `${safeOwner}/${crypto.randomUUID()}.${photoExtension(mime)}`;
}

if (process.env.NODE_ENV === 'production' && !USE_SUPABASE) {
  throw new Error('Production requires SUPABASE_URL and SUPABASE_SECRET_KEY. Refusing to use ephemeral local JSON storage.');
}
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('Production requires a stable SESSION_SECRET environment variable.');
}
if (process.env.NODE_ENV === 'production' && !process.env.CREATOR_PASSWORD) {
  throw new Error('Production requires CREATOR_PASSWORD to bootstrap the creator account securely.');
}
fs.mkdirSync(DATA_DIR, { recursive: true });

const now = () => new Date().toISOString();
const uid = (p = '') => p + crypto.randomBytes(6).toString('hex');

/* ================================================================== DATABASE */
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
  users: [], records: [], log: [], audit: [], outbox: [],
  counters: { public: { gpa: 0, cgpa: 0 }, account: { gpa: 0, cgpa: 0 } },
  creator: { username: '', passHash: '', profile: { ...DEFAULT_PROFILE }, updatedAt: null },
  settings: {
    siteName: 'LOKI_CGPA CALC',
    introLine1: 'Developed by LOKESH B',
    introLine2: 'IT · RGCET · Pondicherry University',
    allowSignups: true,
    logPublic: true,
    syllabusOverrides: {},
    gradeScale: { ...DEFAULT_SCALE },
    sheets: { url: '', secret: '', lastOk: null, lastError: '', sent: 0 },
  },
});

const DB_FILE = path.join(DATA_DIR, 'db.json');
let db = defaultDb();

async function supabaseRequest(pathname, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
    ...options,
    signal: AbortSignal.timeout(20000),
    headers: {
      apikey: SUPABASE_SECRET_KEY,
      // Current sb_secret_* API keys are opaque keys, not JWTs: send them only
      // through apikey. Keep Bearer auth only for legacy JWT service_role keys.
      ...(!SUPABASE_SECRET_KEY.startsWith('sb_secret_') ? { Authorization: `Bearer ${SUPABASE_SECRET_KEY}` } : {}),
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Supabase ${response.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}

async function loadDb() {
  if (USE_SUPABASE) {
    const rows = await supabaseRequest('loki_app_state?select=payload&id=eq.main');
    if (rows?.length && rows[0]?.payload) {
      const loaded = rows[0].payload;
      const d = defaultDb();
      db = { ...d, ...loaded, counters: { ...d.counters, ...loaded.counters }, creator: { ...d.creator, ...loaded.creator }, settings: { ...d.settings, ...loaded.settings } };
      db.creator.profile = { ...DEFAULT_PROFILE, ...loaded.creator?.profile, links: { ...DEFAULT_PROFILE.links, ...loaded.creator?.profile?.links } };
      db.settings.sheets = { ...d.settings.sheets, ...loaded.settings?.sheets };
    }
  } else {
    try {
      const loaded = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      const d = defaultDb();
      db = { ...d, ...loaded, counters: { ...d.counters, ...loaded.counters }, creator: { ...d.creator, ...loaded.creator }, settings: { ...d.settings, ...loaded.settings } };
      db.creator.profile = { ...DEFAULT_PROFILE, ...loaded.creator?.profile, links: { ...DEFAULT_PROFILE.links, ...loaded.creator?.profile?.links } };
      db.settings.sheets = { ...d.settings.sheets, ...loaded.settings?.sheets };
    } catch { /* first local run */ }
  }
  // Public analytics must never retain or export student identifiers.
  db.log = (db.log || []).map((entry) => ({ ...entry, name: '', regNo: '', userId: '' }));
}

let saveTimer = null;
let writeChain = Promise.resolve();
let dbRevision = 0;
let persistedRevision = 0;
async function flushStore() {
  const snapshotRevision = dbRevision;
  const snapshot = JSON.stringify(db);
  if (USE_SUPABASE) {
    await supabaseRequest('loki_app_state?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 'main', payload: JSON.parse(snapshot), updated_at: now() }),
    });
  } else {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, snapshot);
    fs.renameSync(tmp, DB_FILE);
  }
  if (dbRevision === snapshotRevision) persistedRevision = snapshotRevision;
}
async function persistPending() {
  clearTimeout(saveTimer);
  while (persistedRevision < dbRevision) {
    writeChain = writeChain.catch(() => {}).then(() => flushStore());
    await writeChain;
  }
}
const save = () => {
  dbRevision++;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    writeChain = writeChain.then(() => flushStore()).catch((e) => console.error('database save failed:', e.message));
  }, 200);
};
await loadDb();
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => {
  clearTimeout(saveTimer);
  try { await writeChain; await flushStore(); } catch (e) { console.error('final database flush failed:', e.message); }
  process.exit(0);
});

/* ===================================================================== CRYPTO */
const SECRET = (() => {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const f = path.join(DATA_DIR, 'secret.key');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch {
    const s = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(f, s, { mode: 0o600 });
    return s;
  }
})();
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  `s1$${salt}$${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
function checkPw(pw, stored) {
  try {
    const [v, salt, h] = String(stored).split('$');
    if (v !== 's1') return false;
    const a = crypto.scryptSync(pw, salt, 32);
    const b = Buffer.from(h, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}
function sign(payload, ttlSec) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + ttlSec * 1000 })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}
function verify(tok) {
  if (!tok || typeof tok !== 'string') return null;
  const [body, sig] = tok.split('.');
  if (!body || !sig) return null;
  const exp = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(exp);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

/* ======================================================== CREATOR BOOTSTRAP */
if (!db.creator.passHash || process.env.RESET_CREATOR === '1') {
  const username = (process.env.CREATOR_USERNAME || db.creator.username || 'lokesh').toLowerCase();
  const generated = !process.env.CREATOR_PASSWORD;
  const password = process.env.CREATOR_PASSWORD || crypto.randomBytes(9).toString('base64url');
  db.creator.username = username;
  db.creator.passHash = hashPw(password);
  await flushStore();
  if (generated) {
    console.log('\n  ┌───────────────────────────────────────────────┐');
    console.log('  │  CREATOR LOGIN (shown once — save it now)       │');
    console.log(`  │  username: ${username.padEnd(35)}│`);
    console.log(`  │  password: ${password.padEnd(35)}│`);
    console.log('  └───────────────────────────────────────────────┘\n');
  } else console.log(`  Creator account ready: ${username} (password from CREATOR_PASSWORD)`);
}

/* ======================================================================= UTIL */
class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const bad = (msg, extra) => new HttpError(400, msg, extra);
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const publicUser = (u) => u && ({
  id: u.id, username: u.username, name: u.name, regNo: u.regNo, dept: u.dept, year: u.year, email: u.email || '',
  phone: u.phone || '', bio: u.bio || '', photo: '', profilePublic: u.profilePublic === true, status: u.status || 'active', createdAt: u.createdAt, updatedAt: u.updatedAt,
});
// Public directory data is deliberately allow-listed. Never return register numbers,
// email, phone, account status, password hashes, saved records or internal audit data.
const directoryProfile = (u) => ({ id: u.id, name: u.name, dept: u.dept, year: u.year, bio: u.bio || '' });
const publicCreator = () => ({ ...db.creator.profile });
const audit = (action, detail = '') => { db.audit.unshift({ id: uid('a'), ts: now(), action, detail: str(detail, 200) }); db.audit.length = Math.min(db.audit.length, 500); save(); };

const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const t = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < t) { buckets.set(key, { n: 1, reset: t + windowMs }); return; }
  if (++b.n > max) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
}
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (b.reset < t) buckets.delete(k); }, 60000).unref();

const ctxCalc = () => ({ syllabus: effectiveSyllabus(db.settings.syllabusOverrides), scale: db.settings.gradeScale });

function cleanProfileFields(b, { requireAll = false } = {}) {
  const out = {};
  const has = (k) => b[k] !== undefined;
  if (requireAll || has('name')) {
    out.name = str(b.name, 60).replace(/\s+/g, ' ');
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,59}$/u.test(out.name)) throw bad('Enter your full name (letters only).');
  }
  if (requireAll || has('regNo')) {
    out.regNo = str(b.regNo, 20).toUpperCase().replace(/\s+/g, '');
    const rerr = regNoError(out.regNo);
    if (rerr) throw bad(rerr + '.');
  }
  if (requireAll || has('dept')) {
    out.dept = str(b.dept, 8);
    if (!DEPT_ORDER.includes(out.dept)) throw bad('Choose a department.');
  }
  if (requireAll || has('year')) {
    out.year = Number(b.year);
    if (!(out.year >= 1 && out.year <= 4)) throw bad('Choose a year.');
  }
  if (has('email')) {
    out.email = str(b.email, 80);
    if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw bad('Enter a valid email address.');
  }
  if (has('phone')) {
    out.phone = str(b.phone, 16);
    if (out.phone && !/^[+0-9 ()-]{6,16}$/.test(out.phone)) throw bad('Enter a valid phone number.');
  }
  if (has('bio')) out.bio = str(b.bio, 200);
  if (has('profilePublic')) out.profilePublic = b.profilePublic === true;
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
const usernameTaken = (u, exceptId) =>
  db.users.some((x) => x.username === u && x.id !== exceptId) || db.creator.username === u;

/* ============================================================== GOOGLE SHEETS */
const YEAR = (n) => YEAR_LABELS[n - 1] || String(n);
// Google Sheets receives metadata only. Private photo bytes and Storage paths stay in the app database.
const rowUser = (u) => [u.id, u.username, u.name, u.regNo, u.dept, YEAR(u.year), u.email || '', u.phone || '', u.status || 'active', u.createdAt, u.updatedAt, u.bio || '', ''];
const CREATOR_KEYS = ['username', 'name', 'role', 'intro', 'philosophy', 'why', 'github', 'linkedin', 'email'];
const creatorValue = (k) => {
  const p = db.creator.profile;
  if (k === 'username') return db.creator.username || '';
  if (['github', 'linkedin', 'email'].includes(k)) return p.links?.[k] || '';
  return p[k] || '';
};
const rowCreator = (k) => [k, creatorValue(k), db.creator.updatedAt || now()];
const rowRecord = (r) => {
  const u = db.users.find((x) => x.id === r.userId);
  return [r.id, r.userId, u?.username || '', r.type.toUpperCase(), r.name, r.regNo, r.dept, YEAR(r.year), r.type === 'gpa' ? `Semester ${r.semester}` : 'All entered', r.credits, r.points, r.value, r.type === 'cgpa' ? r.percent : '', r.createdAt, JSON.stringify(r.type === 'gpa' ? r.rows.map((x) => [x.code, x.title, x.credits, x.grade]) : r.semRows.map((x) => [x.sem, x.gpa, x.credits]))];
};
const rowLog = (l) => [l.id, l.ts, l.source, l.type.toUpperCase(), l.name, l.regNo, l.dept, YEAR(l.year), l.semester || 'All entered', l.credits, l.value];
const SHEET_HEADERS = {
  Accounts: ['id', 'username', 'name', 'registerNo', 'department', 'year', 'email', 'phone', 'status', 'createdAt', 'updatedAt', 'bio', 'photoMetadata'],
  Records: ['id', 'userId', 'username', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'gradePoints', 'result', 'percent', 'savedAt', 'details'],
  PublicLog: ['id', 'time', 'source', 'type', 'name', 'registerNo', 'department', 'year', 'semester', 'credits', 'result'],
  Creator: ['key', 'value', 'updatedAt'],
};
const sheetsCfg = () => ({
  url: process.env.SHEETS_WEBHOOK_URL || db.settings.sheets.url || '',
  secret: process.env.SHEETS_SECRET || db.settings.sheets.secret || '',
});
function enqueue(action, data) {
  if (!sheetsCfg().url) return;
  db.outbox.push({ id: uid('o'), action, data, tries: 0 });
  if (db.outbox.length > 5000) db.outbox.splice(0, db.outbox.length - 5000);
  save();
  pump();
}
async function postSheet(action, data) {
  const { url, secret } = sheetsCfg();
  const res = await fetch(url, {
    method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret, action, data }),
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { throw new Error(`Sheet script returned ${res.status} (not JSON). Check the Web App URL and that access is "Anyone".`); }
  if (!json.ok) throw new Error(json.error || 'Sheet script error');
  return json;
}
let pumping = false, retryTimer = null;
async function pump() {
  if (pumping || !sheetsCfg().url) return;
  pumping = true;
  try {
    while (db.outbox.length) {
      const job = db.outbox[0];
      if (job.action === 'photo') { db.outbox.shift(); save(); continue; } // discard legacy Drive-photo jobs from pre-migration backups
      try {
        await postSheet(job.action, job.data);
        db.outbox.shift();
        Object.assign(db.settings.sheets, { lastOk: now(), lastError: '', sent: (db.settings.sheets.sent || 0) + 1 });
        save();
      } catch (e) {
        job.tries = (job.tries || 0) + 1;
        db.settings.sheets.lastError = String(e.message || e).slice(0, 300);
        if (job.tries >= 6) db.outbox.shift();
        save();
        clearTimeout(retryTimer);
        retryTimer = setTimeout(pump, Math.min(300000, 15000 * 2 ** job.tries));
        retryTimer.unref?.();
        break;
      }
    }
  } finally { pumping = false; }
}
const sheetUpsertUser = (u) => enqueue('upsert', { sheet: 'Accounts', id: u.id, row: rowUser(u) });
const sheetSyncCreator = () => {
  for (const k of CREATOR_KEYS) enqueue('upsert', { sheet: 'Creator', id: k, row: rowCreator(k) });
};
const sheetUpsertRecord = (r) => enqueue('upsert', { sheet: 'Records', id: r.id, row: rowRecord(r) });
setTimeout(pump, 3000).unref?.();

/* ===================================================================== ROUTER */
const routes = [];
const route = (method, pattern, auth, fn) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, auth, fn });
};

function getSession(req) {
  const t = verify(parseCookies(req).lcc_session);
  if (!t) return null;
  if (t.r === 'creator') return { role: 'creator' };
  const u = db.users.find((x) => x.id === t.id);
  if (!u || u.status === 'blocked' || u.status === 'deleted') return null;
  return { role: 'user', user: u, imp: !!t.imp };
}
function parseCookies(req) {
  const o = {};
  for (const p of (req.headers.cookie || '').split(';')) {
    const i = p.indexOf('=');
    if (i > 0) try { o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch {}
  }
  return o;
}
function setCookie(req, res, name, val, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted;
  const c = `${name}=${encodeURIComponent(val)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], c));
}
const startSession = (req, res, payload, ttl) => setCookie(req, res, 'lcc_session', sign(payload, ttl), ttl);
const endSession = (req, res) => { setCookie(req, res, 'lcc_session', '', 0); setCookie(req, res, 'lcc_back', '', 0); };

function readBody(req, limit = 2_500_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Request too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(bad('Invalid JSON body.')); }
    });
    req.on('error', reject);
  });
}
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

function sameOriginOk(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    const allowed = [req.headers.host, req.headers['x-forwarded-host'], ...(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/^https?:\/\//, ''))];
    return allowed.includes(host);
  } catch { return false; }
}

/* ================================================================ API: public */
route('GET', '/api/config', 'public', async () => ({
  site: { name: db.settings.siteName, introLine1: db.settings.introLine1, introLine2: db.settings.introLine2, allowSignups: db.settings.allowSignups },
  gradeScale: db.settings.gradeScale,
  syllabus: effectiveSyllabus(db.settings.syllabusOverrides),
  depts: DEPT_ORDER, years: YEAR_LABELS,
  creator: { ...publicCreator(), photo: await signedPhotoUrl(db.creator.profile.photo || '').catch(() => '') },
  counts: { calculations: db.counters.public.gpa + db.counters.public.cgpa + db.counters.account.gpa + db.counters.account.cgpa },
}));

route('GET', '/api/me', 'public', ({ session }) => {
  if (!session) return { role: null };
  if (session.role === 'creator') return { role: 'creator', creator: { username: db.creator.username } };
  return { role: 'user', imp: session.imp, user: publicUser(session.user) };
});

// Public profile directory: only the explicitly approved, non-sensitive fields leave the server.
route('GET', '/api/profiles', 'public', () => ({
  profiles: db.users
    .filter((u) => u.status === 'active' && u.profilePublic === true)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    .slice(0, 40)
    .map(directoryProfile),
}));
route('GET', '/api/profiles/:id', 'public', async ({ params }) => {
  const u = db.users.find((x) => x.id === params.id && x.status === 'active' && x.profilePublic !== false);
  if (!u) throw new HttpError(404, 'This public profile is unavailable.');
  return { profile: { ...directoryProfile(u), photo: await signedPhotoUrl(u.photo || '').catch(() => '') } };
});

route('POST', '/api/auth/signup', 'public', async ({ req, res, body }) => {
  if (!db.settings.allowSignups) throw new HttpError(403, 'New accounts are switched off right now.');
  rateLimit('signup:' + clientIp(req), 10, 3600_000);
  const username = cleanUsername(body.username);
  const password = cleanPassword(body.password);
  const f = cleanProfileFields(body, { requireAll: true });
  if (usernameTaken(username)) throw new HttpError(409, 'That username is taken. Try another.');
  const t = now();
  const user = { id: uid('u'), username, passHash: hashPw(password), ...f, email: str(body.email, 80), phone: '', bio: '', photo: '', profilePublic: false, status: 'active', createdAt: t, updatedAt: t };
  if (user.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) throw bad('Enter a valid email address.');
  db.users.push(user);
  save(); sheetUpsertUser(user);
  startSession(req, res, { r: 'user', id: user.id }, 7 * 86400);
  return { user: publicUser(user) };
});

route('POST', '/api/auth/login', 'public', async ({ req, res, body }) => {
  const username = str(body.username, 24).toLowerCase();
  rateLimit(`login:${clientIp(req)}:${username}`, 8, 600_000);
  const password = String(body.password ?? '');
  const fail = () => new HttpError(401, 'Invalid username or password.');
  if (body.role === 'creator') {
    if (username !== db.creator.username || !checkPw(password, db.creator.passHash)) throw fail();
    startSession(req, res, { r: 'creator' }, 12 * 3600);
    audit('creator login', clientIp(req));
    return { role: 'creator' };
  }
  const user = db.users.find((u) => u.username === username);
  if (!user || user.status === 'deleted' || !checkPw(password, user.passHash)) throw fail();
  if (user.status === 'blocked') throw new HttpError(403, 'This account has been disabled. Contact the creator.');
  startSession(req, res, { r: 'user', id: user.id }, 7 * 86400);
  return { role: 'user', user: publicUser(user) };
});

route('POST', '/api/auth/logout', 'public', ({ req, res }) => { endSession(req, res); return { ok: true }; });

/** Public + account calculation log (the server re-computes, so stats can't be spoofed with fake results). */
route('POST', '/api/log', 'public', ({ req, body, session }) => {
  rateLimit('log:' + clientIp(req), 120, 3600_000);
  const ctx = ctxCalc();
  const r = body.type === 'cgpa' ? buildCgpa(ctx, body) : buildGpa(ctx, body);
  if (!r.ok) throw bad('Could not verify the calculation.', { errors: r.errors });
  const rec = r.record;
  const source = session?.role === 'creator' ? 'creator' : session?.role === 'user' ? 'account' : 'public';
  if (source !== 'creator') db.counters[source][rec.type]++;
  if (db.settings.logPublic && source !== 'creator') {
    const entry = { id: uid('l'), ts: now(), source, userId: '', type: rec.type, name: '', regNo: '', dept: rec.dept, year: rec.year, semester: rec.type === 'gpa' ? rec.semester : 0, credits: rec.credits, value: rec.value };
    db.log.unshift(entry);
    if (db.log.length > 5000) db.log.length = 5000;
    enqueue('upsert', { sheet: 'PublicLog', id: entry.id, row: rowLog(entry) });
  }
  save();
  return { ok: true, value: rec.value, credits: rec.credits };
});

/* ============================================================ API: account holder */
route('PUT', '/api/me/profile', 'user', ({ body, session }) => {
  const u = session.user;
  if (Object.prototype.hasOwnProperty.call(body, 'photo')) throw bad('Use the secure profile photo upload instead.');
  Object.assign(u, cleanProfileFields(body), { updatedAt: now() });
  save(); sheetUpsertUser(u);
  return { user: publicUser(u) };
});
route('PUT', '/api/me/password', 'user', ({ body, session }) => {
  const u = session.user;
  if (!session.imp && !checkPw(String(body.current ?? ''), u.passHash)) throw new HttpError(403, 'Current password is incorrect.');
  u.passHash = hashPw(cleanPassword(body.password));
  u.updatedAt = now();
  save(); sheetUpsertUser(u);
  return { ok: true };
});
route('DELETE', '/api/me', 'user', ({ req, res, body, session }) => {
  const u = session.user;
  if (!session.imp && !checkPw(String(body.password ?? ''), u.passHash)) throw new HttpError(403, 'Password is incorrect.');
  const oldPhoto = u.photo || '';
  removeUser(u.id);
  if (oldPhoto) deleteStoredPhoto(oldPhoto).catch((e) => console.error('Could not delete account photo:', e.message));
  endSession(req, res);
  return { ok: true };
});
function removeUser(id) {
  const u = db.users.find((x) => x.id === id);
  if (!u) return;
  db.records = db.records.filter((r) => r.userId !== id);
  db.users = db.users.filter((x) => x.id !== id);
  save();
  enqueue('upsert', { sheet: 'Accounts', id, row: [id, u.username, '', u.name, u.regNo, u.dept, YEAR(u.year), '', '', 'deleted', u.createdAt, now(), '', ''] });
}

route('GET', '/api/records', 'user', ({ session }) => ({
  records: db.records.filter((r) => r.userId === session.user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
}));
route('POST', '/api/records', 'user', ({ body, session }) => {
  const mine = db.records.filter((r) => r.userId === session.user.id);
  if (mine.length >= 300) throw bad('You have reached the 300 saved calculations limit. Delete some first.');
  const ctx = ctxCalc();
  const r = body.type === 'cgpa' ? buildCgpa(ctx, body) : buildGpa(ctx, body);
  if (!r.ok) throw bad('Could not verify the calculation.', { errors: r.errors });
  const t = now();
  const rec = { id: uid('r'), userId: session.user.id, ...r.record, createdAt: t, updatedAt: t };
  db.records.push(rec);
  save(); sheetUpsertRecord(rec);
  return { record: rec };
});
route('DELETE', '/api/records/:id', 'user', ({ params, session }) => {
  const rec = db.records.find((r) => r.id === params.id && r.userId === session.user.id);
  if (!rec) throw new HttpError(404, 'Record not found.');
  db.records = db.records.filter((r) => r !== rec);
  save(); enqueue('delete', { sheet: 'Records', id: rec.id });
  return { ok: true };
});

/* ================================================================ API: creator */
route('GET', '/api/creator/stats', 'creator', () => {
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push({ day: d, public: 0, account: 0 });
  }
  const byDept = {}; const byType = { gpa: 0, cgpa: 0 };
  for (const l of db.log) {
    const slot = days.find((d) => d.day === l.ts.slice(0, 10));
    if (slot) slot[l.source === 'public' ? 'public' : 'account']++;
    byDept[l.dept] = (byDept[l.dept] || 0) + 1;
    byType[l.type]++;
  }
  const today = new Date().toISOString().slice(0, 10);
  return {
    accounts: db.users.length,
    blocked: db.users.filter((u) => u.status === 'blocked').length,
    records: db.records.length,
    counters: db.counters,
    logKept: db.log.length,
    today: db.log.filter((l) => l.ts.startsWith(today)).length,
    days, byDept, byType,
    recent: db.log.slice(0, 12),
    sheets: sheetsStatus(),
  };
});
function sheetsStatus() {
  const c = sheetsCfg();
  return { configured: !!c.url, viaEnv: !!process.env.SHEETS_WEBHOOK_URL, hasSecret: !!c.secret, lastOk: db.settings.sheets.lastOk, lastError: db.settings.sheets.lastError, sent: db.settings.sheets.sent || 0, pending: db.outbox.length, urlHint: c.url ? c.url.slice(0, 38) + '…' : '' };
}

route('GET', '/api/creator/users', 'creator', () => ({
  users: db.users.map((u) => ({ ...publicUser(u), records: db.records.filter((r) => r.userId === u.id).length })),
}));
route('GET', '/api/creator/users/:id', 'creator', ({ params }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new HttpError(404, 'Account not found.');
  return { user: publicUser(u), records: db.records.filter((r) => r.userId === u.id) };
});
route('PUT', '/api/creator/users/:id', 'creator', ({ params, body }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new HttpError(404, 'Account not found.');
  const f = cleanProfileFields(body);
  if (body.username !== undefined) {
    const nu = cleanUsername(body.username);
    if (usernameTaken(nu, u.id)) throw new HttpError(409, 'That username is taken.');
    f.username = nu;
  }
  if (body.status !== undefined) {
    if (!['active', 'blocked'].includes(body.status)) throw bad('Invalid status.');
    f.status = body.status;
  }
  Object.assign(u, f, { updatedAt: now() });
  if (Object.prototype.hasOwnProperty.call(body, 'photo')) throw bad('Creator cannot set account photo data.');
  save(); sheetUpsertUser(u); audit('edit account', u.username);
  return { user: publicUser(u) };
});
route('PUT', '/api/creator/users/:id/password', 'creator', ({ params, body }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new HttpError(404, 'Account not found.');
  u.passHash = hashPw(cleanPassword(body.password));
  u.updatedAt = now();
  save(); sheetUpsertUser(u); audit('reset password', u.username);
  return { ok: true };
});
route('DELETE', '/api/creator/users/:id', 'creator', ({ params }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new HttpError(404, 'Account not found.');
  const oldPhoto = u.photo || '';
  removeUser(u.id);
  if (oldPhoto) deleteStoredPhoto(oldPhoto).catch((e) => console.error('Could not delete account photo:', e.message));
  audit('delete account', u.username);
  return { ok: true };
});
route('POST', '/api/creator/impersonate/:id', 'creator', ({ req, res, params }) => {
  const u = db.users.find((x) => x.id === params.id);
  if (!u) throw new HttpError(404, 'Account not found.');
  setCookie(req, res, 'lcc_back', sign({ r: 'creator' }, 4 * 3600), 4 * 3600);
  startSession(req, res, { r: 'user', id: u.id, imp: true }, 4 * 3600);
  audit('opened account', u.username);
  return { user: publicUser(u) };
});
route('POST', '/api/auth/return-to-creator', 'public', ({ req, res }) => {
  const back = verify(parseCookies(req).lcc_back);
  if (!back || back.r !== 'creator') throw new HttpError(403, 'Not available.');
  startSession(req, res, { r: 'creator' }, 12 * 3600);
  setCookie(req, res, 'lcc_back', '', 0);
  return { role: 'creator' };
});

route('GET', '/api/creator/log', 'creator', ({ url }) => {
  const q = str(url.searchParams.get('q'), 40).toLowerCase();
  const src = url.searchParams.get('source');
  let list = db.log;
  if (src) list = list.filter((l) => l.source === src);
  if (q) list = list.filter((l) => `${l.name} ${l.regNo} ${l.dept}`.toLowerCase().includes(q));
  return { log: list.slice(0, 300), total: list.length };
});
route('DELETE', '/api/creator/log/:id', 'creator', ({ params }) => {
  db.log = db.log.filter((l) => l.id !== params.id);
  save(); enqueue('delete', { sheet: 'PublicLog', id: params.id });
  return { ok: true };
});
route('GET', '/api/creator/records', 'creator', () => ({
  records: db.records.map((r) => ({ ...r, username: db.users.find((u) => u.id === r.userId)?.username || '' })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 400),
}));
route('PUT', '/api/creator/records/:id', 'creator', ({ params, body }) => {
  const rec = db.records.find((r) => r.id === params.id);
  if (!rec) throw new HttpError(404, 'Record not found.');
  if (rec.type === 'gpa') {
    if (!Array.isArray(body.grades) || body.grades.length !== rec.rows.length) throw bad('Send one grade per subject.');
    const rows = rec.rows.map((r, i) => ({ ...r, grade: str(body.grades[i], 3) }));
    const bad_ = rows.find((r) => r.grade && !GRADES.includes(r.grade));
    if (bad_) throw bad('Unknown grade.');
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
  rec.updatedAt = now();
  save(); sheetUpsertRecord(rec); audit('edit record', rec.id);
  return { record: rec };
});
route('DELETE', '/api/creator/records/:id', 'creator', ({ params }) => {
  const rec = db.records.find((r) => r.id === params.id);
  if (!rec) throw new HttpError(404, 'Record not found.');
  db.records = db.records.filter((r) => r !== rec);
  save(); enqueue('delete', { sheet: 'Records', id: rec.id }); audit('delete record', rec.id);
  return { ok: true };
});

route('PUT', '/api/creator/profile', 'creator', async ({ body }) => {
  if (Object.prototype.hasOwnProperty.call(body, 'photo')) throw bad('Use the secure creator photo upload instead.');
  const p = db.creator.profile;
  const fields = { name: 60, role: 90, intro: 500, philosophy: 500, why: 700 };
  for (const [k, max] of Object.entries(fields)) if (body[k] !== undefined) p[k] = str(body[k], max);
  if (!p.name) throw bad('Name cannot be empty.');
  if (body.links) for (const k of ['github', 'linkedin', 'email']) if (body.links[k] !== undefined) p.links[k] = str(body.links[k], 120);
  db.creator.updatedAt = now();
  save(); audit('edit creator page'); sheetSyncCreator();
  return { creator: { ...publicCreator(), photo: await signedPhotoUrl(p.photo || '').catch(() => '') } };
});
route('PUT', '/api/creator/site', 'creator', ({ body }) => {
  const s = db.settings;
  if (body.siteName !== undefined) s.siteName = str(body.siteName, 40) || s.siteName;
  if (body.introLine1 !== undefined) s.introLine1 = str(body.introLine1, 80);
  if (body.introLine2 !== undefined) s.introLine2 = str(body.introLine2, 100);
  if (body.allowSignups !== undefined) s.allowSignups = !!body.allowSignups;
  if (body.logPublic !== undefined) s.logPublic = !!body.logPublic;
  save(); audit('edit site settings');
  return { ok: true };
});
route('PUT', '/api/creator/syllabus', 'creator', ({ body }) => {
  const dept = str(body.dept, 8); const sem = Number(body.sem);
  if (!DEPT_ORDER.includes(dept) || !(sem >= 1 && sem <= 8)) throw bad('Choose a department and semester.');
  const ov = db.settings.syllabusOverrides;
  if (body.reset) { if (ov[dept]) { delete ov[dept][sem]; if (!Object.keys(ov[dept]).length) delete ov[dept]; } }
  else {
    if (!Array.isArray(body.courses) || body.courses.length > 40) throw bad('Send up to 40 courses.');
    const courses = normCourses(body.courses, sem).map(({ code, title, credits, kind }) => ({ code, title, credits, kind }));
    if (courses.some((c) => !c.title)) throw bad('Every course needs a title.');
    const pt = body.printedTotal === '' || body.printedTotal == null ? null : Number(body.printedTotal);
    ov[dept] = ov[dept] || {};
    ov[dept][sem] = { courses, printedTotal: Number.isFinite(pt) ? pt : null };
  }
  save(); audit(body.reset ? 'reset syllabus' : 'edit syllabus', `${dept} sem ${sem}`);
  return { syllabus: effectiveSyllabus(ov) };
});
route('PUT', '/api/creator/grades', 'creator', ({ body }) => {
  const scale = {};
  for (const g of GRADES.filter((x) => x !== 'FR')) {
    const v = Number(body.scale?.[g]);
    if (!(v >= 0 && v <= 10)) throw bad(`Grade point for ${g} must be 0–10.`);
    scale[g] = v;
  }
  db.settings.gradeScale = scale;
  save(); audit('edit grade scale');
  return { gradeScale: scale };
});
route('PUT', '/api/creator/password', 'creator', ({ body }) => {
  if (!checkPw(String(body.current ?? ''), db.creator.passHash)) throw new HttpError(403, 'Current password is incorrect.');
  db.creator.passHash = hashPw(cleanPassword(body.password));
  save(); audit('creator password changed');
  return { ok: true };
});
route('GET', '/api/creator/audit', 'creator', () => ({ audit: db.audit.slice(0, 100) }));

route('GET', '/api/creator/sheets', 'creator', () => ({ status: sheetsStatus(), headers: SHEET_HEADERS }));
route('PUT', '/api/creator/sheets', 'creator', ({ body }) => {
  const s = db.settings.sheets;
  if (body.url !== undefined) {
    const u = str(body.url, 300);
    if (u && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)) throw bad('Paste the Web App URL ending in /exec (https://script.google.com/macros/s/…/exec).');
    s.url = u;
  }
  if (body.secret) s.secret = str(body.secret, 80);
  save(); audit('edit sheet connection');
  pump();
  return { status: sheetsStatus() };
});
route('POST', '/api/creator/sheets/test', 'creator', async () => {
  if (!sheetsCfg().url) throw bad('Save the Web App URL first.');
  try {
    const r = await postSheet('ping', { headers: SHEET_HEADERS });
    Object.assign(db.settings.sheets, { lastOk: now(), lastError: '' }); save();
    return { ok: true, message: r.message || 'Connected. The Accounts, Records, PublicLog and Creator tabs are ready.' };
  } catch (e) {
    db.settings.sheets.lastError = e.message; save();
    throw new HttpError(502, e.message);
  }
});
route('POST', '/api/creator/sheets/resync', 'creator', async () => {
  if (!sheetsCfg().url) throw bad('Save the Web App URL first.');
  db.outbox.length = 0;
  try {
    await postSheet('bulk', { sheet: 'Accounts', rows: db.users.map((u) => rowUser(u, true)) });
    await postSheet('bulk', { sheet: 'Creator', rows: CREATOR_KEYS.map((k) => rowCreator(k, true)) });
    await postSheet('bulk', { sheet: 'Records', rows: db.records.map(rowRecord) });
    await postSheet('bulk', { sheet: 'PublicLog', rows: db.log.slice().reverse().map(rowLog) });
    Object.assign(db.settings.sheets, { lastOk: now(), lastError: '' }); save(); audit('full sheet resync');
    return { ok: true, message: `Sent ${db.users.length} accounts, the creator page, ${db.records.length} records and ${db.log.length} log entries. Photos remain in private Supabase Storage.` };
  } catch (e) {
    db.settings.sheets.lastError = e.message; save();
    throw new HttpError(502, e.message);
  }
});
route('GET', '/api/creator/apps-script', 'creator', () => ({ code: fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8') }));


// CREATOR PAGE PHOTO UPLOAD — creator-only ticket and verified completion.
route('POST', '/api/storage/creator-upload', 'creator', async ({ body }) => {
  const mime = photoMime(body.contentType);
  const size = Number(body.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > CREATOR_PHOTO_MAX_BYTES) throw bad('Photo must be between 1 byte and 50 MB.');
  const objectPath = photoObjectPath('creator', mime);
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  const result = await storageRequest(`/object/upload/sign/${PHOTO_BUCKET}/${encodedPath}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ upsert: false })
  });
  if (!result || typeof result.token !== 'string' || !result.token) throw new HttpError(502, 'Could not create a secure creator photo upload.');
  const supabaseUrl = new URL(SUPABASE_URL);
  const storageHost = supabaseUrl.hostname.endsWith('.supabase.co') ? supabaseUrl.hostname.replace(/\.supabase\.co$/, '.storage.supabase.co') : supabaseUrl.host;
  return { upload: { endpoint: `${supabaseUrl.protocol}//${storageHost}/storage/v1/upload/resumable/sign`, token: result.token,
    ticket: sign({ r: 'creator-photo-upload', path: objectPath, mime, size }, 2 * 3600), path: objectPath,
    contentType: mime, maxBytes: CREATOR_PHOTO_MAX_BYTES, chunkSize: 6 * 1024 * 1024 } };
});
route('POST', '/api/storage/creator-upload/complete', 'creator', async ({ body }) => {
  const ticket = verify(String(body.ticket || ''));
  const expectedPath = String(ticket?.path || '');
  if (!ticket || ticket.r !== 'creator-photo-upload' || !expectedPath.startsWith('creator/') || expectedPath.includes('..') ||
      !PHOTO_MIME_TYPES.has(ticket.mime) || !Number.isSafeInteger(ticket.size) || ticket.size < 1 || ticket.size > CREATOR_PHOTO_MAX_BYTES)
    throw new HttpError(403, 'Creator photo upload ticket is invalid or expired.');
  const encodedPath = expectedPath.split('/').map(encodeURIComponent).join('/');
  const info = await storageRequest(`/object/info/${PHOTO_BUCKET}/${encodedPath}`, { method: 'GET' });
  const metadata = info?.metadata || {};
  const actualSize = Number(metadata.size ?? info?.size);
  const actualMime = String(metadata.mimetype || metadata.contentType || info?.content_type || info?.contentType || '').toLowerCase();
  if (actualSize !== ticket.size || actualMime !== ticket.mime) throw bad('Uploaded creator photo does not match its upload ticket.');
  const oldPhoto = db.creator.profile.photo || '';
  db.creator.profile.photo = expectedPath; db.creator.updatedAt = now();
  save(); audit('update creator photo'); sheetSyncCreator();
  if (oldPhoto && oldPhoto !== expectedPath) deleteStoredPhoto(oldPhoto).catch((e) => console.error('Could not delete replaced creator photo:', e.message));
  return { ok: true, path: expectedPath, photoUrl: await signedPhotoUrl(expectedPath).catch(() => '') };
});
route('DELETE', '/api/storage/creator-photo', 'creator', async () => {
  const oldPhoto = db.creator.profile.photo || ''; db.creator.profile.photo = ''; db.creator.updatedAt = now();
  save(); audit('remove creator photo'); sheetSyncCreator();
  if (oldPhoto) await deleteStoredPhoto(oldPhoto).catch((e) => console.error('Could not delete creator photo:', e.message));
  return { ok: true };
});
route('DELETE', '/api/storage/profile-photo', 'user', async ({ session }) => {
  const oldPhoto = session.user.photo || ''; session.user.photo = ''; session.user.photoMeta = null; session.user.updatedAt = now();
  save(); sheetUpsertUser(session.user);
  if (oldPhoto) await deleteStoredPhoto(oldPhoto).catch((e) => console.error('Could not delete profile photo:', e.message));
  return { ok: true };
});

// ================================================================
// ACCOUNT HOLDER: PRIVATE PROFILE PHOTO UPLOAD TICKET
route('POST', '/api/storage/profile-upload', 'user', async ({ body, session }) => {
  const mime = photoMime(body.contentType);
  const size = Number(body.size);

  if (!Number.isSafeInteger(size) || size < 1 || size > ACCOUNT_PHOTO_MAX_BYTES) {
    throw bad('Photo must be between 1 byte and 30 MB.');
  }

  if (!session?.user?.id) {
    throw new HttpError(401, 'Please log in again.');
  }

  const objectPath = photoObjectPath(session.user.id, mime);
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');

  const result = await storageRequest(
    `/object/upload/sign/${PHOTO_BUCKET}/${encodedPath}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ upsert: false })
    }
  );

  if (!result || typeof result.token !== 'string' || !result.token) {
    console.error('Supabase did not return a signed upload token.');
    throw new HttpError(502, 'Could not create a secure photo upload.');
  }

  const supabaseUrl = new URL(SUPABASE_URL);
  const storageHost = supabaseUrl.hostname.endsWith('.supabase.co')
    ? supabaseUrl.hostname.replace(/\.supabase\.co$/, '.storage.supabase.co')
    : supabaseUrl.host;
  const tusEndpoint = `${supabaseUrl.protocol}//${storageHost}/storage/v1/upload/resumable/sign`;

  return {
    upload: {
      endpoint: tusEndpoint,
      token: result.token,
      ticket: sign({
        r: 'photo-upload',
        id: session.user.id,
        path: objectPath,
        mime,
        size
      }, 2 * 3600),
      path: objectPath,
      contentType: mime,
      maxBytes: ACCOUNT_PHOTO_MAX_BYTES,
      chunkSize: 6 * 1024 * 1024
    }
  };
});


// Verify a completed private profile photo upload before accepting its path.
route('POST', '/api/storage/profile-upload/complete', 'user', async ({ body, session }) => {
  const ticket = verify(String(body.ticket || ''));

  if (!ticket || ticket.r !== 'photo-upload' || ticket.id !== session.user.id) {
    throw new HttpError(403, 'Photo upload ticket is invalid or expired.');
  }

  const expectedPath = String(ticket.path || '');
  const ownerPrefix = `${session.user.id}/`;

  if (
    !expectedPath.startsWith(ownerPrefix) ||
    expectedPath.includes('..') ||
    !PHOTO_MIME_TYPES.has(ticket.mime) ||
    !Number.isSafeInteger(ticket.size) ||
    ticket.size < 1 ||
    ticket.size > ACCOUNT_PHOTO_MAX_BYTES
  ) {
    throw new HttpError(403, 'Photo upload ticket is invalid.');
  }

  const encodedPath = expectedPath.split('/').map(encodeURIComponent).join('/');
  const info = await storageRequest(
    `/object/info/${PHOTO_BUCKET}/${encodedPath}`,
    { method: 'GET' }
  );

  const metadata = info?.metadata || {};
  const actualSize = Number(metadata.size ?? info?.size);
  const actualMime = String(metadata.mimetype || metadata.contentType || info?.content_type || info?.contentType || '').toLowerCase();

  if (actualSize !== ticket.size || actualMime !== ticket.mime) {
    throw new HttpError(400, 'Uploaded photo size or file type does not match its upload ticket.');
  }

  const previousPhoto = session.user.photo || '';

  session.user.photo = expectedPath;
  session.user.photoMeta = {
    contentType: ticket.mime,
    size: actualSize,
    updatedAt: now()
  };
  session.user.updatedAt = now();
  save(); sheetUpsertUser(session.user);

  if (previousPhoto && previousPhoto !== expectedPath) {
    try {
      await deleteStoredPhoto(previousPhoto);
    } catch (error) {
      console.error('Could not delete replaced profile photo:', error.message);
    }
  }

  let photoUrl = '';
  try {
    photoUrl = await signedPhotoUrl(expectedPath);
  } catch (error) {
    console.error('Could not create profile photo URL:', error.message);
  }

  return { ok: true, path: expectedPath, photoUrl };
});

// Return a temporary signed URL for the logged-in account holder's private photo.
route('GET', '/api/me/photo', 'user', async ({ session }) => {
  const photoUrl = await signedPhotoUrl(session.user.photo || '');
  return { photoUrl };
});

/* ================================================================== STATIC + MAIN */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob: https://*.supabase.co; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC_HEADERS });
  res.end(body);
}
function serveStatic(req, res, pathname) {
  if (pathname === '/creator' || pathname === '/creator/') { res.writeHead(302, { Location: '/#/creator' }); return res.end(); }
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep) && file !== PUBLIC) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain', ...SEC_HEADERS }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SEC_HEADERS });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      return serveStatic(req, res, url.pathname);
    }
    if (req.method !== 'GET' && !sameOriginOk(req)) throw new HttpError(403, 'Cross-origin request blocked.');
    const match = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!match) throw new HttpError(404, 'Not found.');
    const m = url.pathname.match(match.re);
    const params = Object.fromEntries(match.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const session = getSession(req);
    if (match.auth === 'user' && session?.role !== 'user') throw new HttpError(401, 'Please log in to your account.');
    if (match.auth === 'creator' && session?.role !== 'creator') throw new HttpError(401, 'Creator login required.');
    const body = req.method === 'GET' || req.method === 'HEAD' ? {} : await readBody(req);
    const out = await match.fn({ req, res, url, params, body, session });
    await persistPending(); // do not acknowledge a mutation until the durable store confirms it
    sendJson(res, 200, out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return sendJson(res, e.status, { error: e.message, ...(e.extra || {}) });
    console.error(e);
    sendJson(res, 500, { error: 'Something went wrong on the server.' });
  }
});

await flushStore();
server.listen(PORT, () => {
  console.log(`\n  LOKI_CGPA CALC  ›  http://localhost:${PORT}`);
  console.log(`  Creator Studio  ›  http://localhost:${PORT}/creator`);
  console.log(`  Google Sheets   ›  ${sheetsCfg().url ? 'connected' : 'not connected (set it up in Creator Studio › Google Sheet)'}\n`);
});
