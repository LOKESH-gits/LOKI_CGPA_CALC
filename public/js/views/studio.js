// Creator Studio — full control: stats, every account (no password needed), calculations, creator page,
// intro/site settings, syllabus + grade scale, Google Sheet connection and security.
import { h, btn, field, selectEl, toggle, toast, openModal, confirmDialog, avatar, fmtDate, fmtDateTime, relTime, copyText, debounce, countUp } from '../ui.js';
import { uploadCreatorPhoto } from '../storage-upload.js';
import { state, api, refreshMe, refreshConfig, navigate } from '../store.js';
import { shell, pageHead, identityFields, creatorCard } from '../components.js';
import { GRADES, gpaFromRows, cgpaFromSemesters, semCredits, round2 } from '../calc.js';
import { DEFAULT_SYLLABUS } from '../syllabus.js';

const emitAuth = () => window.dispatchEvent(new Event('lcc:auth'));
const fmt = (n) => Number(n).toFixed(2);
const TABS = [
  ['overview', '◧', 'Overview'], ['accounts', '☺', 'Accounts'], ['calculations', '☰', 'Calculations'], ['page', '★', 'Creator page'],
  ['site', '⚙', 'Site & intro'], ['syllabus', 'Σ', 'Syllabus & grades'], ['sheet', '▦', 'Google Sheet'], ['security', '🔒', 'Security & activity'],
];

export async function studioView({ sub }) {
  const tab = TABS.some((t) => t[0] === sub) ? sub : 'overview';
  const body = await TAB_FNS[tab]();
  const p = state.config.creator;
  const who = h('div', { class: 'who' }, avatar({ name: p.name, photo: p.photo }), h('div', { style: { minWidth: 0 } }, h('b', null, p.name), h('small', null, 'Creator Studio')));
  const logout = h('button', { class: 'item', type: 'button', onclick: async () => { await api('/auth/logout', { method: 'POST', body: {} }); await refreshMe(); emitAuth(); toast('Logged out'); navigate('#/'); } }, h('span', { class: 'glyph' }, '⏻'), 'Log out');
  return shell({ who, active: tab, content: body, footer: logout, items: TABS.map(([key, glyph, label]) => ({ key, glyph, label, href: `#/creator/${key}` })) });
}

const reload = (tab) => navigate(`#/creator/${tab}`);
const th = (arr) => h('thead', null, h('tr', null, arr.map((t) => h('th', null, t))));
const wrap = (...kids) => h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, ...kids));
const empty = (msg) => h('div', { class: 'empty' }, msg);
const srcChip = (s) => h('span', { class: 'chip ' + (s === 'public' ? 'warn' : s === 'account' ? 'teal' : '') }, s);

/* =================================================================== overview */
async function overview() {
  const s = await api('/creator/stats');
  const pubTotal = s.counters.public.gpa + s.counters.public.cgpa;
  const accTotal = s.counters.account.gpa + s.counters.account.cgpa;
  const tile = (k, v, sub) => { const el = h('div', { class: 'v' }, '0'); setTimeout(() => countUp(el, v, 0, 900), 200); return h('div', { class: 'card sm stat' }, h('div', { class: 'k' }, k), el, sub ? h('div', { class: 's' }, sub) : null); };
  const max = Math.max(1, ...s.days.map((d) => d.public + d.account));
  const bars = h('div', { class: 'chart-bars' }, s.days.map((d) => h('div', { class: 'col', title: `${d.day}: ${d.public} public · ${d.account} account` },
    h('div', { class: 'stackbar', style: { height: `${((d.public + d.account) / max) * 100}%` } }, h('i', { style: { height: `${(d.public / Math.max(1, d.public + d.account)) * 100}%`, background: 'var(--accent)' } }), h('i', { style: { height: `${(d.account / Math.max(1, d.public + d.account)) * 100}%`, background: 'var(--accent2)' } })),
    h('small', null, d.day.slice(8)))));
  const deptMax = Math.max(1, ...Object.values(s.byDept));
  const sh = s.sheets;
  return h('div', { class: 'stack lg' },
    pageHead('Creator Studio', 'Overview', 'Everything happening in LOKI_CGPA CALC.'),
    h('div', { class: 'grid g4' }, tile('Account holders', s.accounts, s.blocked ? `${s.blocked} blocked` : 'all active'), tile('Saved results', s.records), tile('Public calculations', pubTotal, `${s.counters.public.gpa} GPA · ${s.counters.public.cgpa} CGPA`), tile('Account calculations', accTotal, `${s.today} logged today`)),
    h('div', { class: 'grid g2' },
      h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h3', null, 'Last 14 days'), h('span', { class: 'row' }, h('span', { class: 'chip warn' }, '● public'), h('span', { class: 'chip teal' }, '● account'))), bars),
      h('div', { class: 'card stack' }, h('h3', null, 'By department'), Object.keys(s.byDept).length ? Object.entries(s.byDept).sort((a, b) => b[1] - a[1]).map(([d, n]) => h('div', { class: 'hbar' }, h('b', null, d), h('div', { class: 'bar' }, h('i', { style: { width: `${(n / deptMax) * 100}%` } })), h('span', { class: 'mono' }, n))) : empty('No calculations logged yet.'))),
    h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h3', null, 'Recent calculations'), btn('Open full log', { variant: 'ghost', size: 'sm', href: '#/creator/calculations' })),
      s.recent.length ? wrap(th(['When', 'Who', 'Register no.', 'Dept', 'Calc', 'Result', 'From']), h('tbody', null, s.recent.map((l) => h('tr', null, h('td', null, relTime(l.ts)), h('td', null, l.name), h('td', { class: 'mono' }, l.regNo), h('td', null, l.dept), h('td', null, `${l.type.toUpperCase()}${l.semester ? ` · S${l.semester}` : ''}`), h('td', { class: 'num' }, fmt(l.value)), h('td', null, srcChip(l.source)))))) : empty('Nothing yet — calculations from visitors will appear here.')),
    h('div', { class: 'card row between' },
      h('div', { class: 'stack sm' }, h('h3', null, 'Google Sheet'), h('div', { class: 'row' }, h('span', { class: 'chip ' + (sh.configured ? (sh.lastError ? 'danger' : 'ok') : 'warn') }, sh.configured ? (sh.lastError ? 'Sync error' : 'Connected') : 'Not connected'), sh.configured ? h('span', { class: 'muted small' }, `${sh.sent} rows sent · ${sh.pending} waiting`) : null)),
      btn('Manage', { variant: 'ghost', href: '#/creator/sheet' })));
}

