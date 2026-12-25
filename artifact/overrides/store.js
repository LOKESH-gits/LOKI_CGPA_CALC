// App-wide state and API wrapper (browser edition: the API is answered locally, see localapi.js).
import { localApi } from './localapi.js';

export const state = { config: null, me: { role: null }, params: {}, next: '' };

export async function api(path, opts = {}) { return localApi(path, opts); }

export async function refreshMe() {
  try { state.me = await api('/me'); } catch { state.me = { role: null }; }
  return state.me;
}
export async function refreshConfig() { state.config = await api('/config'); return state.config; }

export const isUser = () => state.me?.role === 'user';
export const isCreator = () => state.me?.role === 'creator';
export const calcCtx = () => ({ syllabus: state.config.syllabus, scale: state.config.gradeScale });

/* draft: the calculation in progress, kept while the visitor goes through save → sign-up → thank-you */
let memDraft = null;
const KEY = 'lcc_draft_v1';
export const getDraft = () => {
  try { const raw = sessionStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* use memory */ }
  return memDraft;
};
export const setDraft = (d) => { memDraft = d; try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* memory only */ } return d; };
export const patchDraft = (p) => setDraft({ ...(getDraft() || {}), ...p });
export const clearDraft = () => { memDraft = null; try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } };

export const navigate = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
export const query = () => state.params;
