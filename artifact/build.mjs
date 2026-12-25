// Builds the single-file browser edition:  node artifact/build.mjs  →  artifact/dist/loki-cgpa-calc.html
// It reuses the real app modules (public/js), swaps in the local data layer + hash router, and inlines everything.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JS = path.join(ROOT, 'public/js');
const OV = path.join(ROOT, 'artifact/overrides');
const OUT = path.join(ROOT, 'artifact/dist');
fs.mkdirSync(OUT, { recursive: true });

const read = (p) => fs.readFileSync(p, 'utf8');
function sub(text, from, to, label, { all = false, expect = 1 } = {}) {
  const re = from instanceof RegExp ? from : null;
  const n = re ? (text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) || []).length : text.split(from).length - 1;
  if (n < 1 || (expect && !all && n !== expect)) throw new Error(`build: "${label}" matched ${n} times`);
  return re ? text.replace(new RegExp(re.source, re.flags.includes('g') || all ? re.flags.replace('g', '') + 'g' : re.flags), to) : (all ? text.split(from).join(to) : text.replace(from, () => to));
}

/* ------------------------------------------------------------ gather sources */
const files = {};
const walk = (dir, rel = '') => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) walk(path.join(dir, f.name), rel + f.name + '/');
    else if (f.name.endsWith('.js')) files[rel + f.name] = read(path.join(dir, f.name));
  }
};
walk(JS);
for (const f of ['app.js', 'store.js', 'localapi.js']) files[f] = read(path.join(OV, f));

/* ----------------------------------------------------------- source edits */
// studio: replace the Google-Sheet pieces with backup/export
let studio = files['views/studio.js'];
studio = sub(studio, "['sheet', '▦', 'Google Sheet']", "['backup', '▦', 'Backup & export']", 'studio tab');
studio = sub(studio, "  const sh = s.sheets;\n", '', 'studio sh');
studio = sub(studio, /    h\('div', \{ class: 'card row between' \},\s*h\('div', \{ class: 'stack sm' \}, h\('h3', null, 'Google Sheet'\)[\s\S]*?href: '#\/creator\/sheet' \}\)\)\);/,
  "    h('div', { class: 'card row between' },\n      h('div', { class: 'stack sm' }, h('h3', null, 'Backup & export'), h('div', { class: 'row' }, h('span', { class: s.persistent ? 'chip ok' : 'chip warn' }, s.persistent ? 'Stored in this browser' : 'Storage blocked'), h('span', { class: 'muted small' }, 'Download a backup or CSV files for Google Sheets.'))),\n      btn('Open', { variant: 'ghost', href: '#/creator/backup' })));", 'studio card');
