import { h, btn, ring, countUp, revealOnScroll } from '../ui.js';
import { state, isUser } from '../store.js';
import { creatorCard, pageHead } from '../components.js';
import { SCALE_RANGES } from '../syllabus.js';

export function homeView() {
  const cfg = state.config;
  const sample = ring(9.12, 10, { size: 250, label: 'Sample GPA' });
  const counters = [
    ['Departments', cfg.depts.length], ['Semesters', 8], ['Grade points', 10], ['Calculations so far', cfg.counts.calculations],
  ].map(([label, n]) => {
    const v = h('div', { class: 'v' }, '0');
    setTimeout(() => countUp(v, n, 0, 1400), 400);
    return h('div', { class: 'card sm stat reveal' }, h('div', { class: 'k' }, label), v);
  });

  const root = h('div', { class: 'stack lg' },
    h('section', { class: 'hero' },
      h('div', { class: 'hero-copy' },
        h('span', { class: 'eyebrow' }, 'Pondicherry University · 10-point grading'),
        h('h1', null, 'Calculate your ', h('span', { class: 'grad' }, 'GPA'), ' & ', h('span', { class: 'grad' }, 'CGPA'), ' without the guesswork'),
        h('p', { class: 'lead' }, 'Choose your department and semester, grade each subject, and get an exact result from the official credit and grade-point tables. Create a free account to keep every result.'),
        h('div', { class: 'row gap' },
          btn('Calculate GPA  →', { variant: 'primary', size: 'lg', href: '#/gpa' }),
          btn('Calculate CGPA', { size: 'lg', href: '#/cgpa' })),
        h('div', { class: 'row' }, h('span', { class: 'chip teal' }, '✓ Exact credits'), h('span', { class: 'chip teal' }, '✓ FR handled'), h('span', { class: 'chip teal' }, '✓ % conversion'))),
      h('div', { class: 'hero-visual' }, h('div', { class: 'dial' }, h('div', { class: 'orbit' }, h('i')), h('div', { class: 'orbit o2' }, h('i')), sample))),

    h('section', { class: 'grid g4' }, counters),

    h('section', { class: 'grid g3' },
      h('div', { class: 'card lift feature reveal' }, h('div', { class: 'ico' }, 'GPA'), h('h3', null, 'Semester GPA'), h('p', { class: 'muted' }, 'Pick department, year and semester. We load that semester’s exact subjects and credits — you only choose the grades.'), btn('Open GPA calculator', { variant: 'primary', href: '#/gpa' })),
      h('div', { class: 'card lift feature reveal' }, h('div', { class: 'ico' }, 'CG'), h('h3', null, 'Overall CGPA'), h('p', { class: 'muted' }, 'Type your semester GPAs one by one. Account holders get saved semesters filled in automatically.'), btn('Open CGPA calculator', { href: '#/cgpa' })),
      h('div', { class: 'card lift feature reveal' }, h('div', { class: 'ico' }, '★'), h('h3', null, 'Your own account'), h('p', { class: 'muted' }, 'Save results, see your GPA trend, plan a target CGPA and keep a profile with your photo.'),
        isUser() ? btn('Go to dashboard', { href: '#/dashboard' }) : btn('Create free account', { href: '#/signup' }))),

    h('section', { class: 'grid g2' },
      h('div', { class: 'card reveal stack' },
        h('h3', null, 'How it works'),
        [['Tell us who you are', 'Name, register number, department, year and semester.'], ['Grade every subject', 'A+ to FR from the dropdown beside each course.'], ['Get the exact result', 'GPA, credits, grade points — then save it or not now.']].map(([t, d], i) =>
          h('div', { class: 'row', style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: '.9rem' } }, h('span', { class: 'step-num' }, i + 1), h('div', null, h('b', null, t), h('div', { class: 'muted small' }, d))))),
      h('div', { class: 'card reveal stack' },
        h('h3', null, 'The grade scale we use'),
        h('div', { class: 'scale-grid' }, Object.entries(cfg.gradeScale).map(([g, p]) => h('div', { class: 'scale-chip' }, h('b', null, g), h('span', null, `${p} pts`), h('div', { class: 'muted', style: { fontSize: '.65rem' } }, SCALE_RANGES[g] || '')))),
        h('div', { class: 'notice' }, h('b', null, 'GPA'), ' = Σ(credits × grade points) ÷ Σ credits. ', h('b', null, 'FR'), ' courses are left out. ', h('b', null, '%'), ' = (CGPA − 0.5) × 10.'))),

    h('section', { class: 'card reveal row between', style: { gap: '1.2rem' } },
      h('div', { class: 'stack sm' }, h('span', { class: 'eyebrow' }, 'Built by'), h('h3', null, cfg.creator.name), h('p', { class: 'muted' }, cfg.creator.role)),
      btn('Meet the creator', { href: '#/creator-profile' })));
  requestAnimationFrame(() => { sample.play(); revealOnScroll(root); });
  return root;
}

export function aboutView() {
  const root = h('div', { class: 'stack lg' },
    pageHead('Creator', 'The person behind LOKI_CGPA CALC', 'Read-only profile. Only the creator can edit this page, from Creator Studio.'),
    creatorCard(state.config.creator),
    h('div', { class: 'card row between' }, h('div', null, h('h3', null, 'Ready to calculate?'), h('p', { class: 'muted' }, 'It takes about a minute.')), h('div', { class: 'row' }, btn('GPA', { variant: 'primary', href: '#/gpa' }), btn('CGPA', { href: '#/cgpa' }))));
  return root;
}
