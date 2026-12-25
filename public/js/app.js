// LOKI_CGPA CALC — bootstrap, theme, header/footer, intro animation and hash router.
import { h, btn, toggle, toast, avatar } from './ui.js';
import { state, api, refreshMe, refreshConfig, isUser, isCreator, navigate, query } from './store.js';
import { homeView, aboutView } from './views/home.js';
import { gpaFormView, gpaGradesView, cgpaFormView, resultView, thanksView } from './views/calc.js';
import { loginView, signupView } from './views/auth.js';
import { dashboardView, recordsView, profileView } from './views/account.js';
import { studioView } from './views/studio.js';
import { profilesView } from './views/profiles.js';

const ROUTES = {
  '': { fn: homeView, title: 'GPA & CGPA calculator' },
  gpa: { fn: ({ sub }) => (sub === 'grades' ? gpaGradesView() : gpaFormView()), title: 'GPA calculator' },
  cgpa: { fn: cgpaFormView, title: 'CGPA calculator' },
  result: { fn: resultView, title: 'Your result' },
  thanks: { fn: thanksView, title: 'Thank you' },
  'creator-profile': { fn: aboutView, title: 'Creator' },
  profiles: { fn: ({ sub }) => profilesView(sub), title: 'Student profiles' },
  login: { fn: loginView, title: 'Login' },
  signup: { fn: signupView, title: 'Create account' },
  dashboard: { fn: dashboardView, role: 'user', title: 'Dashboard' },
  records: { fn: recordsView, role: 'user', title: 'Saved calculations' },
  profile: { fn: profileView, role: 'user', title: 'My profile' },
  creator: { fn: studioView, role: 'creator', title: 'Creator Studio' },
};

/* ------------------------------------------------------------------ theme */
const root = document.documentElement;
function applyTheme(t) {
  root.dataset.theme = t;
  try { localStorage.setItem('lcc_theme', t); } catch { /* ignore */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#e2e7f0' : '#1a1d27');
}
try { applyTheme(localStorage.getItem('lcc_theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')); } catch { applyTheme('dark'); }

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

function updateChrome() {
  const route = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  const link = (href, label, key) => h('a', { href, class: route === key ? 'active' : '' }, label);
  nav = h('nav', { class: 'nav glass', 'aria-label': 'Main' },
    link('#/', 'Home', ''), link('#/gpa', 'GPA', 'gpa'), link('#/cgpa', 'CGPA', 'cgpa'), link('#/profiles', 'Profiles', 'profiles'), link('#/creator-profile', 'Creator', 'creator-profile'),
    isUser() ? link('#/dashboard', 'Dashboard', 'dashboard') : null, isCreator() ? link('#/creator', 'Studio', 'creator') : null);
  const themeToggle = toggle(root.dataset.theme === 'light', (on) => applyTheme(on ? 'light' : 'dark'), 'Light theme');
  themeToggle.title = 'Dark / light theme';
  let who;
  if (isUser()) who = h('a', { href: '#/dashboard', title: 'My account', class: 'row', style: { gap: '.5rem' } }, avatar(state.me.user, 'sm'), h('span', { class: 'hide-sm small' }, state.me.user.name.split(' ')[0]));
  else if (isCreator()) who = btn('Studio', { variant: 'primary', size: 'sm', href: '#/creator' });
  else who = btn('Login', { variant: 'primary', size: 'sm', href: '#/login' });
  const menu = btn('☰', { variant: 'ghost', size: 'sm', onClick: () => nav.classList.toggle('open') });
  menu.classList.add('menu-btn');
  menu.setAttribute('aria-label', 'Menu');
  header.replaceChildren(
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-mark' }, '<LB/>'), h('span', null, state.config.site.name, h('small', null, 'BY LOKESH B'))),
    nav, h('div', { class: 'nav-right' }, themeToggle, who, menu));
  nav.addEventListener('click', () => nav.classList.remove('open'));
  footer.replaceChildren(
    h('span', null, `© ${new Date().getFullYear()} ${state.config.site.name} · crafted by `, h('b', null, 'LOKESH B'), ' ', h('span', { class: 'mono' }, '<LB/>')),
    h('span', { class: 'row gap' },
      h('a', { href: '#/creator-profile' }, 'About the creator'),
      isCreator() ? h('a', { href: '#/creator' }, 'Creator Studio') : h('a', { href: '#/login?role=creator' }, 'Creator login'),
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); window.dispatchEvent(new Event('lcc:intro')); } }, 'Replay intro')));
}
window.addEventListener('lcc:auth', updateChrome);