studio = sub(studio, /\/\* =+ google sheet \*\/[\s\S]*?(?=\/\* =+ security \*\/)/, `/* ================================================================ backup & export */
async function backup() {
  const ex = await api('/creator/export');
  const csv = (headers, rows) => [headers, ...rows].map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\\n');
  const stamp = new Date().toISOString().slice(0, 10);
  const row = (title, text, n, name, rows, headers) => h('div', { class: 'row between card sm' }, h('div', null, h('b', null, title), h('div', { class: 'muted small' }, text + ' · ' + n + ' row' + (n === 1 ? '' : 's'))), btn('Download CSV', { variant: 'ghost', size: 'sm', onClick: () => saveFile(name + '-' + stamp + '.csv', csv(headers, rows)) }));
  const picker = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  picker.addEventListener('change', async () => {
    const f = picker.files[0]; picker.value = '';
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      if (!await confirmDialog({ title: 'Restore this backup?', text: 'Everything in this browser (accounts, saved results, settings and the creator password) is replaced by the backup.', confirmText: 'Restore', danger: true })) return;
      const r = await api('/creator/restore', { method: 'POST', body: { db: parsed.db || parsed } });
      await refreshConfig(); await refreshMe(); emitAuth(); toast('Restored ' + r.users + ' accounts and ' + r.records + ' saved results', 'ok'); reload('backup');
    } catch (e) { toast(e.message || 'That file could not be read.', 'error'); }
  });
  return h('div', { class: 'stack lg' },
    pageHead('Backup & export', 'Keep a copy of everything', 'This edition keeps its data in this browser. Download a backup now and then, or send the CSV files to your Google Sheet.'),
    h('div', { class: 'card stack' }, h('h3', null, 'Google Sheet export'),
      h('p', { class: 'muted small' }, 'Download a CSV and import it with File › Import › Upload in Google Sheets (choose “Insert new sheet”). Passwords are exported as salted hashes, never as plain text.'),
      row('Accounts', 'username, details, description, password hash', ex.accounts.length, 'accounts', ex.accounts, ex.headers.accounts),
      row('Creator page', 'name, role, intro, philosophy, why-built, links', ex.creator.length, 'creator-page', ex.creator, ex.headers.creator),
      row('Saved results', 'every saved GPA and CGPA', ex.records.length, 'saved-results', ex.records, ex.headers.records),
      row('Usage log', 'public and account calculations', ex.log.length, 'usage-log', ex.log, ex.headers.log)),
    h('div', { class: 'card stack' }, h('h3', null, 'Full backup'),
      h('p', { class: 'muted small' }, 'One JSON file with accounts, profile photos and descriptions, results, syllabus edits, grade points, the creator page (with its photo) and settings. Keep it private: it contains the password hashes.'),
      h('div', { class: 'row' }, btn('Download backup', { variant: 'primary', onClick: async () => saveFile('loki-cgpa-backup-' + stamp + '.json', JSON.stringify(await api('/creator/backup'), null, 1)) }), picker, btn('Restore from backup…', { variant: 'ghost', onClick: () => picker.click() }))),
    h('div', { class: 'card stack' }, h('h3', null, 'Erase accounts and calculations'),
      h('p', { class: 'muted small' }, 'Removes every account holder, saved result and usage entry from this browser. Your creator login, creator page, syllabus and settings are kept.'),
      h('div', { class: 'row' }, btn('Erase…', { variant: 'danger', size: 'sm', onClick: async () => { if (await confirmDialog({ title: 'Erase all accounts and calculations?', text: 'Download a backup first if you may need them again.', confirmText: 'Erase', danger: true })) { await api('/creator/wipe', { method: 'POST', body: {} }); toast('Erased'); reload('backup'); } } }))),
    h('div', { class: 'notice' }, h('b', null, 'Live Google Sheet sync: '), 'the downloadable project (Node server) pushes every signup and calculation to your sheet automatically. A published page cannot call Google, so this edition exports instead.'));
}

`, 'studio sheet fn');
studio = sub(studio, 'TAB_FNS = { overview, accounts, calculations, page: creatorPage, site, syllabus, sheet, security }', 'TAB_FNS = { overview, accounts, calculations, page: creatorPage, site, syllabus, backup, security }', 'studio tabfns');
studio = sub(studio, "import { h, btn, field, selectEl, toggle, toast,", "import { saveFile, h, btn, field, selectEl, toggle, toast,", 'studio import');
studio = sub(studio, "'Open any account without its password, change any detail, reset a password or remove it. Every change is saved straight away and synced to your Google Sheet.'", "'Open any account without its password, change any detail, reset a password or remove it. Every change is saved straight away in this browser.'", 'studio accounts text');
files['views/studio.js'] = studio;

