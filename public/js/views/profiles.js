// Public student profile directory. The API returns an allow-listed public projection only.
import { h, btn, avatar } from '../ui.js';
import { api, state } from '../store.js';
import { pageHead } from '../components.js';

export async function profilesView(id = '') {
  const root = h('div', { class: 'stack lg' });
  if (id) {
    const { profile } = await api(`/profiles/${encodeURIComponent(id)}`);
    root.append(
      pageHead('Student profile', profile.name, 'Public profile · private account information is not displayed.'),
      h('div', { class: 'card stack', style: { maxWidth: '760px' } },
        h('div', { class: 'row gap', style: { alignItems: 'center' } }, avatar(profile, 'xl'),
          h('div', { class: 'stack sm' }, h('h2', null, profile.name), h('div', { class: 'row' }, h('span', { class: 'chip teal' }, profile.dept), h('span', { class: 'chip' }, state.config.years[profile.year - 1] || '')))),
        profile.bio ? h('p', null, profile.bio) : h('p', { class: 'muted' }, 'This student has not added a public description.'),
        h('div', { class: 'row' }, btn('← All profiles', { href: '#/profiles' }), btn('Calculate GPA', { variant: 'primary', href: '#/gpa' })))
    );
    return root;
  }

  const { profiles } = await api('/profiles');
  root.append(pageHead('Community', 'Student profiles', 'Discover public profiles shared by LOKI_CGPA CALC account holders. Private academic records and contact details remain hidden.'));
  if (!profiles.length) {
    root.append(h('div', { class: 'card empty' }, h('div', { class: 'big' }, '✦'), h('h3', null, 'No public profiles yet'), h('p', { class: 'muted' }, 'Account holders can choose to share their photo and short bio here.')));
    return root;
  }
  root.append(h('div', { class: 'grid g3' }, profiles.map((p) =>
    h('article', { class: 'card stack reveal' },
      h('div', { class: 'row gap', style: { alignItems: 'center' } }, avatar(p, 'lg'), h('div', { class: 'stack sm' }, h('b', null, p.name), h('div', { class: 'row' }, h('span', { class: 'chip teal' }, p.dept), h('span', { class: 'chip' }, state.config.years[p.year - 1] || '')))),
      p.bio ? h('p', { class: 'muted small' }, p.bio) : h('p', { class: 'muted small' }, 'No public description.'),
      btn('View profile →', { variant: 'ghost', href: `#/profiles/${encodeURIComponent(p.id)}` }))
  )));
  return root;
}