/* ---------------------------------------------------------------- router */
let token = 0;
const parse = () => {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
  const [key = '', sub = ''] = raw.split('/').filter(Boolean);
  return { key, sub };
};
const go = (hash) => { location.replace(hash); };

async function render() {
  const my = ++token;
  const { key, sub } = parse();
  const r = ROUTES[key];
  updateChrome();
  if (!r) { view.replaceChildren(h('div', { class: 'card empty' }, h('div', { class: 'big' }, '404'), h('p', null, 'That page does not exist.'), h('p', null, btn('Go home', { variant: 'primary', href: '#/' })))); return; }
  if (r.role === 'user' && !isUser()) {
    if (isCreator()) { toast('Open an account from Creator Studio › Accounts to view its dashboard.'); return go('#/creator/accounts'); }
    return go(`#/login?next=${encodeURIComponent(location.hash)}`);
  }
  if (r.role === 'creator' && !isCreator()) return go(`#/login?role=creator&next=${encodeURIComponent(location.hash)}`);
  document.title = `${r.title} — ${state.config.site.name}`;
  view.replaceChildren(h('div', { class: 'stack' }, h('div', { class: 'skeleton', style: { height: '180px' } }), h('div', { class: 'skeleton', style: { height: '260px' } })));
  try {
    const el = await r.fn({ sub, q: query() });
    if (my !== token) return;
    const parts = [];
    if (isUser() && state.me.imp) {
      parts.push(h('div', { class: 'banner glass warn' },
        h('span', null, '👁  Creator mode — you are viewing ', h('b', null, state.me.user.name), "'s account. Changes you make are saved to it."),
        btn('Return to Creator Studio', { variant: 'primary', size: 'sm', onClick: async () => { await api('/auth/return-to-creator', { method: 'POST', body: {} }); await refreshMe(); window.dispatchEvent(new Event('lcc:auth')); navigate('#/creator/accounts'); } })));
    }
    parts.push(el);
    view.replaceChildren(...parts);
    view.classList.remove('view-enter'); void view.offsetWidth; view.classList.add('view-enter');
    window.scrollTo({ top: 0 });
  } catch (e) {
    if (my !== token) return;
    console.error(e);
    view.replaceChildren(h('div', { class: 'card empty' }, h('div', { class: 'big' }, '⚠'), h('h3', null, 'Something went wrong'), h('p', null, e.message || 'Please try again.'), h('p', null, btn('Reload', { variant: 'primary', onClick: () => location.reload() }))));
  }
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  floaters();
  try {
    await refreshConfig();
  } catch (e) {
    app.replaceChildren(h('div', { class: 'main' }, h('div', { class: 'card empty' }, h('div', { class: 'big' }, '⚠'), h('h3', null, 'Cannot reach the server'), h('p', null, e.message), h('p', null, 'Start it with ', h('code', null, 'npm start'), ' and reload.'))));
    return;
  }
  await refreshMe();
  buildShell();
  window.addEventListener('hashchange', render);
  await render();
  let seen = false;
  try { seen = sessionStorage.getItem('lcc_intro') === '1'; sessionStorage.setItem('lcc_intro', '1'); } catch { /* ignore */ }
  if (!seen && !/[?&]nointro/.test(location.search + location.hash)) playIntro();
}
boot();