// auth: creator first-run setup, route params, browser-edition notice
let auth = files['views/auth.js'];
auth = sub(auth, "import { state, api, refreshMe, navigate,", "import { state, api, refreshMe, refreshConfig, navigate,", 'auth import');
auth = sub(auth, "  let role = q.role === 'creator' ? 'creator' : 'user';\n", "  let role = q.role === 'creator' ? 'creator' : 'user';\n  if (role === 'creator' && !state.config.creatorReady) return creatorSetupView();\n", 'auth setup gate');
auth = sub(auth, "onclick: () => { role = 'creator'; paint(); } }, 'Creator')", "onclick: () => { if (!state.config.creatorReady) return navigate('#login-creator'); role = 'creator'; paint(); } }, 'Creator')", 'auth creator tab');
auth = sub(auth, "Full control of accounts, content, syllabus and the Google Sheet.", "Full control of accounts, content, syllabus and exports.", 'auth sub text');
auth = sub(auth, "  const pend = q.save === '1' && d?.result;\n  if (pend) patchDraft({ pendingSave: true });\n", "  const pend = !!(d?.pendingSave && d?.result);\n", 'auth pend');
auth = sub(auth, "      h('h3', null, 'About you'), id.el,", "      h('div', { class: 'notice' }, h('b', null, 'Browser edition: '), 'accounts and saved results are kept in this browser on this device. The creator can export a backup.'),\n      h('h3', null, 'About you'), id.el,", 'auth notice');
auth = sub(auth, "/^#\\/[\\w/-]*$/", "/^#[\\w-]*$/", 'auth next regex');
auth += `
/** First visit: whoever opens the creator login first sets the creator password for this browser's data. */
function creatorSetupView() {
  const user = h('input', { class: 'input', autocomplete: 'username', value: 'lokesh', maxlength: 24, autocapitalize: 'none', spellcheck: 'false' });
  const fu = field('Creator username', user);
  const fp = passwordField('Choose a creator password', { autocomplete: 'new-password', hint: 'At least 8 characters with a letter and a number' });
  const fc = passwordField('Confirm password', { autocomplete: 'new-password' });
  const err = h('div', { class: 'err', style: { color: 'var(--danger)', fontWeight: 600 }, role: 'alert' });
  const go = btn('Create creator access', { variant: 'primary', size: 'lg', block: true, onClick: async () => {
    err.textContent = ''; [fu, fp, fc].forEach((f) => f.setError(''));
    if (fc.input.value !== fp.input.value) return fc.setError('Passwords do not match');
    try {
      await api('/auth/setup-creator', { method: 'POST', body: { username: user.value, password: fp.input.value } });
      await refreshConfig(); await refreshMe(); emitAuth(); toast('Creator access created', 'ok'); navigate('#creator-overview');
    } catch (e) { err.textContent = e.message; }
  } });
  return h('div', { class: 'page-narrow stack lg' },
    pageHead('Creator', 'Set up creator access', 'This browser has no creator yet. Choose the username and password you will use to open Creator Studio.'),
    h('div', { class: 'card stack' }, fu, fp, fc, err, go,
      h('div', { class: 'notice' }, h('b', null, 'Keep it safe: '), 'this password cannot be recovered. Everything here is stored in this browser, so use the Backup tab in Creator Studio to keep a copy.')));
}
`;
files['views/auth.js'] = auth;

// calc view: login links carry the page to return to
let calc = files['views/calc.js'];
calc = sub(calc, /href: '#\/login\?next=' \+ encodeURIComponent\('#\/(\w+)'\)/, "href: '#login', onclick: () => { state.next = '#$1'; }", 'calc login links', { all: true });
files['views/calc.js'] = calc;

let home = files['views/home.js'];
home = sub(home, "'Calculations so far'", "'Calculated here'", 'home label');
files['views/home.js'] = home;

// ui: file saving through the downloads capability, with a copy-paste fallback
files['ui.js'] += `
export async function saveFile(filename, data) {
  let dl = null;
  try { dl = await window.claude?.use?.('downloads'); } catch { dl = null; }
  if (dl) {
    try { await dl.save({ filename, data }); toast('Saved ' + filename, 'ok'); return; }
    catch (e) { if (e && e.code === 'declined') return; }
  }
  const ta = h('textarea', { class: 'textarea mono', readOnly: true, style: { minHeight: '220px' } });
  ta.value = data;
  const m = openModal({ title: filename, wide: true,
    body: h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Downloads are not available in this view. Copy the text and paste it into a file or a Google Sheet.'), ta),
    actions: [btn('Copy', { variant: 'primary', onClick: () => copyText(data) }), btn('Close', { variant: 'ghost', onClick: () => m.close() })] });
}
`;