/* =================================================================== accounts */
async function accounts() {
  const { users } = await api('/creator/users');
  let q = '';
  const host = h('div');
  const paint = () => {
    const list = users.filter((u) => `${u.name} ${u.username} ${u.regNo} ${u.dept}`.toLowerCase().includes(q));
    host.replaceChildren(list.length ? wrap(th(['', 'Name', 'Register no.', 'Dept · Year', 'Saved', 'Status', 'Joined', '']),
      h('tbody', null, list.map((u) => h('tr', null, h('td', null, avatar(u, 'sm')), h('td', null, h('b', null, u.name), h('div', { class: 'muted small' }, '@' + u.username)), h('td', { class: 'mono' }, u.regNo), h('td', null, `${u.dept} · ${state.config.years[u.year - 1]}`), h('td', { class: 'num' }, u.records),
        h('td', null, h('span', { class: 'chip ' + (u.status === 'blocked' ? 'danger' : 'ok') }, u.status)), h('td', null, fmtDate(u.createdAt)),
        h('td', { class: 'act' }, h('div', { class: 'row end' },
          btn('Open', { variant: 'primary', size: 'sm', title: 'View and edit this account without its password', onClick: async () => { await api(`/creator/impersonate/${u.id}`, { method: 'POST', body: {} }); await refreshMe(); emitAuth(); navigate('#/dashboard'); } }),
          btn('Edit', { variant: 'ghost', size: 'sm', onClick: () => editUser(u) }), btn('Password', { variant: 'ghost', size: 'sm', onClick: () => resetPw(u) }),
          btn('Delete', { variant: 'danger', size: 'sm', onClick: async () => { if (await confirmDialog({ title: `Delete ${u.name}?`, text: 'Their account and every saved calculation are removed.', confirmText: 'Delete account', danger: true })) { await api(`/creator/users/${u.id}`, { method: 'DELETE' }); toast('Account deleted'); reload('accounts'); } } }))))))
    ) : empty(users.length ? 'No account matches your search.' : 'No account holders yet. They appear here as soon as someone signs up.'));
  };
  const search = h('input', { class: 'input', placeholder: 'Search name, username, register no. or department', style: { maxWidth: '420px' } });
  search.addEventListener('input', debounce(() => { q = search.value.trim().toLowerCase(); paint(); }, 120));
  paint();
  return h('div', { class: 'stack lg' }, pageHead('Accounts', `${users.length} account holder${users.length === 1 ? '' : 's'}`, 'Open any account without its password, change any detail, reset a password or remove it. Every change is saved straight away and synced to your Google Sheet.'), search, h('div', { class: 'card' }, host));
}

