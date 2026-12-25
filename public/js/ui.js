// Small DOM + widget toolkit (no framework). All dynamic text goes through text nodes — never innerHTML —
// so names typed by users can never inject markup.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let late = null;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') late = v;
    else if (k === 'checked' || k === 'disabled' || k === 'readOnly' || k === 'selected') el[k] = !!v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, kids);
  if (late !== null) el.value = late;
  return el;
}
export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
  for (const k of kids.flat()) if (k != null) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
export const clear = (el) => { el.replaceChildren(); return el; };

/* --------------------------------------------------------------- controls */
export function btn(label, opts = {}) {
  const { variant = '', size = '', block = false, onClick, href, type = 'button', title } = opts;
  const cls = ['btn', variant && `btn-${variant}`, size && `btn-${size}`, block && 'btn-block'].filter(Boolean).join(' ');
  const el = href
    ? h('a', { class: cls, href, title })
    : h('button', { class: cls, type, title });
  append(el, [label]);
  if (onClick) el.addEventListener('click', async (e) => {
    if (el.disabled) return;
    const r = onClick(e);
    if (r && typeof r.then === 'function') {
      el.disabled = true;
      const old = [...el.childNodes];
      el.replaceChildren(h('span', { class: 'spin' }), ' Working…');
      try { await r; } finally { el.disabled = false; el.replaceChildren(...old); }
    }
  });
  return el;
}

export function selectEl(options, value = '', attrs = {}) {
  const s = h('select', { class: 'select', ...attrs },
    options.map(([v, l]) => h('option', { value: String(v) }, l)));
  s.value = String(value ?? '');
  return s;
}

/** field wrapper with label, hint and an error slot. */
export function field(label, control, { hint, id } = {}) {
  const uid = id || 'f' + Math.random().toString(36).slice(2, 8);
  control.id = control.id || uid;
  const err = h('div', { class: 'err', role: 'alert' });
  const el = h('div', { class: 'field' }, h('label', { for: control.id }, label), control, hint ? h('div', { class: 'hint' }, hint) : null, err);
  el.setError = (msg) => { err.textContent = msg || ''; el.classList.toggle('has-err', !!msg); };
  el.control = control;
  return el;
}

export function toggle(checked, onChange, label) {
  const input = h('input', { type: 'checkbox', checked: !!checked, 'aria-label': label || 'toggle', role: 'switch' });
  input.addEventListener('change', () => onChange?.(input.checked));
  const el = h('label', { class: 'switch' }, input, h('span', { class: 'track' }), h('span', { class: 'knob' }));
  el.input = input;
  return el;
}

export function slider({ min, max, step, value, onInput }) {
  const el = h('input', { type: 'range', class: 'slider', min, max, step, value });
  const paint = () => el.style.setProperty('--fill', `${((el.value - min) / (max - min)) * 100}%`);
  el.addEventListener('input', () => { paint(); onInput?.(Number(el.value)); });
  paint();
  return el;
}

export function avatar(user, size = '') {
  const cls = 'avatar' + (size ? ' ' + size : '');
  if (user?.photo) return h('img', { class: cls, src: user.photo, alt: user.name || 'Profile photo' });
  const ini = String(user?.name || user?.username || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return h('div', { class: cls, 'aria-hidden': 'true' }, ini);
}

/* ---------------------------------------------------------------- overlays */
export function toast(msg, type = '') {
  const t = h('div', { class: `toast glass ${type}`, role: 'status' }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, type === 'error' ? 5200 : 3200);
}

export function openModal({ title, body, actions = [], wide = false, dismissible = true }) {
  const back = h('div', { class: 'modal-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const box = h('div', { class: 'modal glass' + (wide ? ' wide' : '') }, title ? h('h3', null, title) : null, body, actions.length ? h('div', { class: 'actions' }, actions) : null);
  back.append(box);
  const prev = document.activeElement;
  const close = () => {
    back.classList.add('closing');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { back.remove(); prev?.focus?.(); }, 200);
  };
  const onKey = (e) => { if (e.key === 'Escape' && dismissible) close(); };
  document.addEventListener('keydown', onKey);
  if (dismissible) back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  document.body.append(back);
  setTimeout(() => (box.querySelector('input,select,textarea,button.btn-primary,button') || box).focus?.(), 60);
  return { close, el: box };
}

export function confirmDialog({ title, text, confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let m;
    const done = (v) => { m.close(); resolve(v); };
    m = openModal({
      title, body: h('p', { class: 'muted' }, text), dismissible: true,
      actions: [btn('Cancel', { variant: 'ghost', onClick: () => done(false) }), btn(confirmText, { variant: danger ? 'danger' : 'primary', onClick: () => done(true) })],
    });
  });
}

/* ----------------------------------------------------------------- visuals */
let ringId = 0;
export function ring(value, max = 10, { size = 220, thickness = 11, label = 'GPA', decimals = 2 } = {}) {
  const id = 'rg' + ++ringId;
  const r = 52, c = 2 * Math.PI * r;
  const fg = svg('circle', { class: 'ring-fg', cx: 60, cy: 60, r, fill: 'none', 'stroke-width': thickness, stroke: `url(#${id})`, 'stroke-dasharray': c, 'stroke-dashoffset': c });
  const num = h('b', null, (0).toFixed(decimals));
  const el = h('div', { class: 'ring-wrap', style: { width: size + 'px', height: size + 'px' } },
    svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' },
      svg('defs', null, svg('linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 1 }, svg('stop', { offset: '0%', 'stop-color': '#ffb43b' }), svg('stop', { offset: '55%', 'stop-color': '#ff7a59' }), svg('stop', { offset: '100%', 'stop-color': '#8b7bff' }))),
      svg('circle', { class: 'ring-bg', cx: 60, cy: 60, r, fill: 'none', 'stroke-width': thickness, opacity: '.55' }), fg),
    h('div', { class: 'num' }, num, h('span', null, label)));
  el.play = () => {
    requestAnimationFrame(() => requestAnimationFrame(() => { fg.style.strokeDashoffset = c * (1 - Math.min(1, value / max)); }));
    countUp(num, value, decimals);
  };
  return el;
}

export function countUp(el, to, decimals = 2, ms = 1200) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = Number(to).toFixed(decimals); return; }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - p, 4);
    el.textContent = (to * e).toFixed(decimals);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** points: [{x:label, y:number}] with y in 0..max */