/* ----------------------------------------------------- route rewriting */
for (const [name, text0] of Object.entries(files)) {
  if (name === 'app.js' || name === 'localapi.js' || name === 'store.js') continue;
  let t = text0;
  t = t.split("'#/'").join("'#home'");
  t = t.split('#/creator-profile').join('#about');
  t = t.split('#/gpa/grades').join('#gpa-grades');
  t = t.split('#/creator/sheet').join('#creator-backup');
  t = t.split('#/creator/').join('#creator-');
  t = t.split('#/login?role=creator').join('#login-creator');
  t = t.split('#/signup?save=1').join('#signup');
  t = t.split('#/').join('#');
  files[name] = t;
}
for (const [name, t] of Object.entries(files)) {
  const left = t.match(/#\/[a-z]|\?save=|\?next=|\?role=/g);
  if (left) throw new Error(`build: route leftovers in ${name}: ${left.join(' ')}`);
}

/* --------------------------------------------------------------- bundle */
const norm = (from, spec) => path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
const defs = [];
for (const [name, src0] of Object.entries(files)) {
  let src = src0; const names = [];
  src = src.replace(/import\s*\{([^}]*)\}\s*from\s*'([^']+)';?/g, (_, list, spec) => {
    const bind = list.split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/\s+as\s+/, ': ')).join(', ');
    return `const { ${bind} } = __req(${JSON.stringify(norm(name, spec))});`;
  });
  src = src.replace(/^export\s+(async\s+function|function|class|const|let)\s+([A-Za-z_$][\w$]*)/gm, (_, kw, id) => { names.push(id); return `${kw} ${id}`; });
  if (/^\s*export\s/m.test(src)) throw new Error(`build: unsupported export form in ${name}`);
  if (/^\s*import\s/m.test(src)) throw new Error(`build: unsupported import form in ${name}`);
  defs.push(`__def(${JSON.stringify(name)}, function (exports, __req) {\n${src}\nObject.assign(exports, { ${names.join(', ')} });\n});`);
}
const bundle = `(function () {\n'use strict';\nconst __mods = {}, __cache = {};\nfunction __def(n, f) { __mods[n] = f; }\nfunction __req(n) { if (__cache[n]) return __cache[n]; if (!__mods[n]) throw new Error('missing module ' + n); const ex = (__cache[n] = {}); __mods[n](ex, __req); return ex; }\n${defs.join('\n')}\n__req('app.js');\n})();`;
if (/<\/script/i.test(bundle)) throw new Error('build: bundle contains </script');

/* ------------------------------------------------------------------ css */
let css = read(path.join(ROOT, 'public/css/styles.css'));
const lightBlock = css.match(/\n\[data-theme=light\] \{([^}]*)\}/);
if (!lightBlock) throw new Error('build: light theme block not found');
css = css.replace(lightBlock[0], `\n@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) {${lightBlock[1]} color-scheme: light; } }\n:root[data-theme="light"] {${lightBlock[1]} color-scheme: light; }`);
css = css.replace(':root {', ':root { color-scheme: dark;');
css = css.split('calc(100% - 1.6rem)').join('100%');
css += `
/* published-page gutters and safe areas */
body { font-size: 1rem; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
body::before { content: ""; position: fixed; inset: 0 0 auto; height: env(safe-area-inset-top, 0px); z-index: 10; background: var(--bg); }
.topbar { top: env(safe-area-inset-top, 0px); }
html, body { overflow-x: clip; max-width: 100%; }
.bg, .hero, .main { max-width: 100%; }
.bg { overflow: clip; }
.topbar > * { min-width: 0; }
@media (max-width: 640px) {
  .topbar { gap: .4rem; padding: .5rem .6rem; }
  .brand { gap: .45rem; font-size: .88rem; white-space: nowrap; min-width: 0; }
  .brand-mark { font-size: .8rem; padding: .3rem .45rem; }
  .nav-right { gap: .4rem; flex-shrink: 0; }
  .nav-right .btn { padding: .5rem .8rem; font-size: .82rem; }
  .nav-right .btn.menu-btn { padding: .5rem .65rem; }
}
@media (max-width: 410px) { .brand > span:not(.brand-mark) { display: none; } .brand { flex: 0 0 auto; } .topbar { justify-content: space-between; } }
#toasts { right: max(1rem, env(safe-area-inset-right, 0px)); bottom: max(1rem, env(safe-area-inset-bottom, 0px)); }
`;

/* ----------------------------------------------------------------- html */
const html = `<title>LOKI_CGPA CALC</title>
<meta name="claude:search" content="A GPA and CGPA calculator for Pondicherry University engineering students. Pick a department (CSE, IT, ECE, AIDS, BME) and semester, grade each subject, and get an exact result; account holders save results and see a dashboard, and a creator studio manages accounts, syllabus and the creator page. Dark neumorphic and glass design with an animated intro. Also called grade point average calculator, semester result calculator.">
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
<style>
${css}
</style>
<div class="bg" aria-hidden="true">
  <i class="blob b1"></i><i class="blob b2"></i><i class="blob b3"></i>
  <div class="gridlines"></div>
  <div class="floaters" id="floaters"></div>
</div>
<div id="app"></div>
<div id="toasts" aria-live="polite"></div>
<script>
${bundle}
</script>
`;
fs.writeFileSync(path.join(OUT, 'loki-cgpa-calc.html'), html);
console.log(`built artifact/dist/loki-cgpa-calc.html — ${(html.length / 1024).toFixed(0)} KB, ${Object.keys(files).length} modules`);
