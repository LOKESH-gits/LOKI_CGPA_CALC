// LOKI_CGPA CALC (browser edition) — bootstrap, theme, header/footer, intro animation and hash router.
// Routes are plain hash names (#gpa, #gpa-grades, #creator-accounts …) so they work inside a published page.
import { h, btn, toggle, toast, avatar } from './ui.js';
import { state, api, refreshMe, refreshConfig, isUser, isCreator, navigate } from './store.js';
import { homeView, aboutView } from './views/home.js';
import { gpaFormView, gpaGradesView, cgpaFormView, resultView, thanksView } from './views/calc.js';
import { loginView, signupView } from './views/auth.js';
import { dashboardView, recordsView, profileView } from './views/account.js';
import { studioView } from './views/studio.js';

const ROUTES = {
  home: { fn: homeView, title: 'GPA & CGPA calculator' },
  gpa: { fn: ({ sub }) => (sub === 'grades' ? gpaGradesView() : gpaFormView()), title: 'GPA calculator' },
  cgpa: { fn: cgpaFormView, title: 'CGPA calculator' },
  result: { fn: resultView, title: 'Your result' },
  thanks: { fn: thanksView, title: 'Thank you' },
  about: { fn: aboutView, title: 'Creator' },
  login: { fn: loginView, title: 'Login' },
  signup: { fn: signupView, title: 'Create account' },
  dashboard: { fn: dashboardView, role: 'user', title: 'Dashboard' },
  records: { fn: recordsView, role: 'user', title: 'Saved calculations' },
  profile: { fn: profileView, role: 'user', title: 'My profile' },
  creator: { fn: studioView, role: 'creator', title: 'Creator Studio' },
};

