// Public calculator flow:  form → grades → result → (save? | not now) → thank-you page
import { h, btn, selectEl, field, toast, openModal, ring, slider, revealOnScroll } from '../ui.js';
import { state, api, isUser, isCreator, navigate, getDraft, setDraft, patchDraft, clearDraft, calcCtx, query } from '../store.js';
import { identityFields, chipRow, creatorCard, pageHead } from '../components.js';
import { GRADES, buildGpa, buildCgpa, gradeCounts, deriveFromGpaRecords, semCredits, requiredGpa, romanSem, round2 } from '../calc.js';

const fmt = (n) => Number(n).toFixed(2);
const logCalc = (payload) => api('/log', { method: 'POST', body: payload }).catch(() => { /* stats are best-effort */ });

/* ============================================================ GPA: step 1 */
export function gpaFormView() {
  const d = getDraft();
  const me = state.me.user;
  const init = d?.kind === 'gpa' && d.form ? d.form : me ? { name: me.name, regNo: me.regNo, dept: me.dept, year: me.year } : {};
  const id = identityFields(init, { semester: true });
  const go = btn('Enter to calculate', {
    variant: 'primary', size: 'lg', block: true,
    onClick: () => {
      if (!id.validate()) return;
      const form = id.get();
      const same = d?.kind === 'gpa' && d.form && d.form.dept === form.dept && d.form.semester === form.semester;
      setDraft({ kind: 'gpa', form, grades: same ? d.grades : {}, titles: same ? d.titles : {}, customs: same ? d.customs : [] });
      navigate('#/gpa/grades');
    },
  });
  return h('div', { class: 'page-narrow stack lg' },
    pageHead('Step 1 of 2 · GPA', 'Semester GPA calculator', 'Tell us which semester you are calculating. The next page loads that semester’s exact subjects and credits.'),
    h('div', { class: 'card stack' }, id.el,
      h('div', { class: 'notice' }, h('b', null, 'Privacy: '), 'calculations made without an account are counted in the creator’s usage statistics together with your name, register number and result.'),
      go),
    isUser() ? null : h('p', { class: 'muted small center' }, 'Have an account? ', h('a', { href: '#/login?next=' + encodeURIComponent('#/gpa') }, 'Log in'), ' and your details are filled in for you.'));
}

