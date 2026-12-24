import { $, animate, api, ask, el, face, top } from '/common.js';
import { createPlayer } from '/player.js';

const me = top();
let library;

function show(all, category) {
  const names = ['All', ...new Set(all.map(e => e.entry.category))];
  $('filters').replaceChildren(...names.map(n => el('button', { 'aria-pressed': String(n === category), onclick: () => show(all, n) }, n)));
  const some = all.filter(e => category === 'All' || e.entry.category === category);
  $('effects').replaceChildren(...some.map(e => el('li', {}, el('button', { className: 'card', onclick: () => open(e) },
    el('span', { className: 'screen' }, el('img', { src: '/' + e.entry.thumb, alt: '', loading: 'lazy' }), face(true)),
    el('h2', {}, e.entry.title), el('span', { className: 'soft' }, e.author ? `${e.entry.category}, by ${e.author}` : e.entry.category)))));
}

async function open({ id, entry, author }) {
  const canvas = el('canvas'), note = el('p', { className: 'soft small' }), play = el('button', { hidden: true });
  const dialog = el('dialog', {}, el('div', { className: 'detail' },
    el('div', { className: 'screen' }, el('img', { src: '/' + entry.thumb, alt: entry.title + ' effect' }), canvas, face(entry.dimCenter)),
    el('div', {}, el('h1', {}, entry.title), el('p', { className: 'soft' }, author ? `${entry.category}, by ${author}` : entry.category),
      el('p', {}, 'To use it, open Battery Alarm on your Android phone, go to Effects and pick it there.'), note,
      el('div', { className: 'row' }, play, el('button', { onclick: () => report(id, entry.title) }, 'Report'), el('button', { onclick: () => dialog.close() }, 'Close')))));
  let player, loop;
  dialog.onclose = () => { loop?.stop(); player?.destroy(); dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
  const still = text => { canvas.remove(); play.hidden = true; note.textContent = text; };   // the picture underneath stays
  try {
    library ||= api('GET', '/library.json');
    const [shared, source] = await Promise.all([library, api('GET', `/api/effects/${id}/source`)]);
    if (!dialog.open) return;
    player = createPlayer(canvas, shared);
    if (!player) return still('This browser cannot play effects, so here is a picture of it.');
    if (!player.load(source.manifest, source.glsl).ok) return still('This effect does not play in this browser, so here is a picture of it.');
    loop = animate(player, canvas);
    loop.onlost = () => still('The effect was too heavy for this device and stopped.');
    const label = () => { play.textContent = loop.playing ? 'Pause' : 'Play'; };
    play.hidden = false; play.onclick = () => { loop.playing = !loop.playing; label(); }; label();
  } catch (e) { library = null; still(e.message); }
}

async function report(id, title) {
  if (!(await me)) {
    if (await ask('Sign in to report', [el('p', {}, 'Reports need an account, so that they are not sent by robots.')], ['in', 'Sign in with GitHub', true])) location.href = '/api/auth/start?next=/';
    return;
  }
  const reason = el('textarea', { rows: 4, maxLength: 1000 });
  if (!(await ask(`Report ${title}`, [el('label', { className: 'field' }, 'What is wrong with it?', reason)], ['send', 'Send report', true]))) return;
  let answer = 'Thank you. The admin will look at it.';
  try { await api('POST', '/api/reports', { id, reason: reason.value }); } catch (e) { answer = e.message; }
  await ask(answer, []);
}

try {
  const all = await api('GET', '/api/discover');
  if (all.length) show(all, 'All'); else $('effects').replaceChildren(el('li', {}, 'No effects are published yet.'));
} catch (e) { $('effects').replaceChildren(el('li', {}, 'The effects could not be loaded. ' + e.message)); }