export function lineChart(points, { w = 560, hgt = 220, max = 10, min = 0 } = {}) {
  const pad = { l: 34, r: 16, t: 14, b: 28 };
  const iw = w - pad.l - pad.r, ih = hgt - pad.t - pad.b;
  const X = (i) => pad.l + (points.length === 1 ? iw / 2 : (iw * i) / (points.length - 1));
  const Y = (v) => pad.t + ih - ((v - min) / (max - min)) * ih;
  const el = svg('svg', { class: 'line-chart', viewBox: `0 0 ${w} ${hgt}`, width: '100%', role: 'img', 'aria-label': 'GPA by semester' });
  for (let v = min; v <= max; v += 2) {
    el.append(svg('line', { class: 'gridl', x1: pad.l, x2: w - pad.r, y1: Y(v), y2: Y(v) }), svg('text', { x: 6, y: Y(v) + 4 }, v));
  }
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(i)},${Y(p.y)}`).join(' ');
  const gid = 'lc' + ++ringId;
  el.append(svg('defs', null, svg('linearGradient', { id: gid, x1: 0, y1: 0, x2: 1, y2: 0 }, svg('stop', { offset: '0', 'stop-color': '#ffb43b' }), svg('stop', { offset: '1', 'stop-color': '#2ee6c5' }))));
  if (points.length > 1) {
    const area = svg('path', { d: `${d} L${X(points.length - 1)},${Y(min)} L${X(0)},${Y(min)} Z`, fill: `url(#${gid})`, opacity: '.12' });
    el.append(area);
  }
  const path = svg('path', { d, fill: 'none', stroke: `url(#${gid})`, 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  el.append(path);
  const len = path.getTotalLength?.() || 600;
  path.style.strokeDasharray = len; path.style.strokeDashoffset = len; path.style.transition = 'stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)';
  requestAnimationFrame(() => requestAnimationFrame(() => (path.style.strokeDashoffset = 0)));
  points.forEach((p, i) => {
    el.append(svg('circle', { class: 'pt', cx: X(i), cy: Y(p.y), r: 5.5, stroke: '#ffb43b', 'stroke-width': 3 }, svg('title', null, `${p.x}: ${p.y}`)),
      svg('text', { x: X(i), y: hgt - 8, 'text-anchor': 'middle' }, p.x));
  });
  return el;
}

/* ---------------------------------------------------------------- helpers */
export function fileToDataUrl(file, maxSide = 320, quality = 0.86) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp|avif|heic|gif)$/.test(file.type)) return reject(new Error('Choose a JPEG, PNG or WebP image.'));
    if (file.size > 12 * 1024 * 1024) return reject(new Error('That image is too large (max 12 MB).'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
      const out = Math.min(maxSide, side);
      const cv = document.createElement('canvas');
      cv.width = cv.height = out;
      cv.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, out, out);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
    img.src = url;
  });
}
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export function relTime(iso) {
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard', 'ok'); }
  catch { const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Copied to clipboard', 'ok'); }
}
export function revealOnScroll(root) {
  const items = root.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) return items.forEach((i) => i.classList.add('in'));
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  items.forEach((i, n) => { i.style.transitionDelay = `${(n % 4) * 80}ms`; io.observe(i); });
}
export function downloadText(name, text, mime = 'text/plain') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
  document.body.append(a); a.click(); a.remove();
}