/* ------------------------------------------------------------------ theme */
const root = document.documentElement;
function applyTheme(t, remember = true) {
  root.dataset.theme = t;
  if (remember) { try { localStorage.setItem('lcc_theme', t); } catch { /* ignore */ } }
}
(function initTheme() {
  const host = root.getAttribute('data-theme');
  if (host === 'light' || host === 'dark') return applyTheme(host, false);
  let saved = null;
  try { saved = localStorage.getItem('lcc_theme'); } catch { /* ignore */ }
  applyTheme(saved === 'light' || saved === 'dark' ? saved : matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark', false);
})();

/* -------------------------------------------------------------- backdrop */
function floaters() {
  const host = document.getElementById('floaters');
  const words = ['A+', 'GPA', '10', 'O', 'CGPA', 'B+', '9', '%', 'A', '8'];
  for (let i = 0; i < 12; i++) {
    host.append(h('span', { class: 'floater', style: { left: `${Math.random() * 96}%`, fontSize: `${14 + Math.random() * 30}px`, animationDuration: `${26 + Math.random() * 30}s`, animationDelay: `-${Math.random() * 40}s` } }, words[i % words.length]));
  }
}

/* ----------------------------------------------------------------- intro */
function playIntro() {
  if (document.querySelector('.intro')) return;
  const { introLine1, introLine2 } = state.config.site;
  const logo = '<LB/>'.split('').map((c, i) => h('span', { style: { '--i': i } }, c));
  // every word is an unbreakable group of characters that rise one after another
  const rise = (text, base, step) => {
    let n = 0;
    return String(text).split(' ').map((w, wi, arr) => [
      h('span', { class: 'iw' }, w.split('').map((c) => h('span', { class: 'ic', style: { '--cd': (base + step * n++).toFixed(2) + 's' } }, c))),
      wi < arr.length - 1 ? (n++, ' ') : null,
    ]).flat();
  };
  const glyphs = ['A+', 'A', 'B+', '10', '9', '8.9', 'Σ', 'GPA', 'CGPA', '%', '✦', 'O', '9.5', 'λ'];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const motes = Array.from({ length: 26 }, (_, i) => h('i', { style: {
    '--x': rnd(2, 96).toFixed(1) + '%', '--s': rnd(.7, 1.7).toFixed(2), '--dl': rnd(0, 3.2).toFixed(2) + 's', '--dur': rnd(4, 8).toFixed(1) + 's',
    '--c': ['#ffb43b', '#2ee6c5', '#8b7bff', '#ff7a6b'][i % 4] } }, glyphs[i % glyphs.length]));
  const pct = h('span', { class: 'intro-pct' }, '0');
  let timer, raf;
  const end = () => { clearTimeout(timer); cancelAnimationFrame(raf); el.classList.add('out'); setTimeout(() => el.remove(), 1100); };
  const skip = btn('Skip ›', { variant: 'ghost', size: 'sm', onClick: end });
  skip.classList.add('intro-skip');
  const el = h('div', { class: 'intro', role: 'presentation' },
    h('div', { class: 'intro-fx', 'aria-hidden': 'true' }, h('div', { class: 'intro-grid' }), h('div', { class: 'intro-beam' }), h('div', { class: 'intro-motes' }, motes)),
    h('div', { class: 'intro-inner' },
      h('div', { class: 'intro-mark' },
        h('div', { class: 'intro-orbits', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
        h('div', { class: 'intro-burst', 'aria-hidden': 'true' }, h('i'), h('i')),
        h('div', { class: 'intro-logo', 'aria-label': 'LB' }, logo)),
      h('div', { class: 'intro-name' }, state.config.site.name),
      h('div', { class: 'intro-line l1' }, h('span', { class: 'iline' }, rise(introLine1, 1.25, .04))),
      h('div', { class: 'intro-line l2' }, h('span', { class: 'iline' }, rise(introLine2, 2.1, .022))),
      h('div', { class: 'intro-bar' }, h('i')),
      h('div', { class: 'intro-meta' }, 'Loading your grade engine · ', pct, '%')),
    skip);
  document.body.append(el);
  const t0 = performance.now(), DUR = 4300;
  const tick = (t) => { const p = Math.min(1, (t - t0) / DUR); pct.textContent = String(Math.round(100 * (1 - Math.pow(1 - p, 2.2)))); if (p < 1) raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  el.addEventListener('pointermove', (e) => { el.style.setProperty('--mx', ((e.clientX / innerWidth - .5) * 2).toFixed(3)); el.style.setProperty('--my', ((e.clientY / innerHeight - .5) * 2).toFixed(3)); });
  timer = setTimeout(end, 5200);
}
window.addEventListener('lcc:intro', playIntro);

/* ---------------------------------------------------------------- header */
const app = document.getElementById('app');
let header, nav, view, footer;

function buildShell() {
  header = h('header', { class: 'topbar glass' });
  view = h('main', { class: 'main', id: 'view', tabindex: '-1' });
  footer = h('footer', { class: 'footer glass' });
  app.replaceChildren(header, view, footer);
  updateChrome();
}

const parse = () => {
  const raw = location.hash.replace(/^#/, '').split('?')[0];
  const i = raw.indexOf('-');
  const key = (i < 0 ? raw : raw.slice(0, i)) || 'home';
  return { key, sub: i < 0 ? '' : raw.slice(i + 1) };
};

function updateChrome() {
  const route = parse().key;
  const link = (href, label, key) => h('a', { href, class: route === key ? 'active' : '' }, label);
  nav = h('nav', { class: 'nav glass', 'aria-label': 'Main' },
    link('#home', 'Home', 'home'), link('#gpa', 'GPA', 'gpa'), link('#cgpa', 'CGPA', 'cgpa'), link('#about', 'Creator', 'about'),
    isUser() ? link('#dashboard', 'Dashboard', 'dashboard') : null, isCreator() ? link('#creator-overview', 'Studio', 'creator') : null);
  const themeToggle = toggle(root.dataset.theme === 'light', (on) => applyTheme(on ? 'light' : 'dark'), 'Light theme');
  themeToggle.title = 'Dark / light theme';
  let who;
  if (isUser()) who = h('a', { href: '#dashboard', title: 'My account', class: 'row', style: { gap: '.5rem' } }, avatar(state.me.user, 'sm'), h('span', { class: 'hide-sm small' }, state.me.user.name.split(' ')[0]));
  else if (isCreator()) who = btn('Studio', { variant: 'primary', size: 'sm', href: '#creator-overview' });
  else who = btn('Login', { variant: 'primary', size: 'sm', href: '#login' });
  const menu = btn('☰', { variant: 'ghost', size: 'sm', onClick: () => nav.classList.toggle('open') });
  menu.classList.add('menu-btn');
  menu.setAttribute('aria-label', 'Menu');
  header.replaceChildren(
    h('a', { class: 'brand', href: '#home' }, h('span', { class: 'brand-mark' }, '<LB/>'), h('span', null, state.config.site.name, h('small', null, 'BY LOKESH B'))),
    nav, h('div', { class: 'nav-right' }, themeToggle, who, menu));
  nav.addEventListener('click', () => nav.classList.remove('open'));
  footer.replaceChildren(
    h('span', null, `© ${new Date().getFullYear()} ${state.config.site.name} · crafted by `, h('b', null, 'LOKESH B'), ' ', h('span', { class: 'mono' }, '<LB/>')),
    h('span', { class: 'row gap' },
      state.config.persistent === false ? h('span', { class: 'chip warn', title: 'This browser blocks storage, so accounts and saved results disappear when the page closes.' }, 'Storage blocked: data not kept') : h('span', { class: 'chip', title: 'Accounts and saved results live in this browser on this device.' }, 'Saved in this browser'),
      h('a', { href: '#about' }, 'About the creator'),
      isCreator() ? h('a', { href: '#creator-overview' }, 'Creator Studio') : h('a', { href: '#login-creator' }, 'Creator login'),
      h('a', { href: '#home', onclick: (e) => { e.preventDefault(); window.dispatchEvent(new Event('lcc:intro')); } }, 'Replay intro')));
}
window.addEventListener('lcc:auth', updateChrome);

/* ---------------------------------------------------------------- router */
let token = 0;
const go = (hash) => { location.replace(hash); };

async function render() {
  const my = ++token;
  const { key, sub } = parse();
  const r = ROUTES[key];
  updateChrome();
  if (!r) { view.replaceChildren(h('div', { class: 'card empty' }, h('div', { class: 'big' }, '404'), h('p', null, 'That page does not exist.'), h('p', null, btn('Go home', { variant: 'primary', href: '#home' })))); return; }
  if (r.role === 'user' && !isUser()) {
    if (isCreator()) { toast('Open an account from Creator Studio › Accounts to view its dashboard.'); return go('#creator-accounts'); }
    state.next = location.hash;
    return go('#login');
  }
  if (r.role === 'creator' && !isCreator()) { state.next = location.hash; return go('#login-creator'); }
  state.params = { role: key === 'login' && sub === 'creator' ? 'creator' : '', next: state.next };
  document.title = `${r.title} — ${state.config.site.name}`;
  view.replaceChildren(h('div', { class: 'stack' }, h('div', { class: 'skeleton', style: { height: '180px' } }), h('div', { class: 'skeleton', style: { height: '260px' } })));
  try {
    const el = await r.fn({ sub, q: state.params });
    if (my !== token) return;
    const parts = [];
    if (isUser() && state.me.imp) {
      parts.push(h('div', { class: 'banner glass warn' },
        h('span', null, '👁  Creator mode — you are viewing ', h('b', null, state.me.user.name), "'s account. Changes you make are saved to it."),
        btn('Return to Creator Studio', { variant: 'primary', size: 'sm', onClick: async () => { await api('/auth/return-to-creator', { method: 'POST', body: {} }); await refreshMe(); window.dispatchEvent(new Event('lcc:auth')); navigate('#creator-accounts'); } })));
    }
    parts.push(el);
    view.replaceChildren(...parts);
    view.classList.remove('view-enter'); void view.offsetWidth; view.classList.add('view-enter');
    window.scrollTo({ top: 0 });
  } catch (e) {
    if (my !== token) return;
    console.error(e);
    view.replaceChildren(h('div', { class: 'card empty' }, h('div', { class: 'big' }, '⚠'), h('h3', null, 'Something went wrong'), h('p', null, e.message || 'Please try again.'), h('p', null, btn('Back home', { variant: 'primary', href: '#home' }))));
  }
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  floaters();
  try { await refreshConfig(); } catch (e) {
    app.replaceChildren(h('div', { class: 'main' }, h('div', { class: 'card empty' }, h('div', { class: 'big' }, '⚠'), h('h3', null, 'Could not start'), h('p', null, e.message))));
    return;
  }
  await refreshMe();
  buildShell();
  window.addEventListener('hashchange', render);
  await render();
  playIntro();
}
boot();
