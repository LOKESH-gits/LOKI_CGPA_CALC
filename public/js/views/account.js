// Account holder area: dashboard, saved calculations and profile (with photo upload).
import { h, btn, field, toast, openModal, confirmDialog, avatar, ring, lineChart, fileToDataUrl, fmtDate, revealOnScroll } from '../ui.js';
import { state, api, refreshMe, navigate, clearDraft } from '../store.js';
import { shell, pageHead, identityFields } from '../components.js';
import { planner } from './calc.js';
import { deriveFromGpaRecords, semCredits, round2, toPercent } from '../calc.js';

const fmt = (n) => Number(n).toFixed(2);
const emitAuth = () => window.dispatchEvent(new Event('lcc:auth'));

function accountShell(active, content) {
  const u = state.me.user;
  const who = h('div', { class: 'who' }, avatar(u), h('div', { style: { minWidth: 0 } }, h('b', null, u.name), h('small', null, `${u.dept} · ${state.config.years[u.year - 1] || ''}`)));
  const logout = h('button', { class: 'item', type: 'button', onclick: async () => {
    await api('/auth/logout', { method: 'POST', body: {} }); clearDraft(); await refreshMe(); emitAuth(); toast('Logged out'); navigate('#/');
  } }, h('span', { class: 'glyph' }, '⏻'), 'Log out');
  return shell({
    who, active, content, footer: logout,
    items: [
      { key: 'dashboard', href: '#/dashboard', glyph: '◧', label: 'Dashboard' }, { key: 'records', href: '#/records', glyph: '☰', label: 'Saved calculations' },
      { key: 'gpa', href: '#/gpa', glyph: 'Σ', label: 'GPA calculator' }, { key: 'cgpa', href: '#/cgpa', glyph: '∑', label: 'CGPA calculator' },
      { key: 'profile', href: '#/profile', glyph: '☺', label: 'My profile' },
    ],
  });
}

/* ---------------------------------------------------------- record pieces */
export function recordDetail(r) {
  if (r.type === 'gpa') {
    return h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, ['Subject', 'Cr', 'Grade', 'GP'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
      h('tbody', null, r.rows.map((x) => h('tr', { style: x.credits === 0 ? { opacity: .55 } : null }, h('td', null, x.title), h('td', { class: 'num' }, x.credits), h('td', { class: 'num' }, x.grade || '—'), h('td', { class: 'num' }, x.gp ?? '—'))))));
  }
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', null, h('tr', null, ['Semester', 'GPA', 'Credits'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
    h('tbody', null, r.semRows.map((x) => h('tr', null, h('td', null, `Semester ${x.sem}`), h('td', { class: 'num' }, fmt(x.gpa)), h('td', { class: 'num' }, x.credits))))));
}

function recordCard(r, { onDeleted }) {
  const isGpa = r.type === 'gpa';
  return h('div', { class: 'card sm stack' },
    h('div', { class: 'row between' },
      h('span', { class: 'chip ' + (isGpa ? 'accent' : 'teal') }, isGpa ? `GPA · Semester ${r.semester}` : `CGPA · ${r.semRows.length} sem`), h('span', { class: 'muted small' }, fmtDate(r.createdAt))),
    h('div', { class: 'row between' },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, fmt(r.value)), h('div', { class: 's' }, isGpa ? `${r.credits} credits` : `${r.percent}% equivalent`)),
      h('div', { class: 'row' },
        btn('View', { variant: 'ghost', size: 'sm', onClick: () => { const m = openModal({ title: isGpa ? `Semester ${r.semester} · GPA ${fmt(r.value)}` : `CGPA ${fmt(r.value)}`, wide: true, body: recordDetail(r), actions: [btn('Close', { variant: 'primary', onClick: () => m.close() })] }); } }),
        btn('Delete', { variant: 'danger', size: 'sm', onClick: async () => { if (await confirmDialog({ title: 'Delete this calculation?', text: 'This cannot be undone.', confirmText: 'Delete', danger: true })) { await api(`/records/${r.id}`, { method: 'DELETE' }); toast('Deleted'); onDeleted(); } } }))));
}