function editUser(u) {
  const id = identityFields(u, { semester: false });
  const username = h('input', { class: 'input', value: u.username, maxlength: 24 });
  const email = h('input', { class: 'input', type: 'email', value: u.email || '', maxlength: 80 });
  const phone = h('input', { class: 'input', value: u.phone || '', maxlength: 16 });
  const bio = h('textarea', { class: 'textarea', maxlength: 200 }, u.bio || '');
  let active = u.status !== 'blocked';
  let photo;
  const sw = toggle(active, (v) => (active = v), 'Account active');
  const photoRow = u.photo ? btn('Remove photo', { variant: 'ghost', size: 'sm', onClick: () => { photo = ''; toast('Photo will be removed on save'); } }) : null;
  const m = openModal({
    title: `Edit ${u.name}`, wide: true,
    body: h('div', { class: 'stack' }, id.el, h('div', { class: 'form-grid' }, field('Username', username), field('Email', email), field('Phone', phone), h('div', { class: 'full' }, field('Bio', bio))),
      h('div', { class: 'switch-row' }, h('div', null, h('b', null, 'Account active'), h('div', { class: 'muted small' }, 'Switch off to block this account from logging in.')), sw), photoRow),
    actions: [btn('Cancel', { variant: 'ghost', onClick: () => m.close() }), btn('Save changes', { variant: 'primary', onClick: async () => {
      if (!id.validate()) return;
      try {
        await api(`/creator/users/${u.id}`, { method: 'PUT', body: { ...id.get(), username: username.value, email: email.value, phone: phone.value, bio: bio.value, status: active ? 'active' : 'blocked', ...(photo !== undefined ? { photo } : {}) } });
        m.close(); toast('Account updated', 'ok'); reload('accounts');
      } catch (e) { toast(e.message, 'error'); }
    } })],
  });
}
function resetPw(u) {
  const pw = h('input', { class: 'input mono', value: '', maxlength: 72, placeholder: 'new password' });
  const gen = () => { const c = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; pw.value = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => c[b % c.length]).join('') + '7a'; };
  gen();
  const m = openModal({
    title: `Reset password · ${u.name}`,
    body: h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Passwords are stored as hashes, so existing ones cannot be shown — set a new one and share it with the student.'), field('New password', pw), btn('Generate another', { variant: 'ghost', size: 'sm', onClick: gen })),
    actions: [btn('Cancel', { variant: 'ghost', onClick: () => m.close() }), btn('Copy', { variant: 'ghost', onClick: () => copyText(pw.value) }), btn('Set password', { variant: 'primary', onClick: async () => { try { await api(`/creator/users/${u.id}/password`, { method: 'PUT', body: { password: pw.value } }); toast('Password reset', 'ok'); m.close(); } catch (e) { toast(e.message, 'error'); } } })],
  });
}