/* ======================================================== GPA: step 2 grades */
export function gpaGradesView() {
  const d = getDraft();
  if (d?.kind !== 'gpa' || !d.form) { location.replace('#/gpa'); return h('div'); }
  const { form } = d;
  const scale = state.config.gradeScale;
  const courses = state.config.syllabus[form.dept]?.sems?.[form.semester]?.courses || [];
  const grades = { ...(d.grades || {}) };
  const titles = { ...(d.titles || {}) };
  const customs = [...(d.customs || [])];
  const save = () => patchDraft({ grades, titles, customs });
  const gradeOptions = [['', 'Select grade'], ...GRADES.map((g) => [g, g === 'FR' ? 'FR — excluded' : `${g}  (${scale[g]})`])];
  const required = courses.filter((c) => c.credits > 0 && (c.kind === 'core' || c.kind === 'elective'));
  const selects = new Map();
  const rowEls = new Map();

  const bar = h('i');
  const progText = h('b');
  const updateProgress = () => {
    const done = required.filter((c) => grades[c.id]).length;
    progText.textContent = required.length ? `${done} of ${required.length} subjects graded` : 'Add your subjects below';
    bar.style.width = (required.length ? (done / required.length) * 100 : 0) + '%';
  };

  const rows = courses.map((c) => {
    let sel = null;
    if (c.credits > 0) {
      sel = selectEl(gradeOptions, grades[c.id] || '', { 'aria-label': `Grade for ${c.title}` });
      sel.addEventListener('change', () => { grades[c.id] = sel.value; rowEls.get(c.id).classList.remove('invalid'); save(); updateProgress(); });
      selects.set(c.id, sel);
    }
    const titleIn = (c.kind === 'elective' || c.kind === 'extra')
      ? h('input', { class: 'input', placeholder: 'Subject name (optional)', maxlength: 60, value: titles[c.id] || '', 'aria-label': `Subject name for ${c.title}` }) : null;
    titleIn?.addEventListener('input', () => { titles[c.id] = titleIn.value; save(); });
    const el = h('div', { class: 'subject' + (c.credits === 0 ? ' noncredit' : '') },
      h('div', { class: 'code' }, c.code),
      h('div', { class: 'ttl' }, c.title,
        c.kind === 'extra' ? h('span', { class: 'sub' }, 'Open elective · optional — leave blank if you did not take it') : null,
        c.kind === 'elective' ? h('span', { class: 'sub' }, 'Elective') : null,
        c.credits === 0 ? h('span', { class: 'sub' }, 'Non-credit course — not counted') : null, titleIn),
      h('div', { class: 'cr' }, h('span', { class: 'chip' }, `${c.credits} cr`)),
      h('div', { class: 'gsel' }, sel || h('span', { class: 'chip' }, 'No grade needed')));
    rowEls.set(c.id, el);
    return el;
  });

  const customHost = h('div');
  const drawCustoms = () => {
    customHost.replaceChildren(...customs.map((cu, i) => {
      const t = h('input', { class: 'input', placeholder: 'Subject name', maxlength: 60, value: cu.title || '' });
      const cr = h('input', { class: 'input mono', type: 'number', min: '0.5', max: '12', step: '0.5', placeholder: 'Credits', value: cu.credits || '' });
      const g = selectEl(gradeOptions, cu.grade || '');
      t.addEventListener('input', () => { cu.title = t.value; save(); });
      cr.addEventListener('input', () => { cu.credits = cr.value; save(); });
      g.addEventListener('change', () => { cu.grade = g.value; save(); });
      return h('div', { class: 'subject', style: { gridTemplateColumns: 'minmax(0,1fr) 110px 168px 44px' } }, t, cr, g,
        btn('✕', { variant: 'ghost', size: 'sm', title: 'Remove subject', onClick: () => { customs.splice(i, 1); save(); drawCustoms(); } }));
    }));
  };
  drawCustoms();

  const quick = selectEl([['', 'Quick fill empty subjects with…'], ...GRADES.filter((g) => g !== 'FR').map((g) => [g, g])], '');
  quick.addEventListener('change', () => {
    if (!quick.value) return;
    for (const c of required) if (!grades[c.id]) { grades[c.id] = quick.value; selects.get(c.id).value = quick.value; rowEls.get(c.id).classList.remove('invalid'); }
    quick.value = ''; save(); updateProgress();
  });

  const calc = btn('Calculate', {
    variant: 'primary', size: 'lg',
    onClick: () => {
      const r = buildGpa(calcCtx(), { form, grades, titles, customs });
      if (!r.ok) {
        const miss = required.filter((c) => !grades[c.id]);
        miss.forEach((c) => rowEls.get(c.id).classList.add('invalid'));
        toast(r.errors.grades || r.errors._ || 'Please complete the form.', 'error');
        (miss[0] && rowEls.get(miss[0].id) || customHost).scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      patchDraft({ grades, titles, customs, result: r.record, asked: false, saved: false });
      logCalc({ type: 'gpa', form, grades, titles, customs });
      navigate('#/result');
    },
  });

  updateProgress();
  const root = h('div', { class: 'stack lg' },
    pageHead('Step 2 of 2 · GPA', `Grade your Semester ${form.semester} subjects`, 'Pick the grade you scored in every subject below, then press Calculate.'),
    chipRow(form),
    h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('div', { class: 'grow stack sm' }, progText, h('div', { class: 'progressbar' }, bar)), required.length ? h('div', { style: { flex: '0 1 240px', minWidth: 'min(240px, 100%)' } }, quick) : null),
      courses.length ? h('div', null, rows)
        : h('div', { class: 'notice warn' }, state.config.syllabus[form.dept]?.pending
          ? `The ${form.dept} syllabus has not been loaded yet. You can still calculate by adding your subjects and credits manually below, and the creator can add the full syllabus.`
          : 'No subjects are loaded for this semester yet. Add your subjects manually below.')),
    h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('div', null, h('h3', null, 'Extra subjects'), h('p', { class: 'muted small' }, 'Took a course that is not listed? Add it with its credits.')),
        btn('＋ Add a subject', { variant: 'ghost', size: 'sm', onClick: () => { if (customs.length >= 12) return toast('You can add up to 12 extra subjects.'); customs.push({ title: '', credits: '', grade: '' }); save(); drawCustoms(); } })),
      customHost),
    h('div', { class: 'sticky-bar glass' },
      btn('‹ Back', { variant: 'ghost', href: '#/gpa' }),
      h('span', { class: 'muted small hide-sm' }, 'FR = fail due to attendance shortage; it is left out of GPA, like the university rule.'), calc));
  return root;
}

