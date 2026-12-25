// Shared building blocks used by several views.
import { h, selectEl, field, btn } from './ui.js';
import { state } from './store.js';
import { cleanForm, validateIdentity, yearOfSemester, semestersOfYear } from './calc.js';

export const pageHead = (eyebrow, title, lead) =>
  h('div', { class: 'page-head' }, eyebrow ? h('span', { class: 'eyebrow' }, eyebrow) : null, h('h2', null, title), lead ? h('p', { class: 'lead' }, lead) : null);

/** Name · Register No. · Department · Year · (Semester) — the same fields on every form. */
export function identityFields(init = {}, { semester = true, department = true } = {}) {
  const cfg = state.config;
  const name = h('input', { class: 'input', placeholder: 'Your full name', autocomplete: 'name', maxlength: 60, value: init.name || '' });
  const reg = h('input', { class: 'input mono', placeholder: '24TH00XX', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', maxlength: 8, inputmode: 'text', value: init.regNo || '' });
  reg.addEventListener('input', () => { const p = reg.selectionStart; reg.value = reg.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); reg.setSelectionRange?.(p, p); });
  const dept = selectEl([['', 'Select department'], ...cfg.depts.map((d) => [d, d])], init.dept || '');
  const year = selectEl([['', 'Select year'], ...cfg.years.map((l, i) => [i + 1, l])], init.year || '');
  const sem = selectEl([['', 'Select semester'], ...Array.from({ length: 8 }, (_, i) => [i + 1, `Semester ${i + 1}`])], init.semester || '');

  const f = {
    name: field('Name', name),
    regNo: field('Register No.', reg, { hint: 'Format 24TH00XX — replace XX with your digits (e.g. 24TH0012). Lateral entry: 24THL0XX (e.g. 24THL012).' }),
    dept: field('Department', dept),
    year: field('Year', year),
    semester: field('Semester', sem),
  };
  const deptHint = h('div', { class: 'hint' });
  const syncDept = () => { deptHint.textContent = cfg.syllabus[dept.value]?.name || ''; };
  f.dept.insertBefore(deptHint, f.dept.querySelector('.err'));
  syncDept();
  dept.addEventListener('change', syncDept);
  // choosing a semester sets the matching year; choosing a year clears a semester from another year
  sem.addEventListener('change', () => { if (sem.value) year.value = String(yearOfSemester(Number(sem.value))); });
  year.addEventListener('change', () => {
    if (sem.value && year.value && yearOfSemester(Number(sem.value)) !== Number(year.value)) sem.value = '';
  });
  const grid = h('div', { class: 'form-grid' }, f.name, f.regNo, department ? f.dept : null, f.year, semester ? f.semester : null);
  if (!department) f.dept.hidden = true;
  const get = () => ({ name: name.value, regNo: reg.value, dept: dept.value, year: year.value, semester: sem.value });
  return {
    el: grid, fields: f, controls: { name, reg, dept, year, sem },
    get() { return cleanForm(get()); },
    validate() {
      const e = validateIdentity(cleanForm(get()), semester);
      if (!department) delete e.dept;
      for (const [k, fl] of Object.entries(f)) fl.setError(e[k]);
      const first = Object.keys(e)[0];
      if (first) f[first].control.focus();
      return !Object.keys(e).length;
    },
  };
}

const safeUrl = (u) => (/^https?:\/\/[^\s]+$/i.test(u) ? u : '');
export function creatorCard(p, { heading } = {}) {
  const photo = p.photo
    ? h('img', { class: 'creator-photo', src: p.photo, alt: `${p.name} — creator of LOKI_CGPA CALC` })
    : h('div', { class: 'creator-photo', 'aria-hidden': 'true' }, String(p.name || 'LB').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  const links = [];
  if (safeUrl(p.links?.github)) links.push(h('a', { class: 'btn btn-sm btn-ghost', href: p.links.github, target: '_blank', rel: 'noopener noreferrer' }, 'GitHub'));
  if (safeUrl(p.links?.linkedin)) links.push(h('a', { class: 'btn btn-sm btn-ghost', href: p.links.linkedin, target: '_blank', rel: 'noopener noreferrer' }, 'LinkedIn'));
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.links?.email || '')) links.push(h('a', { class: 'btn btn-sm btn-ghost', href: 'mailto:' + p.links.email }, 'Email'));
  return h('div', { class: 'card creator-card' },
    photo,
    h('div', { class: 'stack' },
      heading ? h('span', { class: 'eyebrow' }, heading) : null,
      h('h2', null, p.name),
      p.role ? h('div', null, h('span', { class: 'chip accent' }, p.role)) : null,
      p.intro ? h('p', null, p.intro) : null,
      p.philosophy ? h('div', { class: 'quote' }, h('b', null, 'My philosophy'), p.philosophy) : null,
      p.why ? h('div', { class: 'quote' }, h('b', null, 'Why I built LOKI_CGPA CALC'), p.why) : null,
      links.length ? h('div', { class: 'row' }, links) : null));
}

/** Layout with a glass side panel (account area & creator studio). */
export function shell({ who, items, active, content, footer }) {
  const side = h('aside', { class: 'side glass collapsed' },
    who,
    items.map((it) => h('a', { class: 'item' + (it.key === active ? ' active' : ''), href: it.href }, h('span', { class: 'glyph' }, it.glyph), it.label)),
    footer ? h('div', { class: 'divider' }) : null, footer);
  const tog = btn('☰  Menu', { variant: 'ghost', size: 'sm', onClick: () => side.classList.toggle('collapsed') });
  tog.classList.add('drawer-toggle');
  const wide = matchMedia('(min-width: 861px)');
  const sync = () => side.classList.toggle('collapsed', !wide.matches);
  sync();
  return h('div', null, tog, h('div', { class: 'shell' }, side, h('section', { class: 'content' }, content)));
}

export const chipRow = (form) =>
  h('div', { class: 'id-chips' },
    h('span', { class: 'chip accent' }, form.name), h('span', { class: 'chip mono' }, form.regNo),
    h('span', { class: 'chip teal' }, form.dept), h('span', { class: 'chip' }, state.config.years[form.year - 1] || ''),
    form.semester ? h('span', { class: 'chip' }, `Semester ${form.semester}`) : null);

export const yearSemesters = semestersOfYear;