/* ================================================================ calculations */
async function calculations() {
  let mode = 'log';
  const host = h('div');
  const seg = h('div', { class: 'seg' });
  const paint = async () => {
    seg.replaceChildren(...[['log', 'Usage log'], ['records', 'Saved records']].map(([k, l]) => h('button', { type: 'button', class: mode === k ? 'active' : '', onclick: () => { mode = k; paint(); } }, l)));
    host.replaceChildren(h('div', { class: 'skeleton', style: { height: '200px' } }));
    host.replaceChildren(await (mode === 'log' ? logPanel() : recordsPanel()));
  };
  await paint();
  return h('div', { class: 'stack lg' }, pageHead('Calculations', 'Everything that was calculated', 'The usage log lists every public and account calculation with the details entered. Saved records belong to account holders and can be corrected or removed.'), seg, host);
}
async function logPanel() {
  const body = h('div');
  const q = h('input', { class: 'input', placeholder: 'Search name, register no. or department', style: { maxWidth: '340px' } });
  const src = selectEl([['', 'All sources'], ['public', 'Public'], ['account', 'Account']], '');
  const load = async () => {
    const r = await api(`/creator/log?q=${encodeURIComponent(q.value)}&source=${src.value}`);
    body.replaceChildren(r.log.length ? wrap(th(['Time', 'From', 'Name', 'Register no.', 'Dept · Year', 'Calc', 'Credits', 'Result', '']),
      h('tbody', null, r.log.map((l) => h('tr', null, h('td', null, fmtDateTime(l.ts)), h('td', null, srcChip(l.source)), h('td', null, l.name), h('td', { class: 'mono' }, l.regNo), h('td', null, `${l.dept} · ${state.config.years[l.year - 1]}`), h('td', null, `${l.type.toUpperCase()}${l.semester ? ` · Sem ${l.semester}` : ''}`), h('td', { class: 'num' }, l.credits), h('td', { class: 'num' }, fmt(l.value)),
        h('td', { class: 'act' }, btn('✕', { variant: 'ghost', size: 'sm', title: 'Remove entry', onClick: async () => { await api(`/creator/log/${l.id}`, { method: 'DELETE' }); load(); } })))))) : empty('No matching entries.'),
    r.total > r.log.length ? h('p', { class: 'muted small' }, `Showing the latest ${r.log.length} of ${r.total}. Use search to narrow down.`) : null);
  };
  q.addEventListener('input', debounce(load, 250)); src.addEventListener('change', load);
  await load();
  return h('div', { class: 'card stack' }, h('div', { class: 'row' }, q, src), body);
}
async function recordsPanel() {
  const { records } = await api('/creator/records');
  return h('div', { class: 'card stack' }, records.length ? wrap(th(['Saved', 'Account', 'Name', 'Calc', 'Result', '']),
    h('tbody', null, records.map((r) => h('tr', null, h('td', null, fmtDate(r.createdAt)), h('td', null, '@' + r.username), h('td', null, r.name), h('td', null, r.type === 'gpa' ? `GPA · Sem ${r.semester}` : `CGPA · ${r.semRows.length} sem`), h('td', { class: 'num' }, fmt(r.value)),
      h('td', { class: 'act' }, h('div', { class: 'row end' }, btn('Edit', { variant: 'ghost', size: 'sm', onClick: () => editRecord(r) }), btn('Delete', { variant: 'danger', size: 'sm', onClick: async () => { if (await confirmDialog({ title: 'Delete this record?', text: `${r.name} · ${r.type.toUpperCase()} ${fmt(r.value)}`, confirmText: 'Delete', danger: true })) { await api(`/creator/records/${r.id}`, { method: 'DELETE' }); reload('calculations'); } } }))))))) : empty('No account holder has saved a calculation yet.'));
}
function editRecord(r) {
  const live = h('b', { class: 'mono', style: { color: 'var(--accent)' } }, fmt(r.value));
  let body, collect;
  if (r.type === 'gpa') {
    const sels = r.rows.map((x) => x.credits > 0 ? selectEl([['', '—'], ...GRADES.map((g) => [g, g])], x.grade || '') : null);
    const recompute = () => { const c = gpaFromRows(r.rows.map((x, i) => ({ ...x, grade: sels[i]?.value ?? '' })), state.config.gradeScale); live.textContent = fmt(c.value); };
    sels.forEach((s) => s?.addEventListener('change', recompute));
    body = h('div', { class: 'stack sm' }, r.rows.map((x, i) => h('div', { class: 'subject', style: { gridTemplateColumns: 'minmax(0,1fr) 64px 130px' } }, h('div', { class: 'ttl' }, x.title), h('span', { class: 'chip' }, `${x.credits} cr`), sels[i] || h('span', { class: 'muted small' }, 'non-credit'))));
    collect = () => ({ grades: r.rows.map((x, i) => sels[i]?.value ?? '') });
  } else {
    const rows = r.semRows.map((x) => ({ g: h('input', { class: 'input mono', type: 'number', step: '0.01', min: '0', max: '10', value: x.gpa }), c: h('input', { class: 'input mono', type: 'number', step: '0.5', min: '0.5', max: '40', value: x.credits }), sem: x.sem }));
    const recompute = () => { const sr = rows.map((x) => ({ gpa: Number(x.g.value) || 0, credits: Number(x.c.value) || 0 })).filter((x) => x.credits > 0); live.textContent = sr.length ? fmt(cgpaFromSemesters(sr).value) : '0.00'; };
    rows.forEach((x) => { x.g.addEventListener('input', recompute); x.c.addEventListener('input', recompute); });
    body = h('div', { class: 'stack sm' }, rows.map((x) => h('div', { class: 'sem-row' }, h('div', { class: 'lab' }, `Semester ${x.sem}`), x.g, h('div', { class: 'cr-in' }, x.c, 'cr'))));
    collect = () => ({ semRows: rows.map((x) => ({ sem: x.sem, gpa: Number(x.g.value), credits: Number(x.c.value) })) });
  }
  const m = openModal({
    title: `Edit ${r.type.toUpperCase()} · ${r.name}`, wide: true,
    body: h('div', { class: 'stack' }, h('div', { class: 'row between' }, h('span', { class: 'muted small' }, `@${r.username} · ${r.regNo}`), h('span', null, 'Result ', live)), body),
    actions: [btn('Cancel', { variant: 'ghost', onClick: () => m.close() }), btn('Save', { variant: 'primary', onClick: async () => { try { await api(`/creator/records/${r.id}`, { method: 'PUT', body: collect() }); m.close(); toast('Record updated', 'ok'); reload('calculations'); } catch (e) { toast(e.message, 'error'); } } })],
  });
}

