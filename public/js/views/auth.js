// Login (account holder / creator) and sign-up. After either, a calculation the visitor chose to save is stored.
import { h, btn, field, toast } from '../ui.js';
import { state, api, refreshMe, navigate, query, getDraft, patchDraft, isUser, isCreator } from '../store.js';
import { identityFields, pageHead } from '../components.js';

const emitAuth = () => window.dispatchEvent(new Event('lcc:auth'));

/** Saves the calculation the visitor said "save" to, once an account exists. */
export async function flushPendingSave() {
  const d = getDraft();
  if (!d?.pendingSave || !d.result) return false;
  const body = d.kind === 'gpa'
    ? { type: 'gpa', form: d.form, grades: d.grades, titles: d.titles, customs: d.customs }
    : { type: 'cgpa', form: d.form, semesters: d.semesters };
  try {
    await api('/records', { method: 'POST', body });
    patchDraft({ saved: true, pendingSave: false });
    return true;
  } catch (e) { toast(`Account ready, but the calculation could not be saved: ${e.message}`, 'error'); patchDraft({ pendingSave: false }); return false; }
}

function passwordField(label, { autocomplete = 'current-password', hint } = {}) {
  const input = h('input', { class: 'input', type: 'password', autocomplete, placeholder: '••••••••', maxlength: 72 });
  const eye = btn('Show', { variant: 'ghost', size: 'sm', onClick: () => { const on = input.type === 'password'; input.type = on ? 'text' : 'password'; eye.textContent = on ? 'Hide' : 'Show'; } });
  const f = field(label, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, input, eye), { hint });
  f.input = input;
  f.control = input;
  return f;
}

