// App-wide state, API wrapper and the "draft" that survives the save → signup → thank-you flow.
export const state = { config: null, me: { role: null } };

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Check your connection and try again.'), { status: 0 });
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) throw Object.assign(new Error(data?.error || `Request failed (${res.status})`), { status: res.status, data });
  return data;
}

export async function refreshMe() {
  try {
    state.me = await api('/me');
    // publicUser deliberately returns photo:'' so private Storage paths never leave the server.
    // Fetch a short-lived signed URL for every authenticated user, including creator impersonation.
    if (state.me?.role === 'user' && state.me.user) {
      try { state.me.user.photo = (await api('/me/photo')).photoUrl || ''; } catch { state.me.user.photo = ''; }
    }
  } catch { state.me = { role: null }; }
  return state.me;
}
export async function refreshConfig() { state.config = await api('/config'); return state.config; }

export const isUser = () => state.me?.role === 'user';
export const isCreator = () => state.me?.role === 'creator';
export const calcCtx = () => ({ syllabus: state.config.syllabus, scale: state.config.gradeScale });

/* draft: { kind:'gpa'|'cgpa', form, grades, titles, customs, semesters, result, asked, saved } */
const KEY = 'lcc_draft_v1';
export const getDraft = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; } };
export const setDraft = (d) => { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode */ } return d; };
export const patchDraft = (p) => setDraft({ ...(getDraft() || {}), ...p });
export const clearDraft = () => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } };

export const navigate = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
export function query() {
  const q = location.hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(q));
}