/* ================================================================ creator page */
async function creatorPage() {
  const p = { ...state.config.creator, links: { ...state.config.creator.links } };
  const t = (k, ph, max = 90) => h('input', { class: 'input', value: p[k] || '', placeholder: ph, maxlength: max });
  const name = t('name', 'Name', 60), role = t('role', 'Role / title');
  const intro = h('textarea', { class: 'textarea', maxlength: 500 }, p.intro || '');
  const philosophy = h('textarea', { class: 'textarea', maxlength: 500 }, p.philosophy || '');
  const why = h('textarea', { class: 'textarea', maxlength: 700 }, p.why || '');
  const gh = h('input', { class: 'input', value: p.links.github || '', placeholder: 'https://github.com/…', maxlength: 120 });
  const li = h('input', { class: 'input', value: p.links.linkedin || '', placeholder: 'https://linkedin.com/in/…', maxlength: 120 });
  const em = h('input', { class: 'input', value: p.links.email || '', placeholder: 'you@example.com', maxlength: 120 });
  const picker = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const preview = h('div');
  const draw = () => preview.replaceChildren(creatorCard({ ...p, name: name.value || 'Your name', role: role.value, intro: intro.value, philosophy: philosophy.value, why: why.value, links: { github: gh.value, linkedin: li.value, email: em.value } }, { heading: 'Live preview' }));
  [name, role, intro, philosophy, why, gh, li, em].forEach((el) => el.addEventListener('input', debounce(draw, 150)));
  picker.addEventListener('change', async () => { const f = picker.files[0]; picker.value = ''; if (!f) return; try { const result = await uploadCreatorPhoto(f); p.photo = result.photoUrl || ''; draw(); await refreshConfig(); toast('Creator photo uploaded', 'ok'); } catch (e) { toast(e.message, 'error'); } });
  draw();
  return h('div', { class: 'stack lg' },
    pageHead('Creator page', 'Edit the public creator page', 'This is what visitors see on the “Creator” page and on the thank-you page after every calculation. Only you can edit it here.'),
    h('div', { class: 'card stack' },
      h('div', { class: 'row' }, picker, btn('Choose photo from gallery', { variant: 'primary', onClick: () => picker.click() }), btn('Remove photo', { variant: 'ghost', onClick: async () => { try { await api('/storage/creator-photo', { method: 'DELETE' }); p.photo = ''; draw(); await refreshConfig(); toast('Creator photo removed'); } catch (e) { toast(e.message, 'error'); } } })),
      h('div', { class: 'form-grid' }, field('Name', name), field('Role / title', role), h('div', { class: 'full' }, field('Short intro', intro)), h('div', { class: 'full' }, field('Philosophy', philosophy)), h('div', { class: 'full' }, field('Why I built LOKI_CGPA CALC', why)), field('GitHub link', gh), field('LinkedIn link', li), field('Contact email', em)),
      h('div', { class: 'row' }, btn('Save creator page', { variant: 'primary', onClick: async () => {
        try { await api('/creator/profile', { method: 'PUT', body: { name: name.value, role: role.value, intro: intro.value, philosophy: philosophy.value, why: why.value, links: { github: gh.value, linkedin: li.value, email: em.value } } }); await refreshConfig(); emitAuth(); toast('Creator page published', 'ok'); } catch (e) { toast(e.message, 'error'); }
      } }), btn('View public page', { variant: 'ghost', href: '#/creator-profile' }))),
    preview);
}