export function loginView() {
  if (isUser() && !state.me.imp) { location.replace('#/dashboard'); return h('div'); }
  const q = query();
  let role = q.role === 'creator' ? 'creator' : 'user';
  const user = h('input', { class: 'input', autocomplete: 'username', placeholder: 'your username', maxlength: 24, autocapitalize: 'none', spellcheck: 'false' });
  const fu = field('Username', user);
  const fp = passwordField('Password');
  const err = h('div', { class: 'err', style: { color: 'var(--danger)', fontWeight: 600 }, role: 'alert' });
  const title = h('h2');
  const sub = h('p', { class: 'muted' });
  const signupLink = h('p', { class: 'muted small center' });
  const seg = h('div', { class: 'seg', role: 'tablist' });
  const sbtn = h('button', { class: 'btn btn-primary btn-lg btn-block', type: 'submit' });

  const paint = () => {
    title.textContent = role === 'creator' ? 'Creator login' : 'Welcome back';
    sub.textContent = role === 'creator' ? 'Full control of accounts, content, syllabus and the Google Sheet.' : 'Log in to see your saved GPA, CGPA and dashboard.';
    seg.replaceChildren(
      h('button', { type: 'button', class: role === 'user' ? 'active' : '', onclick: () => { role = 'user'; paint(); } }, 'Account holder'),
      h('button', { type: 'button', class: role === 'creator' ? 'active' : '', onclick: () => { role = 'creator'; paint(); } }, 'Creator'));
    signupLink.replaceChildren(role === 'user' ? h('span', null, 'New here? ', h('a', { href: '#/signup' }, 'Create an account')) : h('span', null, 'Creator access is private to LOKESH B.'));
    sbtn.textContent = role === 'creator' ? 'Enter Creator Studio' : 'Log in';
    err.textContent = '';
  };
  paint();

  const submit = async (e) => {
    e?.preventDefault();
    err.textContent = '';
    if (!user.value.trim() || !fp.input.value) { err.textContent = 'Enter your username and password.'; return; }
    try {
      await api('/auth/login', { method: 'POST', body: { username: user.value, password: fp.input.value, role } });
      await refreshMe(); emitAuth();
      if (role === 'creator') return navigate(q.next && q.next.startsWith('#/creator') ? q.next : '#/creator');
      if (await flushPendingSave()) { toast('Saved to your account', 'ok'); return navigate('#/thanks'); }
      toast(`Welcome back, ${state.me.user.name.split(' ')[0]}!`, 'ok');
      navigate(q.next && /^#\/[\w/-]*$/.test(q.next) ? q.next : '#/dashboard');
    } catch (ex) { err.textContent = ex.message; }
  };
  const form = h('form', { class: 'stack', onsubmit: submit, novalidate: true }, fu, fp, err, sbtn, signupLink);

  const pend = getDraft()?.pendingSave;
  return h('div', { class: 'auth-wrap' },
    h('div', { class: 'auth-side' }, h('span', { class: 'eyebrow' }, 'LOKI_CGPA CALC'), h('h1', null, 'Pick up', h('br'), 'where you ', h('span', { class: 'grad' }, 'left off')),
      [['Saved GPA & CGPA', 'Every calculation you saved, in one dashboard.'], ['Auto-filled CGPA', 'Semesters you saved are filled in for you.'], ['Profile & photo', 'Keep your details and picture up to date.']].map(([t, d]) => h('div', { class: 'perk' }, h('span', { class: 'dot' }, '✓'), h('div', null, h('b', null, t), h('div', { class: 'muted small' }, d))))),
    h('div', { class: 'card stack' }, pend ? h('div', { class: 'notice' }, 'Log in and your calculation will be saved to your account.') : null, seg, title, sub, form));
}

export function signupView() {
  if (isUser() && !state.me.imp) { location.replace('#/dashboard'); return h('div'); }
  if (isCreator()) { location.replace('#/creator/accounts'); return h('div'); }
  const d = getDraft();
  const q = query();
  const pend = q.save === '1' && d?.result;
  if (pend) patchDraft({ pendingSave: true });
  if (!state.config.site.allowSignups) return h('div', { class: 'page-narrow card empty' }, h('div', { class: 'big' }, '🔒'), h('h3', null, 'Sign-ups are paused'), h('p', null, 'The creator has switched off new accounts for now.'), h('p', null, btn('Back home', { href: '#/' })));

  const id = identityFields(d?.form || {}, { semester: false });
  const username = h('input', { class: 'input', autocomplete: 'username', placeholder: 'choose a username', maxlength: 24, autocapitalize: 'none', spellcheck: 'false' });
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'email', placeholder: 'optional', maxlength: 80 });
  const fu = field('Username', username, { hint: '3–24 letters, numbers, dot or underscore' });
  const fe = field('Email (optional)', email);
  const fp = passwordField('Password', { autocomplete: 'new-password', hint: 'At least 8 characters with a letter and a number' });
  const fc = passwordField('Confirm password', { autocomplete: 'new-password' });
  const err = h('div', { class: 'err', style: { color: 'var(--danger)', fontWeight: 600 }, role: 'alert' });

  const create = btn(pend ? 'Create account & save' : 'Create my account', {
    variant: 'primary', size: 'lg', block: true,
    onClick: async () => {
      err.textContent = ''; [fu, fp, fc].forEach((f) => f.setError(''));
      let ok = id.validate();
      const u = username.value.trim().toLowerCase();
      if (!/^[a-z0-9_.]{3,24}$/.test(u)) { fu.setError('Use 3–24 letters, numbers, dot or underscore'); ok = false; }
      const pw = fp.input.value;
      if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) { fp.setError('At least 8 characters with a letter and a number'); ok = false; }
      if (fc.input.value !== pw) { fc.setError('Passwords do not match'); ok = false; }
      if (!ok) return;
      try {
        await api('/auth/signup', { method: 'POST', body: { ...id.get(), username: u, password: pw, email: email.value } });
        await refreshMe(); emitAuth();
        if (await flushPendingSave()) { toast('Account created and calculation saved', 'ok'); return navigate('#/thanks'); }
        toast('Account created — welcome!', 'ok');
        navigate('#/dashboard');
      } catch (ex) { err.textContent = ex.message; if (ex.status === 409) fu.setError(ex.message); }
    },
  });

  return h('div', { class: 'page-narrow stack lg' },
    pageHead('Account holder', 'Create your account', pend ? 'One quick step: create an account and your calculation is saved to it straight away.' : 'Save every calculation, track your trend and keep a profile with your photo.'),
    pend ? h('div', { class: 'banner glass' }, h('span', null, 'Saving: ', h('b', null, `${d.result.type.toUpperCase()} ${Number(d.result.value).toFixed(2)}`), d.result.type === 'gpa' ? ` · Semester ${d.result.semester}` : ` · ${d.result.semRows.length} semesters`)) : null,
    h('div', { class: 'card stack' },
      h('h3', null, 'About you'), id.el, h('div', { class: 'divider' }),
      h('h3', null, 'Sign-in details'), h('div', { class: 'form-grid' }, fu, fe, fp, fc), err, create),
    h('p', { class: 'muted small center' }, 'Already registered? ', h('a', { href: '#/login' }, 'Log in')));
}