/* -------------------------------------------------------------- dashboard */
export async function dashboardView() {
  const u = state.me.user;
  const { records } = await api('/records');
  const dv = deriveFromGpaRecords(records);
  const cgpaRecs = records.filter((r) => r.type === 'cgpa');
  const lastCgpa = cgpaRecs[0];

  const header = h('div', { class: 'card row between', style: { gap: '1.2rem' } },
    h('div', { class: 'row gap' }, avatar(u, 'lg'),
      h('div', { class: 'stack sm' }, h('span', { class: 'eyebrow' }, 'Account holder'), h('h2', null, `Hello, ${u.name.split(' ')[0]}`),
        h('div', { class: 'row' }, h('span', { class: 'chip mono' }, u.regNo), h('span', { class: 'chip teal' }, u.dept), h('span', { class: 'chip' }, state.config.years[u.year - 1])))),
    h('div', { class: 'row' }, btn('New GPA', { variant: 'primary', href: '#/gpa' }), btn('New CGPA', { href: '#/cgpa' })));

  let body;
  if (!records.length) {
    body = h('div', { class: 'card empty' }, h('div', { class: 'big' }, '📊'), h('h3', null, 'Nothing saved yet'),
      h('p', null, 'Calculate a semester GPA and choose “Save this calculation” — it will show up here with your trend and CGPA.'),
      h('p', { class: 'row center' }, btn('Calculate GPA', { variant: 'primary', href: '#/gpa' }), btn('Calculate CGPA', { href: '#/cgpa' })));
  } else {
    const rg = dv.semRows.length ? ring(dv.value, 10, { label: 'CGPA · saved GPAs', size: 210 }) : null;
    const entered = new Set(dv.semRows.map((r) => r.sem));
    let remaining = 0;
    for (let s = 1; s <= 8; s++) if (!entered.has(s)) remaining += semCredits(state.config.syllabus[u.dept]?.sems?.[s]);
    const plan = dv.semRows.length ? planner({ points: dv.points, credits: dv.credits, remaining: round2(remaining) }) : null;
    const tile = (k, v, s) => h('div', { class: 'card sm stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), s ? h('div', { class: 's' }, s) : null);
    body = h('div', { class: 'stack lg' },
      h('div', { class: 'grid g2' },
        h('div', { class: 'card stack', style: { alignItems: 'center', textAlign: 'center' } },
          rg || h('div', { class: 'empty' }, 'Save a GPA to see your CGPA here.'), h('p', { class: 'muted small' }, 'Calculated from the latest saved GPA of each semester, weighted by credits.')),
        h('div', { class: 'grid g2', style: { alignContent: 'start' } },
          tile('Equivalent %', dv.semRows.length ? `${toPercent(dv.value)}%` : '—', '(CGPA − 0.5) × 10'), tile('Credits counted', dv.credits || '—'),
          tile('Semesters saved', `${dv.semRows.length} / 8`), tile('Saved results', records.length, `${records.filter((r) => r.type === 'gpa').length} GPA · ${cgpaRecs.length} CGPA`),
          lastCgpa ? h('div', { class: 'card sm stat', style: { gridColumn: '1 / -1' } }, h('div', { class: 'k' }, 'Last CGPA calculation'), h('div', { class: 'v' }, fmt(lastCgpa.value)), h('div', { class: 's' }, `${fmtDate(lastCgpa.createdAt)} · ${lastCgpa.percent}%`)) : null)),
      dv.semRows.length ? h('div', { class: 'card stack reveal' }, h('div', { class: 'row between' }, h('h3', null, 'GPA by semester'), h('span', { class: 'chip' }, 'out of 10')), lineChart(dv.semRows.map((r) => ({ x: `S${r.sem}`, y: r.gpa })))) : null,
      plan,
      h('div', { class: 'stack' }, h('div', { class: 'row between' }, h('h3', null, 'Recent saves'), btn('See all', { variant: 'ghost', size: 'sm', href: '#/records' })),
        h('div', { class: 'grid g2' }, records.slice(0, 4).map((r) => recordCard(r, { onDeleted: () => navigate('#/dashboard') })))));
    requestAnimationFrame(() => rg?.play());
  }
  const root = accountShell('dashboard', h('div', { class: 'stack lg' }, header, body));
  requestAnimationFrame(() => revealOnScroll(root));
  return root;
}

/* ---------------------------------------------------------------- records */
export async function recordsView() {
  const { records } = await api('/records');
  let filter = 'all';
  const host = h('div');
  const seg = h('div', { class: 'seg' });
  const paint = () => {
    seg.replaceChildren(...[['all', 'All'], ['gpa', 'GPA'], ['cgpa', 'CGPA']].map(([k, l]) => h('button', { class: filter === k ? 'active' : '', type: 'button', onclick: () => { filter = k; paint(); } }, l)));
    const list = records.filter((r) => filter === 'all' || r.type === filter);
    host.replaceChildren(list.length ? h('div', { class: 'grid g2' }, list.map((r) => recordCard(r, { onDeleted: () => navigate('#/records') })))
      : h('div', { class: 'card empty' }, h('div', { class: 'big' }, '🗂'), h('p', null, 'No saved calculations here yet.'), h('p', null, btn('Calculate now', { variant: 'primary', href: '#/gpa' }))));
  };
  paint();
  return accountShell('records', h('div', { class: 'stack lg' }, pageHead('Saved', 'Your saved calculations', `${records.length} saved so far`), seg, host));
}

/* ---------------------------------------------------------------- profile */
export function profileView() {
  const u = state.me.user;
  let pending = null;

  /* photo */
  const avatarHost = h('div');
  const paintAvatar = (src) => avatarHost.replaceChildren(avatar({ ...u, photo: src ?? u.photo }, 'xl'));
  paintAvatar();
  const picker = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif,image/heic', hidden: true });
  const photoActions = h('div', { class: 'row' });
  const paintPhotoActions = () => photoActions.replaceChildren(
    btn(pending ? 'Choose another' : 'Choose photo', { variant: pending ? 'ghost' : 'primary', onClick: () => picker.click() }),
    pending ? btn('Save photo', { variant: 'primary', onClick: async () => { await api('/me/profile', { method: 'PUT', body: { photo: pending } }); pending = null; await refreshMe(); emitAuth(); toast('Photo updated', 'ok'); navigate('#/profile'); } }) : null,
    pending ? btn('Cancel', { variant: 'ghost', onClick: () => { pending = null; paintAvatar(); paintPhotoActions(); } }) : null,
    !pending && u.photo ? btn('Remove', { variant: 'danger', size: 'sm', onClick: async () => { await api('/me/profile', { method: 'PUT', body: { photo: '' } }); await refreshMe(); emitAuth(); toast('Photo removed'); navigate('#/profile'); } }) : null);
  picker.addEventListener('change', async () => {
    const f = picker.files[0]; picker.value = '';
    if (!f) return;
    try { pending = await fileToDataUrl(f, 320); paintAvatar(pending); paintPhotoActions(); } catch (e) { toast(e.message, 'error'); }
  });
  paintPhotoActions();

  /* details */
  const id = identityFields(u, { semester: false });
  const email = h('input', { class: 'input', type: 'email', value: u.email || '', maxlength: 80, placeholder: 'you@example.com' });
  const phone = h('input', { class: 'input', type: 'tel', value: u.phone || '', maxlength: 16, placeholder: '+91 …' });
  const bio = h('textarea', { class: 'textarea', maxlength: 200, placeholder: 'A line about you (optional)' }, u.bio || '');
  const profilePublic = h('input', { type: 'checkbox', checked: u.profilePublic === true });
  const counter = h('span', { class: 'muted small' }, `${bio.value.length}/200`);
  bio.addEventListener('input', () => (counter.textContent = `${bio.value.length}/200`));
  const save = btn('Save changes', { variant: 'primary', onClick: async () => {
    if (!id.validate()) return;
    try {
      await api('/me/profile', { method: 'PUT', body: { ...id.get(), email: email.value, phone: phone.value, bio: bio.value, profilePublic: profilePublic.checked } });
      await refreshMe(); emitAuth(); toast('Profile saved', 'ok'); navigate('#/profile');
    } catch (e) { toast(e.message, 'error'); }
  } });

  /* password */
  const cur = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', maxlength: 72 });
  const nw = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', maxlength: 72 });
  const cf = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', maxlength: 72 });
  const f1 = field('Current password', cur), f2 = field('New password', nw, { hint: 'At least 8 characters with a letter and a number' }), f3 = field('Confirm new password', cf);
  const changePw = btn('Update password', { onClick: async () => {
    [f1, f2, f3].forEach((f) => f.setError(''));
    if (nw.value !== cf.value) return f3.setError('Passwords do not match');
    try { await api('/me/password', { method: 'PUT', body: { current: cur.value, password: nw.value } }); toast('Password updated', 'ok'); cur.value = nw.value = cf.value = ''; }
    catch (e) { (e.status === 403 ? f1 : f2).setError(e.message); }
  } });

  const del = btn('Delete my account', { variant: 'danger', size: 'sm', onClick: () => {
    const pw = h('input', { class: 'input', type: 'password', placeholder: 'Your password' });
    const m = openModal({ title: 'Delete your account?', body: h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'This permanently removes your profile and every saved calculation.'), field('Confirm with your password', pw)),
      actions: [btn('Cancel', { variant: 'ghost', onClick: () => m.close() }), btn('Delete everything', { variant: 'danger', onClick: async () => {
        try { await api('/me', { method: 'DELETE', body: { password: pw.value } }); m.close(); clearDraft(); await refreshMe(); emitAuth(); toast('Account deleted'); navigate('#/'); } catch (e) { toast(e.message, 'error'); }
      } })] });
  } });

  const content = h('div', { class: 'stack lg' },
    pageHead('Profile', 'Your profile', 'Your private account details stay private. Choose whether your photo and short bio appear in the public student directory.'),
    h('div', { class: 'card row gap' }, avatarHost, h('div', { class: 'stack' }, h('h3', null, u.name), h('div', { class: 'muted small' }, `@${u.username} · member since ${fmtDate(u.createdAt)}`), picker, photoActions, h('div', { class: 'hint muted small' }, 'JPEG, PNG or WebP — it is cropped to a square automatically.'))),
    h('div', { class: 'card stack' }, h('h3', null, 'Details'), id.el,
      h('div', { class: 'form-grid' }, field('Email', email), field('Phone', phone), h('div', { class: 'full' }, field('About you', bio, { hint: counter }))),
      h('label', { class: 'row', style: { alignItems: 'center', gap: '.65rem' } }, profilePublic, h('span', null, 'Show my name, department, year, photo and bio in the public student directory')),
      h('p', { class: 'muted small' }, 'Your register number, email, phone, GPA/CGPA records and account details are never shown publicly.'), h('div', { class: 'row' }, save)),
    h('div', { class: 'card stack' }, h('h3', null, 'Change password'), h('div', { class: 'form-grid' }, f1, h('span'), f2, f3), h('div', { class: 'row' }, changePw)),
    h('div', { class: 'card stack' }, h('h3', null, 'Danger zone'), h('p', { class: 'muted small' }, 'Deleting your account removes your saved calculations for good.'), h('div', { class: 'row' }, del)));
  return accountShell('profile', content);
}