/* ================================================================ site & intro */
async function site() {
  const s = state.config.site;
  const name = h('input', { class: 'input', value: s.name, maxlength: 40 });
  const l1 = h('input', { class: 'input', value: s.introLine1, maxlength: 80 });
  const l2 = h('input', { class: 'input', value: s.introLine2, maxlength: 100 });
  let signups = s.allowSignups; let logPub = true;
  const stats = await api('/creator/stats'); void stats;
  const sw1 = toggle(signups, (v) => (signups = v), 'Allow sign-ups');
  const sw2 = toggle(logPub, (v) => (logPub = v), 'Log calculations');
  return h('div', { class: 'stack lg' },
    pageHead('Site & intro', 'Site settings', 'Edit the two intro lines shown in the opening animation, the site name and visitor options.'),
    h('div', { class: 'card stack' }, h('h3', null, 'Intro animation'), h('div', { class: 'form-grid' }, h('div', { class: 'full' }, field('Line 1 (large)', l1)), h('div', { class: 'full' }, field('Line 2', l2)), field('Site name', name)),
      h('div', { class: 'row' }, btn('Save', { variant: 'primary', onClick: async () => { try { await api('/creator/site', { method: 'PUT', body: { siteName: name.value, introLine1: l1.value, introLine2: l2.value, allowSignups: signups, logPublic: logPub } }); await refreshConfig(); emitAuth(); toast('Saved', 'ok'); } catch (e) { toast(e.message, 'error'); } } }),
        btn('Preview intro', { variant: 'ghost', onClick: async () => { await api('/creator/site', { method: 'PUT', body: { introLine1: l1.value, introLine2: l2.value, siteName: name.value } }); await refreshConfig(); window.dispatchEvent(new Event('lcc:intro')); } }))),
    h('div', { class: 'card stack' }, h('h3', null, 'Visitor options'),
      h('div', { class: 'switch-row' }, h('div', null, h('b', null, 'Allow new account sign-ups'), h('div', { class: 'muted small' }, 'Switch off to pause registrations.')), sw1),
      h('div', { class: 'switch-row' }, h('div', null, h('b', null, 'Keep the usage log'), h('div', { class: 'muted small' }, 'When off, calculations are still counted but names and results are not stored.')), sw2),
      h('div', { class: 'row' }, btn('Save options', { variant: 'primary', onClick: async () => { await api('/creator/site', { method: 'PUT', body: { allowSignups: signups, logPublic: logPub } }); await refreshConfig(); toast('Saved', 'ok'); } }))));
}