/* ================================================================== CGPA */
export async function cgpaFormView() {
  const d = getDraft();
  const me = state.me.user;
  const init = d?.kind === 'cgpa' && d.form ? d.form : me ? { name: me.name, regNo: me.regNo, dept: me.dept, year: me.year } : {};
  const id = identityFields(init, { semester: false });
  const { syllabus } = state.config;

  // saved GPAs (account holders only)
  let saved = { semRows: [] };
  if (isUser()) { try { saved = deriveFromGpaRecords((await api('/records')).records); } catch { /* ignore */ } }
  const savedBySem = Object.fromEntries(saved.semRows.map((r) => [r.sem, r]));
  const prev = Object.fromEntries((d?.kind === 'cgpa' ? d.semesters || [] : []).map((s) => [s.sem, s]));
  const entries = {};
  for (let s = 1; s <= 8; s++) {
    const p = prev[s], sv = savedBySem[s];
    entries[s] = p ? { gpa: String(p.gpa), credits: String(p.credits), source: p.source, edited: true }
      : sv ? { gpa: String(sv.gpa), credits: String(sv.credits), source: 'saved', edited: true } : { gpa: '', credits: '', source: 'manual', edited: false };
  }
  const defaultCredits = (s) => {
    const dept = id.controls.dept.value;
    const c = dept ? semCredits(syllabus[dept]?.sems?.[s]) : 0;
    return c > 0 ? String(c) : '';
  };

  const host = h('div', { class: 'stack sm' });
  const semError = h('div', { class: 'err small', style: { color: 'var(--danger)', fontWeight: 600 } });
  const inputs = {};
  const draw = () => {
    const maxSem = (Number(id.controls.year.value) || 0) * 2;
    host.replaceChildren();
    if (!maxSem) { host.append(h('div', { class: 'notice' }, 'Choose your year above to see the semesters.')); return; }
    for (let s = 1; s <= maxSem; s++) {
      const e = entries[s];
      if (!e.edited) e.credits = defaultCredits(s);
      const gpa = h('input', { class: 'input mono', type: 'number', inputmode: 'decimal', min: '0', max: '10', step: '0.01', placeholder: 'GPA (0–10)', value: e.gpa, readOnly: e.source === 'saved', 'aria-label': `Semester ${s} GPA` });
      const cr = h('input', { class: 'input', type: 'number', min: '0.5', max: '40', step: '0.5', value: e.credits, readOnly: e.source === 'saved', 'aria-label': `Semester ${s} credits` });
      gpa.addEventListener('input', () => { e.gpa = gpa.value; });
      cr.addEventListener('input', () => { e.credits = cr.value; e.edited = true; });
      inputs[s] = { gpa, cr };
      const tag = e.source === 'saved'
        ? h('span', { class: 'tagbox' }, h('span', { class: 'chip ok' }, '✓ from your saved GPA'), btn('Edit', { variant: 'ghost', size: 'sm', onClick: () => { e.source = 'manual'; draw(); } }))
        : null;
      host.append(h('div', { class: 'sem-row card sm' },
        h('div', { class: 'lab' }, `Semester ${s}`, h('small', null, state.config.years[Math.ceil(s / 2) - 1])),
        h('div', { class: 'stack sm' }, h('div', { class: 'gpa-in' }, gpa), tag),
        h('div', { class: 'cr-in' }, cr, 'credits')));
    }
  };
  id.controls.year.addEventListener('change', draw);
  id.controls.dept.addEventListener('change', draw);
  draw();

  const calc = btn('Calculate', {
    variant: 'primary', size: 'lg', block: true,
    onClick: () => {
      semError.textContent = '';
      if (!id.validate()) return;
      const form = id.get();
      const semesters = [];
      for (let s = 1; s <= form.year * 2; s++) {
        const e = entries[s];
        if (e.gpa === '' || e.gpa == null) continue;
        semesters.push({ sem: s, gpa: Number(e.gpa), credits: Number(e.credits), source: e.source });
      }
      const r = buildCgpa(calcCtx(), { form, semesters });
      if (!r.ok) {
        const [k, msg] = Object.entries(r.errors)[0];
        semError.textContent = msg;
        const m = k.match(/^(gpa|cr)(\d)$/);
        if (m) inputs[m[2]]?.[m[1] === 'gpa' ? 'gpa' : 'cr'].focus();
        toast(msg, 'error');
        return;
      }
      setDraft({ kind: 'cgpa', form, semesters: r.record.semRows, result: r.record, asked: false, saved: false });
      logCalc({ type: 'cgpa', form, semesters });
      navigate('#/result');
    },
  });

  return h('div', { class: 'page-narrow stack lg' },
    pageHead('CGPA', 'Overall CGPA calculator', 'Enter the GPA of each semester you have finished. Leave unfinished semesters empty — they are skipped.'),
    h('div', { class: 'card stack' }, id.el),
    h('div', { class: 'card stack' },
      h('div', null, h('h3', null, 'Semester GPAs'), h('p', { class: 'muted small' }, 'CGPA is weighted by each semester’s credits. Credits are filled from your department’s syllabus; change them only if yours differ.')),
      isUser()
        ? (saved.semRows.length ? h('div', { class: 'notice' }, h('b', null, `${saved.semRows.length} semester${saved.semRows.length > 1 ? 's' : ''} filled automatically`), ' from your saved GPA calculations. Enter the rest manually.') : h('div', { class: 'notice' }, 'No saved GPA yet — enter your semester GPAs manually, or save a GPA calculation to have it filled in next time.'))
        : h('div', { class: 'notice' }, 'No account? Enter each semester’s GPA manually. ', h('a', { href: '#/login?next=' + encodeURIComponent('#/cgpa') }, 'Log in'), ' to have saved semesters filled in for you.'),
      host, semError),
    h('div', { class: 'notice' }, h('b', null, 'Privacy: '), 'calculations made without an account are counted in the creator’s usage statistics together with your name, register number and result.'),
    calc);
}

