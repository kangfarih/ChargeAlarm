import { $, animate, api, ask, choice, el, face, light, top } from '/common.js';
import { createPlayer } from '/player.js';

const APP = 'https://play.google.com/store/apps/details?id=com.farih.chargealarm';
const me = top();
const library = api('GET', '/library.json');
const wide = matchMedia('(min-width: 900px)');
let all = [], current = null, stop = () => {};

const heart = e => el('span', { className: 'likes' }, el('span', { className: 'heart', 'aria-hidden': 'true' }, '\u2665\uFE0E'), ' ' + e.likes.toLocaleString(), el('span', { className: 'hidden' }, e.likes === 1 ? ' like' : ' likes'));

function list(category) {
  const names = ['All', 'Popular', ...new Set(all.map(e => e.entry.category))];
  $('filters').replaceChildren(...names.map(n => el('button', { 'aria-pressed': String(n === category), onclick: () => { list(n); $('filters').querySelector('[aria-pressed=true]').focus(); } }, n)));
  const some = category === 'Popular' ? [...all].sort((a, b) => b.likes - a.likes) : all.filter(e => category === 'All' || e.entry.category === category);
  $('effects').replaceChildren(...some.map(e => {
    e.card = el('button', { className: 'card', onclick: () => open(e) }, el('img', { src: e.entry.thumb, alt: '', loading: 'lazy' }),
      el('span', { className: 'name' }, el('span', {}, e.entry.title), e.likes > 0 && heart(e)));
    return el('li', {}, e.card);
  }));
  mark();
}
const mark = () => { for (const e of all) { if (e === current) e.card?.setAttribute('aria-current', 'true'); else e.card?.removeAttribute('aria-current'); } };

/** Next to the list on a wide screen. On a phone it fills the screen, like the alarm does. */
function open(effect) {
  stop();
  current = effect; mark();
  history.replaceState(null, '', '#' + effect.id);
  if (wide.matches) { stop = play(effect, $('stage')); return; }
  const dialog = el('dialog', { className: 'stage full', 'aria-label': effect.entry.title });
  document.body.append(dialog);
  const end = play(effect, dialog);
  dialog.append(el('button', { className: 'close', 'aria-label': 'Close', onclick: () => dialog.close() }, '\u2715'));
  dialog.onclose = () => { end(); dialog.remove(); light(null); current = null; mark(); history.replaceState(null, '', location.pathname); stop = () => {}; };
  stop = () => { dialog.onclose = null; end(); dialog.remove(); };
  dialog.showModal();
}

/** Plays an effect in [host]. Returns what ends it. */
function play({ id, entry, builtIn, author, likes }, host) {
  const canvas = el('canvas'), note = el('p', { className: 'soft small', 'aria-live': 'polite' }), pause = el('button', { hidden: true });
  const screen = el('div', { className: 'screen' });
  let player, loop, ended = false, kind = 0;
  const view = () => {
    screen.replaceChildren(el('img', { src: entry.thumb, alt: '' }), ...(player ? [canvas] : []), face(entry.dimCenter, kind === 1));
    if (player) Object.assign(player.state, { kind, percent: kind ? 20 : 80 });
  };
  const alert = choice('Alarm', [[0, 'Charged'], [1, 'Low battery']], k => { kind = k; view(); });
  view();
  host.replaceChildren(screen, el('div', { className: 'info' },
    el('div', { className: 'title' }, el('h2', {}, entry.title), heart({ likes })),
    author && el('p', { className: 'soft small' }, 'by ' + author),
    el('div', { className: 'row' }, alert, pause), note,
    el('div', { className: 'row' }, el('a', { className: 'button main', href: APP }, 'Get the app'), !builtIn && el('button', { className: 'quiet', onclick: () => report(id, entry.title) }, 'Report'))));
  const still = text => { canvas.remove(); pause.hidden = alert.hidden = true; note.textContent = text; };   // the picture underneath stays
  (async () => {
    try {
      const [shared, source] = await Promise.all([library, builtIn || api('GET', `/api/effects/${id}/source`)]);
      if (ended) return;
      light(source.manifest.glow);
      const made = createPlayer(canvas, shared);
      if (!made) return still('This browser can only show a picture of it.');
      player = made;
      if (!player.load(source.manifest, source.glsl).ok) return still('This browser can only show a picture of it.');
      view();
      loop = animate(player, canvas);
      loop.onlost = () => still('It was too heavy for this device and stopped.');
      const label = () => { pause.textContent = loop.playing ? 'Pause' : 'Play'; };
      pause.hidden = false; pause.onclick = () => { loop.playing = !loop.playing; label(); }; label();
    } catch (e) { if (!ended) still(e.message); }
  })();
  return () => { ended = true; loop?.stop(); player?.destroy(); host.replaceChildren(); };
}

async function report(id, title) {
  if (!(await me)) {
    if (await ask('Sign in to report', [], ['in', 'Sign in with GitHub', true])) location.href = '/api/auth/start?next=/';
    return;
  }
  const reason = el('textarea', { rows: 4, maxLength: 1000 });
  if (!(await ask(`Report ${title}`, [el('label', { className: 'field' }, 'What is wrong with it?', reason)], ['send', 'Send report', true]))) return;
  let answer = 'Thank you. The admin will look at it.';
  try { await api('POST', '/api/reports', { id, reason: reason.value }); } catch (e) { answer = e.message; }
  await ask(answer, []);
}

try {
  const [online, inApp, likes] = await Promise.all([api('GET', '/api/discover'), library, api('GET', '/api/likes').catch(() => ({}))]);
  for (const e of online) e.entry.thumb = '/' + e.entry.thumb;
  // An effect of the app that was updated online is already in the first list.
  const rest = inApp.builtIn.filter(b => !online.some(e => e.id === b.manifest.id));
  all = [...online, ...rest.map(b => ({ id: b.manifest.id, builtIn: b, entry: { ...b.manifest, thumb: `/app/${b.manifest.id}.jpg` } }))];
  for (const e of all) e.likes = likes[e.id] ?? 0;
  list('All');
  const asked = all.find(e => e.id === location.hash.slice(1)), first = () => [...all].sort((a, b) => b.likes - a.likes)[0];
  if (asked) open(asked); else if (wide.matches && all.length) open(first());
  wide.onchange = () => { const e = current ?? (wide.matches ? first() : null); stop(); stop = () => {}; if (wide.matches && e) open(e); else { current = null; mark(); light(null); } };
} catch (e) { $('effects').replaceChildren(el('li', { className: 'message' }, 'The effects could not be loaded. ' + e.message)); }