/* ============================================================ syllabus & grades */
async function syllabus() {
  const cfg = state.config;
  let dept = cfg.depts.includes('ECE') ? 'ECE' : cfg.depts[0], sem = 1;
  const host = h('div');
  const dsel = selectEl(cfg.depts.map((d) => [d, d]), dept), ssel = selectEl(Array.from({ length: 8 }, (_, i) => [i + 1, `Semester ${i + 1}`]), sem);
  const paint = () => {
    const cur = cfg.syllabus[dept].sems[sem];
    const rows = cur.courses.map((c) => ({ ...c }));
    const total = h('input', { class: 'input mono', type: 'number', step: '0.5', min: '0', value: cur.printedTotal ?? '', placeholder: 'printed total', style: { maxWidth: '150px' } });
    const list = h('div', { class: 'stack sm' });
    const sum = h('b', { class: 'mono' });
    const upd = () => { sum.textContent = fmt(rows.filter((c) => c.kind !== 'extra').reduce((a, c) => a + (Number(c.credits) || 0), 0)); };
    const drawRows = () => {
      list.replaceChildren(...rows.map((c, i) => {
        const code = h('input', { class: 'input mono', value: c.code, placeholder: 'Code', maxlength: 20 }), title = h('input', { class: 'input', value: c.title, placeholder: 'Course title', maxlength: 90 });
        const cr = h('input', { class: 'input mono', type: 'number', step: '0.5', min: '0', max: '30', value: c.credits });
        const kind = selectEl([['core', 'Core'], ['elective', 'Elective'], ['extra', 'Open elective (optional)'], ['noncredit', 'Non-credit']], c.kind);
        code.addEventListener('input', () => (c.code = code.value)); title.addEventListener('input', () => (c.title = title.value));
        cr.addEventListener('input', () => { c.credits = Number(cr.value) || 0; upd(); }); kind.addEventListener('change', () => { c.kind = kind.value; upd(); });
        return h('div', { class: 'subject', style: { gridTemplateColumns: '110px minmax(0,1fr) 84px 190px 44px' } }, code, title, cr, kind, btn('✕', { variant: 'ghost', size: 'sm', onClick: () => { rows.splice(i, 1); drawRows(); upd(); } }));
      }));
    };
    drawRows(); upd();
    const mism = cur.printedTotal != null && cur.courses.length && round2(semCredits(cur)) !== cur.printedTotal;
    host.replaceChildren(h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('h3', null, `${dept} · Semester ${sem}`), cur.custom ? h('span', { class: 'chip accent' }, 'customised') : h('span', { class: 'chip' }, 'default')),
      cfg.syllabus[dept].pending ? h('div', { class: 'notice warn' }, `${dept}: no syllabus loaded yet. Add each course below, per semester — students can then pick their grades as with every other department.`) : null,
      mism ? h('div', { class: 'notice warn' }, `Listed credits add up to ${fmt(semCredits(cur))} but the printed total is ${cur.printedTotal}. Check the source — GPA uses the per-course credits.`) : null,
      list,
      h('div', { class: 'row between' }, btn('＋ Add course', { variant: 'ghost', size: 'sm', onClick: () => { rows.push({ code: '', title: '', credits: 3, kind: 'core' }); drawRows(); upd(); } }), h('div', { class: 'row' }, h('span', { class: 'muted small' }, 'Credits (excl. optional): '), sum, field('', total))),
      h('div', { class: 'row' }, btn('Save semester', { variant: 'primary', onClick: async () => { try { const r = await api('/creator/syllabus', { method: 'PUT', body: { dept, sem, courses: rows, printedTotal: total.value } }); cfg.syllabus = r.syllabus; toast('Syllabus saved — live for students now', 'ok'); paint(); } catch (e) { toast(e.message, 'error'); } } }),
        cur.custom ? btn('Reset to default', { variant: 'danger', size: 'sm', onClick: async () => { if (!await confirmDialog({ title: 'Reset this semester?', text: 'Your edits to this semester are discarded.', confirmText: 'Reset', danger: true })) return; const r = await api('/creator/syllabus', { method: 'PUT', body: { dept, sem, reset: true } }); cfg.syllabus = r.syllabus; toast('Reset'); paint(); } }) : null)));
  };
  dsel.addEventListener('change', () => { dept = dsel.value; paint(); }); ssel.addEventListener('change', () => { sem = Number(ssel.value); paint(); });
  paint();

  const audit = h('div', { class: 'card stack' }, h('h3', null, 'Credit check — every semester'),
    wrap(th(['Dept', ...Array.from({ length: 8 }, (_, i) => `S${i + 1}`)]), h('tbody', null, cfg.depts.map((d) => h('tr', null, h('td', null, h('b', null, d)), ...Array.from({ length: 8 }, (_, i) => {
      const x = cfg.syllabus[d].sems[i + 1]; if (!x.courses.length) return h('td', { class: 'muted' }, '—');
      const sm = semCredits(x), bad = x.printedTotal != null && sm !== x.printedTotal;
      return h('td', { class: 'mono', title: bad ? `printed total ${x.printedTotal}` : '' }, bad ? h('span', { class: 'chip warn' }, `${sm} ≠ ${x.printedTotal}`) : sm);
    }))))));

  const scale = {}; const inputs = GRADES.filter((g) => g !== 'FR').map((g) => { scale[g] = cfg.gradeScale[g]; const i = h('input', { class: 'input mono', type: 'number', min: '0', max: '10', step: '0.5', value: scale[g] }); i.addEventListener('input', () => (scale[g] = Number(i.value))); return field(g, i); });
  const grades = h('div', { class: 'card stack' }, h('h3', null, 'Grade points'), h('p', { class: 'muted small' }, 'FR is always excluded from GPA and CGPA. Changing points affects new calculations only.'), h('div', { class: 'grid g4' }, inputs),
    h('div', { class: 'row' }, btn('Save grade points', { variant: 'primary', onClick: async () => { try { const r = await api('/creator/grades', { method: 'PUT', body: { scale } }); cfg.gradeScale = r.gradeScale; toast('Grade scale saved', 'ok'); } catch (e) { toast(e.message, 'error'); } } }), btn('Defaults', { variant: 'ghost', size: 'sm', onClick: () => toast('Defaults: A+ 10 · A 9 · B+ 8 · B 7 · C+ 6 · C 5 · D 4 · F 0') })));
  void DEFAULT_SYLLABUS;
  return h('div', { class: 'stack lg' }, pageHead('Syllabus & grades', 'Courses, credits and grade points', 'Edit any department and semester. Changes are live for every student immediately.'),
    audit, h('div', { class: 'row gap' }, field('Department', dsel), field('Semester', ssel)), host, grades);
}