/* ===================================================================== result */
export function planner({ points, credits, remaining }) {
  if (remaining <= 0 || credits <= 0) return null;
  const cur = points / credits;
  const out = h('div', { class: 'notice' });
  const start = Math.min(10, Math.max(5, Math.ceil((cur + 0.15) * 20) / 20));
  const label = h('b', { class: 'mono' }, start.toFixed(2));
  const update = (t) => {
    label.textContent = t.toFixed(2);
    const need = requiredGpa(t, points, credits, remaining);
    const best = round2((points + 10 * remaining) / (credits + remaining));
    out.replaceChildren(
      need > 10 ? h('span', { style: { color: 'var(--danger)' } }, `Out of reach — even straight A+ in the remaining ${remaining} credits gives ${fmt(best)}.`)
        : need <= 0 ? h('span', { style: { color: 'var(--ok)' } }, 'Already secured — you would reach this even with minimum grades.')
          : h('span', null, 'You need an average GPA of ', h('b', { class: 'mono', style: { color: 'var(--accent)' } }, fmt(need)), ` over the remaining ${remaining} credits.`));
  };
  const s = slider({ min: 5, max: 10, step: 0.05, value: start, onInput: update });
  update(start);
  return h('div', { class: 'card stack reveal' }, h('div', { class: 'row between' }, h('h3', null, 'Target CGPA planner'), h('span', null, 'Target ', label)), s, out);
}

export function resultView() {
  const d = getDraft();
  if (!d?.result) { location.replace('#/'); return h('div'); }
  const r = d.result;
  const isGpa = r.type === 'gpa';
  const rg = ring(r.value, 10, { label: isGpa ? 'GPA' : 'CGPA' });
  const percent = !isGpa ? r.percent : null;

  const dist = isGpa ? gradeCounts(r.rows) : null;
  const maxC = dist ? Math.max(1, ...Object.values(dist)) : 1;
  const distEl = dist && Object.keys(dist).length ? h('div', { class: 'card stack reveal' }, h('h3', null, 'Grade spread'),
    GRADES.filter((g) => dist[g]).map((g) => h('div', { class: 'hbar' }, h('b', null, g), h('div', { class: 'bar' }, h('i', { 'data-w': (dist[g] / maxC) * 100 })), h('span', { class: 'mono' }, dist[g])))) : null;

  const table = isGpa
    ? h('div', { class: 'card stack reveal' }, h('h3', null, 'Subject breakdown'), h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, ['Code', 'Subject', 'Credits', 'Grade', 'Points', 'Credits × GP'].map((t, i) => h('th', { class: i > 1 ? 'num' : '' }, t)))),
      h('tbody', null, r.rows.map((x) => h('tr', { style: x.credits === 0 ? { opacity: .55 } : null }, h('td', { class: 'mono' }, x.code), h('td', null, x.title), h('td', { class: 'num' }, x.credits),
        h('td', { class: 'num' }, x.grade ? h('span', { class: 'chip ' + (x.grade === 'F' ? 'danger' : x.grade === 'FR' ? 'warn' : 'accent') }, x.grade) : '—'),
        h('td', { class: 'num' }, x.gp ?? '—'), h('td', { class: 'num' }, x.counted ? round2(x.credits * x.gp) : '—')))))))
    : h('div', { class: 'card stack reveal' }, h('h3', null, 'Semester breakdown'), h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, ['Semester', 'GPA', 'Credits', 'Credits × GPA', 'Source'].map((t, i) => h('th', { class: i && i < 4 ? 'num' : '' }, t)))),
      h('tbody', null, r.semRows.map((x) => h('tr', null, h('td', null, `Semester ${x.sem}`), h('td', { class: 'num' }, fmt(x.gpa)), h('td', { class: 'num' }, x.credits), h('td', { class: 'num' }, round2(x.gpa * x.credits)), h('td', null, x.source === 'saved' ? h('span', { class: 'chip ok' }, 'saved') : h('span', { class: 'chip' }, 'typed'))))))));

  let plannerEl = null;
  if (!isGpa) {
    const entered = new Set(r.semRows.map((x) => x.sem));
    const sy = state.config.syllabus[r.dept];
    let remaining = 0;
    for (let s = 1; s <= 8; s++) if (!entered.has(s)) remaining += semCredits(sy?.sems?.[s]);
    plannerEl = planner({ points: r.points, credits: r.credits, remaining: round2(remaining) });
  }

  const tiles = (isGpa
    ? [['Credits counted', r.credits], ['Grade points', r.points], ['Subjects graded', r.rows.filter((x) => x.counted).length], ['FR excluded', r.frCount]]
    : [['Equivalent %', `${percent}%`], ['Credits counted', r.credits], ['Semesters', r.semRows.length], ['Grade points', r.points]]
  ).map(([k, v]) => h('div', { class: 'card sm stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v)));
  const stats = h('div', { class: 'grid g2' }, tiles);

  const title = isGpa ? `Semester ${r.semester} GPA` : 'Your CGPA';
  const saveNow = async () => {
    if (isUser()) {
      await api('/records', { method: 'POST', body: isGpa ? { type: 'gpa', form: d.form, grades: d.grades, titles: d.titles, customs: d.customs } : { type: 'cgpa', form: d.form, semesters: d.semesters } });
      patchDraft({ saved: true });
      toast('Saved to your account', 'ok');
    } else {
      patchDraft({ pendingSave: true });
      return navigate('#/signup?save=1');
    }
    navigate('#/thanks');
  };
  const notNow = () => { patchDraft({ saved: false, pendingSave: false }); navigate('#/thanks'); };

  const ask = () => {
    patchDraft({ asked: true });
    const m = openModal({
      title: 'Save this calculation?', dismissible: false,
      body: h('div', { class: 'stack' },
        h('div', { class: 'row' }, h('span', { class: 'chip accent' }, `${isGpa ? 'GPA' : 'CGPA'} ${fmt(r.value)}`), h('span', { class: 'chip' }, isGpa ? `Semester ${r.semester}` : `${r.semRows.length} semesters`)),
        h('p', { class: 'muted' }, isUser() ? 'Keep it in your account to track your progress and fill your CGPA automatically.' : 'Saving needs a free account. It takes under a minute and your calculation is kept for you.')),
      actions: [btn('Not now', { variant: 'ghost', onClick: () => { m.close(); notNow(); } }), btn('Save this calculation', { variant: 'primary', onClick: async () => { await saveNow(); m.close(); } })],
    });
  };

  const root = h('div', { class: 'stack lg' },
    pageHead(isGpa ? 'Result · GPA' : 'Result · CGPA', title, null),
    chipRow(r),
    h('div', { class: 'card result-hero' }, rg, h('div', { class: 'stack' }, stats,
      !isGpa ? h('div', { class: 'notice' }, '% = (CGPA − 0.5) × 10 = ', h('b', null, `${percent}%`)) : null,
      r.failCount ? h('div', { class: 'notice warn' }, `${r.failCount} subject${r.failCount > 1 ? 's' : ''} marked F — counted as 0 grade points.`) : null)),
    plannerEl, distEl, table,
    h('div', { class: 'sticky-bar glass' },
      h('div', { class: 'row' }, btn('‹ Change', { variant: 'ghost', href: isGpa ? '#/gpa/grades' : '#/cgpa' }), btn('New calculation', { variant: 'ghost', onClick: () => { clearDraft(); navigate(isGpa ? '#/gpa' : '#/cgpa'); } })),
      isCreator() ? h('span', { class: 'muted small' }, 'Creator mode — results are not stored.')
        : h('div', { class: 'row' }, btn('Not now', { variant: 'ghost', onClick: notNow }), btn('Save this calculation', { variant: 'primary', onClick: saveNow }))));

  requestAnimationFrame(() => {
    rg.play(); revealOnScroll(root);
    root.querySelectorAll('.bar i[data-w]').forEach((b) => setTimeout(() => (b.style.width = b.dataset.w + '%'), 400));
    if (!d.asked && !isCreator()) setTimeout(ask, 1700);
  });
  return root;
}

/* ================================================================ thank you */
export function thanksView() {
  const d = getDraft();
  const r = d?.result;
  const name = isUser() ? state.me.user.name.split(' ')[0] : r?.name?.split(' ')[0];
  const recap = r ? h('div', { class: 'card sm row between' },
    h('div', null, h('div', { class: 'muted small' }, r.type === 'gpa' ? `Semester ${r.semester} GPA` : 'CGPA'), h('div', { class: 'stat' }, h('div', { class: 'v' }, fmt(r.value)))),
    d.saved ? h('span', { class: 'chip ok' }, '✓ Saved to your account') : h('span', { class: 'chip warn' }, 'Not saved')) : null;
  return h('div', { class: 'stack lg' },
    h('div', { class: 'page-head center' }, h('span', { class: 'eyebrow' }, 'All done'), h('h1', null, 'Thank you', name ? `, ${name}` : '', '!'),
      h('p', { class: 'lead', style: { margin: '0 auto' } }, 'Thanks for using LOKI_CGPA CALC. Here is the person who made it.')),
    recap, creatorCard(state.config.creator, { heading: 'Made with care by' }),
    isCreator() ? null
      : isUser()
        ? h('div', { class: 'card row between' }, h('div', null, h('h3', null, 'Your account is up to date'), h('p', { class: 'muted' }, 'See all saved results and your trend on the dashboard.')), h('div', { class: 'row' }, btn('Open dashboard', { variant: 'primary', href: '#/dashboard' }), btn('Calculate again', { href: '#/gpa', onClick: () => clearDraft() })))
        : h('div', { class: 'card stack', style: { textAlign: 'center', alignItems: 'center' } },
          h('span', { class: 'eyebrow' }, 'Account holder'), h('h2', null, 'Keep your results with a free account'),
          h('p', { class: 'muted', style: { maxWidth: '52ch' } }, 'Create a user account to save every GPA and CGPA, see your trend, auto-fill your CGPA and manage a profile with your photo.'),
          h('div', { class: 'row center' }, btn('Create your account', { variant: 'primary', size: 'lg', href: r && !d.saved ? '#/signup?save=1' : '#/signup', onClick: () => r && !d.saved && patchDraft({ pendingSave: true }) }), btn('I already have one', { href: '#/login' }))));
}