/* ================================================================ google sheet */
async function sheet() {
  const { status: st0 } = await api('/creator/sheets');
  const url = h('input', { class: 'input mono', placeholder: 'https://script.google.com/macros/s/…/exec', value: '', maxlength: 300 });
  const secret = h('input', { class: 'input mono', type: 'password', placeholder: st0.hasSecret ? '•••••• (unchanged)' : 'same secret as in the script', maxlength: 80 });
  if (st0.urlHint) url.placeholder = `${st0.urlHint} (saved — paste to replace)`;
  const statusBox = h('div');
  const paintStatus = (st) => statusBox.replaceChildren(h('div', { class: 'row' },
    h('span', { class: 'chip ' + (st.configured ? (st.lastError ? 'danger' : 'ok') : 'warn') }, st.configured ? (st.lastError ? 'Sync error' : 'Connected') : 'Not connected'),
    st.configured ? h('span', { class: 'chip' }, `${st.sent} rows sent`) : null, st.pending ? h('span', { class: 'chip warn' }, `${st.pending} waiting`) : null,
    st.lastOk ? h('span', { class: 'muted small' }, `last success ${relTime(st.lastOk)}`) : null, st.viaEnv ? h('span', { class: 'chip' }, 'URL set by environment') : null),
    st.lastError ? h('div', { class: 'notice warn', style: { marginTop: '.6rem' } }, st.lastError) : null);
  paintStatus(st0);
  const refresh = async () => paintStatus((await api('/creator/sheets')).status);
  return h('div', { class: 'stack lg' },
    pageHead('Google Sheet', 'Automatic backup to your Google Sheet', 'Account profile details, saved calculations, anonymized public usage logs and creator settings are backed up to your sheet automatically. Passwords and password hashes are never exported.'),
    h('div', { class: 'card stack' }, h('h3', null, 'Connection'), statusBox, h('div', { class: 'form-grid' }, h('div', { class: 'full' }, field('Web App URL', url)), field('Secret', secret, { hint: 'Must match SECRET in the Apps Script.' })),
      h('div', { class: 'row' },
        btn('Save', { variant: 'primary', onClick: async () => { try { const r = await api('/creator/sheets', { method: 'PUT', body: { ...(url.value.trim() ? { url: url.value.trim() } : {}), ...(secret.value ? { secret: secret.value } : {}) } }); paintStatus(r.status); url.value = secret.value = ''; toast('Saved — now press Test connection', 'ok'); } catch (e) { toast(e.message, 'error'); } } }),
        btn('Test connection', { variant: 'ghost', onClick: async () => { try { const r = await api('/creator/sheets/test', { method: 'POST', body: {} }); toast(r.message, 'ok'); } catch (e) { toast(e.message, 'error'); } refresh(); } }),
        btn('Send everything now', { variant: 'ghost', onClick: async () => { try { const r = await api('/creator/sheets/resync', { method: 'POST', body: {} }); toast(r.message, 'ok'); } catch (e) { toast(e.message, 'error'); } refresh(); } }))),
    h('div', { class: 'card stack' }, h('h3', null, 'Setup in 2 minutes'),
      h('ol', { class: 'stack sm', style: { paddingLeft: '1.2rem', margin: 0 } },
        h('li', null, 'Create a Google Sheet, then open ', h('b', null, 'Extensions › Apps Script'), '.'),
        h('li', null, 'Press the button below to copy the script, paste it over the sample code, and change ', h('code', null, 'SECRET'), ' to a long random phrase.'),
        h('li', null, h('b', null, 'Deploy › New deployment › Web app'), ' — Execute as ', h('b', null, 'Me'), ', access ', h('b', null, 'Anyone'), '. Authorize, then copy the Web App URL.'),
        h('li', null, 'Paste the URL and the same secret above, press ', h('b', null, 'Save'), ' then ', h('b', null, 'Test connection'), '. Tabs ', h('b', null, 'Accounts'), ', ', h('b', null, 'Records'), ', ', h('b', null, 'PublicLog'), ' and ', h('b', null, 'Creator'), ' are created for you, and profile photos stay in private Supabase Storage; Google Sheets receives metadata only.')),
      h('div', { class: 'row' }, btn('Copy Apps Script', { variant: 'primary', onClick: async () => copyText((await api('/creator/apps-script')).code) })),
      h('div', { class: 'notice' }, h('b', null, 'About passwords: '), 'passwords and password hashes are not stored in Google Sheets. Authentication data remains in the app database. Use “Password” in Accounts to reset a students password when needed.')));
}

/* ====================================================================== security */
async function security() {
  const cur = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' }), nw = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' }), cf = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const { audit } = await api('/creator/audit');
  return h('div', { class: 'stack lg' }, pageHead('Security', 'Creator password & activity'),
    h('div', { class: 'card stack' }, h('h3', null, 'Change creator password'), h('div', { class: 'form-grid' }, field('Current password', cur), h('span'), field('New password', nw, { hint: 'At least 8 characters with a letter and a number' }), field('Confirm new password', cf)),
      h('div', { class: 'row' }, btn('Update password', { variant: 'primary', onClick: async () => { if (nw.value !== cf.value) return toast('Passwords do not match', 'error'); try { await api('/creator/password', { method: 'PUT', body: { current: cur.value, password: nw.value } }); toast('Password updated', 'ok'); cur.value = nw.value = cf.value = ''; } catch (e) { toast(e.message, 'error'); } } }))),
    h('div', { class: 'card stack' }, h('h3', null, 'Recent creator activity'), audit.length ? wrap(th(['When', 'Action', 'Detail']), h('tbody', null, audit.map((a) => h('tr', null, h('td', null, fmtDateTime(a.ts)), h('td', null, a.action), h('td', { class: 'muted' }, a.detail))))) : empty('No activity yet.')));
}

const TAB_FNS = { overview, accounts, calculations, page: creatorPage, site, syllabus, sheet, security };
