import { $, animate, api, ask, choice, el, face, light, top } from '/common.js';
import { createPlayer } from '/player.js';
import { paramsOf } from '/shared/assemble.mjs';
import { CATEGORIES, checkManifest, checkOnline, idFromTitle } from '/shared/rules.mjs';

const main = $('main'), me = await top();
if (!me) {
  main.className = '';
  main.replaceChildren(el('h1', {}, 'Make your own effect'), el('p', { className: 'soft' }, 'Write it, try it on a phone screen, and submit it for review.'),
    el('a', { className: 'button main', href: '/api/auth/start?next=/studio' }, 'Sign in with GitHub'));
} else if (me.blocked) {
  main.className = '';
  main.replaceChildren(el('h1', {}, 'Your account has been blocked'), el('p', {}, 'You can still discover effects, but not make or submit them.'), forgetButton());
} else await studio();

function forgetButton() {
  return el('button', { className: 'quiet small', onclick: async () => {
    const sure = await ask('Delete your account?', [el('p', {}, 'Your drafts, submissions and username are removed for good. Effects of yours that were published stay, without your name.')], ['yes', 'Delete my account', true]);
    if (!sure) return;
    try { await api('DELETE', '/api/me'); location.href = '/'; } catch (e) { ask(e.message, []); }
  } }, 'Delete my account');
}

async function studio() {
  let library, mine;
  const pictures = {};
  const online = async () => { for (const e of await api('GET', '/api/discover').catch(() => [])) pictures[e.id] = '/' + e.entry.thumb; };
  try { [library, mine] = await Promise.all([api('GET', '/library.json'), api('GET', '/api/drafts'), online()]); }
  catch (e) { main.replaceChildren(el('p', { className: 'bad' }, e.message)); return; }

  let cur = null, saved = '', compiled = false, badLines = [], busy = false;
  const list = el('ul', { className: 'list' }), canvas = el('canvas'), under = el('div', { className: 'screen' }, canvas), status = el('p', { className: 'small' });
  const settings = el('div'), params = el('div'), gutter = el('pre', { className: 'code', 'aria-hidden': 'true' });
  const code = el('textarea', { className: 'code', spellcheck: false, wrap: 'off', 'aria-label': 'Shader code' });
  const log = el('pre', { className: 'code out', 'aria-live': 'polite' }), out = el('p', { className: 'small', 'aria-live': 'polite' }), actions = el('div', { className: 'row' });
  let low = 0, live = 1;
  const kind = choice('Alarm', [[0, 'Charged'], [1, 'Low battery']], v => { low = v; view(); });
  const mode = choice('Where it plays', [[1, 'Alarm screen'], [0, 'Over other apps']], v => { live = v; view(); });
  const play = el('button', {}, 'Pause'), name = el('h1');
  const parts = [el('div', { className: 'editor' }, gutter, code), el('div', { className: 'panel', hidden: true }, params, el('button', { onclick: addParam }, 'Add a parameter')), el('div', { className: 'panel', hidden: true }, settings)];
  const part = choice('What to edit', [[0, 'Code'], [1, 'Parameters'], [2, 'Settings']], v => parts.forEach((p, i) => { p.hidden = i !== v; }));
  const work = [el('section', { className: 'preview', 'aria-label': 'Preview' }, under, kind, mode, play),
    el('section', { className: 'work' }, el('div', { className: 'head' }, el('div', {}, name, status), actions), out, part, log, ...parts)];
  const welcome = el('section', { className: 'welcome' }, el('h1', {}, 'Create an effect'), el('p', { className: 'soft' }, 'Start from scratch with New effect, or build on one of these.'),
    el('ul', { className: 'grid' }, ...library.builtIn.map(e => el('li', {}, el('button', { className: 'card', onclick: () => create(e.manifest.id) }, el('img', { src: `/app/${e.manifest.id}.jpg`, alt: '', loading: 'lazy' }), el('span', { className: 'name' }, e.manifest.title))))));
  main.replaceChildren(el('aside', {}, el('button', { className: 'main', onclick: () => create() }, 'New effect'), el('h2', { hidden: !me.admin && !mine.length }, 'Your effects'), list, forgetButton()), welcome, ...work);
  for (const w of work) w.hidden = true;

  // A stand-in for whatever is on the phone's screen, for the "over other apps" view.
  function phone(c, w, h) {
    const s = h / 780;
    c.fillStyle = '#eef1f6'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2f6fed'; c.fillRect(0, 0, w, 64 * s);
    for (let i = 0; i < 9; i++) {
      const y = (86 + i * 78) * s;
      c.fillStyle = '#fff'; c.fillRect(10 * s, y, w - 20 * s, 66 * s);
      c.fillStyle = ['#ff7a59', '#34c38f', '#5b8def', '#f4b740'][i % 4]; c.beginPath(); c.arc(40 * s, y + 33 * s, 18 * s, 0, 7); c.fill();
      c.fillStyle = '#c3cad6'; c.fillRect(70 * s, y + 18 * s, 150 * s, 9 * s); c.fillRect(70 * s, y + 38 * s, 220 * s, 7 * s);
    }
  }
  const player = createPlayer(canvas, library);
  if (!player) { main.replaceChildren(el('p', { className: 'bad' }, 'The Studio needs WebGL2, which this browser does not have.')); return; }
  const loop = animate(player, canvas);
  loop.onlost = () => { compiled = false; log.textContent = 'The effect was too heavy and the preview stopped. Save your work, then reload the page.'; log.className = 'code out bad'; buttons(); };
  const label = () => { play.textContent = loop.playing ? 'Pause' : 'Play'; };
  play.onclick = () => { loop.playing = !loop.playing; label(); }; label();
  const other = el('canvas', { width: 360, height: 780 });
  phone(other.getContext('2d'), 360, 780);
  function view() {
    Object.assign(player.state, { live, kind: low, percent: low ? 20 : 80 });
    under.replaceChildren(...(live ? [] : [other]), canvas, ...(live ? [face(cur?.manifest.dimCenter, low === 1)] : []));
  }

  const text = () => JSON.stringify([cur.manifest, cur.glsl]);
  const dirty = () => !!cur && text() !== saved;
  addEventListener('beforeunload', e => { if (dirty()) e.preventDefault(); });
  const say = (message, bad) => { out.textContent = message; out.className = 'small' + (bad ? ' bad' : ''); };

  const about = d => {
    if (!d.revision) return d.untouched && (d !== cur || !dirty()) ? 'Comes with the app' : 'Not saved yet';
    const s = d.submission;
    if (s?.status === 'submitted') return 'Waiting for review';
    if (s?.status === 'rejected') return 'Not accepted';
    return d.published ? `Published, version ${d.published}` : 'Draft';
  };
  function drawList() {
    // The rows stay the same elements while someone types, so the list keeps its place and the focus.
    for (const d of mine) {
      const src = pictures[d.id];
      d.row ??= el('li', {}, el('button', { onclick: () => pick(d) }, el('img', { alt: '' }), el('span', {}, el('span'), el('small'))));
      const button = d.row.firstChild, [picture, words] = button.children;
      if (src && picture.getAttribute('src') !== src) picture.src = src;
      words.firstChild.textContent = d.manifest.title || d.id; words.lastChild.textContent = about(d);
      if (d === cur) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
    }
    if (mine.length !== list.children.length || mine.some((d, i) => d.row !== list.children[i])) list.replaceChildren(...mine.map(d => d.row));
  }
  function buttons() {
    drawList();
    if (!cur) return;
    const s = cur.submission, waits = s?.status === 'submitted';
    name.textContent = cur.manifest.title || cur.id;
    status.replaceChildren(about(cur), dirty() && about(cur) !== 'Not saved yet' ? ', with unsaved changes' : '',
      ...(waits && cur.published ? [`. Version ${cur.published} stays published meanwhile.`] : []),
      ...(s?.status === 'rejected' ? [el('br'), 'The admin wrote: ' + s.note] : []));
    const button = (label, onclick, main, off) => el('button', { onclick, className: main ? 'main' : '', disabled: busy || !!off }, label);
    actions.replaceChildren(
      button('Save', () => act('Saved.', save), !me.admin && waits, !dirty() && (cur.revision || cur.untouched)),
      ...(me.admin ? [button('Publish', publish, true, !compiled)] : waits ? [button('Withdraw', withdraw)] : [button('Submit for review', submit, true, !compiled)]),
      ...(me.admin && cur.published ? [button('Unpublish', unpublish)] : []),
      ...(cur.untouched && !cur.revision ? [] : [button('Delete', remove)]));
  }
  /** An effect of the app the way it ships. The admin has these in the list, ready to change and publish. */
  const original = e => ({ ...draftFrom(e, e.manifest.id, e.manifest.title), untouched: true });
  function draftFrom(base, id, title) {
    const { androidName, swiftCase, version, bundled, native, ...m } = structuredClone(base.manifest);
    return { id, manifest: { ...m, id, title }, glsl: base.glsl.replace(new RegExp(`^vec4 ${base.manifest.id}\\(\\)`, 'm'), `vec4 ${id}()`), revision: null, published: null, submission: null };
  }
  async function act(message, job) {
    if (busy) return;
    busy = true; buttons(); say('Working...');
    try { say((await job()) || message); } catch (e) { say(e.message, true); }
    busy = false; buttons();
  }
  async function reload() {
    const [fresh] = await Promise.all([api('GET', '/api/drafts'), online()]);
    for (const f of fresh) { const d = mine.find(x => x.id === f.id); if (d) Object.assign(d, { published: f.published, submission: f.submission, revision: f.revision }); else mine.push(f); }
  }
  async function save() {
    checkManifest({ ...cur.manifest, version: 1 }, cur.glsl, library.textureFiles);
    checkOnline(cur.manifest, cur.glsl);
    if (!dirty() && cur.revision) return;
    const sent = text();
    cur.revision = (await api('PUT', '/api/drafts/' + cur.id, { manifest: cur.manifest, glsl: cur.glsl, revision: cur.revision })).revision;
    saved = sent;
  }
  const mustRun = () => { clearTimeout(timer); if (!build()) throw new Error('Fix the shader first. The problem is shown under the code.'); };
  const publish = () => act('', async () => {
    mustRun(); await save();
    const picture = await player.picture();
    const r = await api('POST', '/api/admin/publish', { id: cur.id, picture });
    await reload();
    return `Published as version ${r.version}. The app offers it the next time it is opened.`;
  });
  const submit = () => act('Submitted. The admin will review it, and you will see the answer here.', async () => {
    mustRun(); await save();
    try { await api('POST', '/api/submissions', { id: cur.id }); } catch (e) {
      if (e.code !== 'terms') throw e;
      const yes = await ask('Before your first submission', [el('p', {}, 'The effect is your own work, and Battery Alarm may show it here and offer it in its apps for free. It stays yours.'), el('p', {}, el('a', { href: '/terms', target: '_blank' }, 'Read the full terms'))], ['yes', 'Accept and submit', true]);
      if (!yes) return 'Not submitted.';
      await api('POST', '/api/terms');
      await api('POST', '/api/submissions', { id: cur.id });
    }
    await reload();
  });
  const withdraw = () => act('Withdrawn. You can change it and submit it again.', async () => { await api('POST', `/api/submissions/${cur.submission.number}/withdraw`); await reload(); });
  const unpublish = async () => {
    if (await ask(`Unpublish ${cur.manifest.title}?`, [el('p', {}, 'It disappears from this site and from the list in the app. Phones that installed it keep it.')], ['yes', 'Unpublish', true]))
      act('Unpublished.', async () => { await api('POST', '/api/admin/unpublish', { id: cur.id }); await reload(); });
  };
  const remove = async () => {
    const extra = cur.published ? 'The published version stays published.' : 'This cannot be undone.';
    if (!(await ask(`Delete ${cur.manifest.title || cur.id}?`, [el('p', {}, extra)], ['yes', 'Delete', true]))) return;
    act('', async () => {
      if (cur.revision) await api('DELETE', '/api/drafts/' + cur.id);
      const base = me.admin && library.builtIn.find(e => e.manifest.id === cur.id);
      mine = mine.flatMap(d => (d !== cur ? [d] : base ? [original(base)] : [])); cur = null; saved = ''; player.clear();
      welcome.hidden = false; light(null); for (const w of work) w.hidden = true;
    });
  };

  async function pick(d) {
    if (d === cur || busy) return;
    if (dirty()) {
      if (!(await ask('Leave without saving?', [el('p', {}, `Your changes to ${cur.manifest.title} would be lost.`)], ['yes', 'Leave', true]))) return;
      if (!cur.revision && !cur.untouched) mine = mine.filter(x => x !== cur);
      else [cur.manifest, cur.glsl] = JSON.parse(saved);
    }
    cur = d; saved = d.revision || d.untouched ? text() : '';
    for (const k of Object.keys(player.values)) delete player.values[k];
    welcome.hidden = true; for (const w of work) w.hidden = false;
    code.value = d.glsl; say('');
    drawSettings(); drawParams(); view(); build(); light(d.manifest.glow);
    if (matchMedia('(max-width: 700px)').matches) work[0].scrollIntoView();
  }

  async function create(start = '') {
    const name = el('input', { maxLength: 40, placeholder: 'Northern lights' });
    const from = el('select', {}, el('option', { value: '' }, 'A simple glow'), ...library.builtIn.map(e => el('option', { value: e.manifest.id }, e.manifest.title)));
    from.value = start;
    const yes = await ask('New effect', [el('label', { className: 'field' }, 'Name', name), el('label', { className: 'field' }, 'Start from', from), el('p')], ['yes', 'Create', true]);
    if (!yes) return;
    const base = library.builtIn.find(e => e.manifest.id === from.value), title = name.value.trim(), id = idFromTitle(title);
    const no = !id ? 'The name needs at least one letter.' : mine.some(d => d.id === id) ? 'You already have an effect with that name.'
      : !me.admin && library.builtIn.some(e => e.manifest.id === id) ? 'That name is used by an effect in the app. Please pick another.' : '';
    if (no) { await ask(no, []); return; }
    const d = base ? draftFrom(base, id, title) : { id, revision: null, published: null, submission: null,
      manifest: { id, title, textures: [], category: 'Magic', dimCenter: false, glow: [0.2, 0.6, 1], params: [{ name: 'amount', label: 'Amount', min: 0, max: 1.5, default: 1, step: 0.01 }] },
      glsl: `vec4 ${id}() {\n    vec2 uv = vUv;                       // 0,0 is the top left of the screen\n    float pulse = 0.6 + 0.4 * sin(uTime * 3.0);\n    float glow = smoothstep(0.45, 1.1, edge(uv)) * pulse * p_amount;\n    vec3 col = vec3(0.2, 0.6, 1.0);\n    if (uLive > 0.5) {\n        // Alarm screen: change the picture behind.\n        return liveOut(mix(scr(uv), col, sat(glow)), 1.0);\n    }\n    // Over other apps: paint on top, see-through where the second value is 0.\n    return paint(col, glow);\n}\n` }, before = cur;
    mine.unshift(d);
    await pick(d);
    if (cur !== d) { mine = mine.filter(x => x !== d); cur = before; }
    drawList();
  }

  function drawSettings() {
    const m = cur.manifest, field = (name, input) => el('label', { className: 'field' }, name, input);
    const title = el('input', { value: m.title, maxLength: 40, oninput: () => { m.title = title.value; buttons(); } });
    const category = el('select', { onchange: () => { m.category = category.value; buttons(); } }, ...CATEGORIES.map(c => el('option', {}, c)));
    category.value = m.category;
    const dim = el('input', { type: 'checkbox', checked: !!m.dimCenter, onchange: () => { m.dimCenter = dim.checked; view(); buttons(); } });
    const slots = [0, 1].map(i => {
      const t = m.textures?.[i], file = el('select', { 'aria-label': `Texture ${i}` }, el('option', { value: '' }, 'None'), ...library.textureFiles.map(f => el('option', {}, f)));
      const wrap = el('select', { 'aria-label': `Texture ${i} at its edges` }, ...['repeat', 'mirror', 'clamp'].map(w => el('option', {}, w)));
      file.value = t?.file || ''; wrap.value = t?.wrap || 'repeat';
      return { file, wrap };
    });
    for (const s of slots) s.file.onchange = s.wrap.onchange = () => { m.textures = slots.filter(x => x.file.value).map(x => ({ file: x.file.value, wrap: x.wrap.value })); build(); };
    settings.replaceChildren(field('Name', title), field('Category', category), el('label', { className: 'row' }, dim, 'Darken the middle, so the text is easy to read'),
      el('p'), ...slots.map((s, i) => el('div', { className: 'field' }, el('span', { className: 'small soft' }, `Texture ${i}, uTex${i} in the shader`), el('div', { className: 'row' }, s.file, s.wrap))));
  }

  function drawParams() {
    const m = cur.manifest;
    params.replaceChildren(...paramsOf(m).map((p, i) => {
      const own = i >= 2 && m.params.find(x => x.name === p.name), value = player.values[p.name] ?? p.default;
      const range = el('input', { type: 'range', min: p.min, max: p.max, step: p.step || 0.01, value, 'aria-label': p.label || p.name }), number = el('input', { type: 'number', step: p.step || 0.01, value, 'aria-label': (p.label || p.name) + ' value' });
      const set = v => { player.values[p.name] = Number(v); range.value = number.value = v; };
      range.oninput = () => set(range.value); number.onchange = () => set(number.value);
      const edit = (key, text) => { const n = el('input', { type: 'number', step: 'any', value: own[key], 'aria-label': `${text} of ${p.name}`, onchange: () => { own[key] = Number(n.value); if (key === 'default') delete player.values[p.name]; drawParams(); build(); } }); return [text, n]; };
      return el('div', { className: 'param' }, el('span', {}, p.label || p.name), range, number,
        own && el('div', { className: 'edit soft' }, `p_${p.name}`, ...edit('default', 'starts at'), ...edit('min', 'from'), ...edit('max', 'to'), el('button', { onclick: () => { m.params = m.params.filter(x => x !== own); drawParams(); build(); } }, 'Remove')));
    }), el('p', { className: 'small soft' }, 'The sliders are for trying things out. People get the "starts at" value.'));
  }
  async function addParam() {
    const name = el('input', { maxLength: 40 });
    if (!(await ask('Add a parameter', [el('label', { className: 'field' }, 'Name, used in the shader as p_name', name)], ['yes', 'Add', true]))) return;
    const n = name.value.trim();
    if (!/^[a-z][a-zA-Z0-9]*$/.test(n) || paramsOf(cur.manifest).some(p => p.name === n)) { await ask('Use a name that is new here: letters and digits, starting with a small letter.', []); return; }
    cur.manifest.params.push({ name: n, label: n, min: 0, max: 2, default: 1, step: 0.01 });
    drawParams(); build();
  }

  let timer;
  function lines() {
    const n = code.value.split('\n').length;
    gutter.replaceChildren(...Array.from({ length: n }, (_, i) => el('span', { className: badLines.includes(i + 1) ? 'bad' : '' }, `${i + 1}\n`)));
    gutter.scrollTop = code.scrollTop;
  }
  function build() {
    const r = player.load(cur.manifest, cur.glsl);
    compiled = r.ok; badLines = r.errors.map(e => e.line).filter(Boolean);
    log.className = 'code out' + (r.ok ? ' soft' : ' bad');
    log.textContent = r.ok ? 'It runs.' : r.errors.map(e => (e.line ? `Line ${e.line}: ` : '') + e.text).join('\n');
    player.ready().catch(e => { log.textContent = e.message; });
    lines(); buttons();
    return r.ok;
  }
  code.oninput = () => { cur.glsl = code.value; badLines = []; lines(); clearTimeout(timer); timer = setTimeout(build, 350); };
  code.onscroll = () => { gutter.scrollTop = code.scrollTop; };
  for (const e of library.builtIn) pictures[e.manifest.id] ??= `/app/${e.manifest.id}.jpg`;
  if (me.admin) mine.push(...library.builtIn.filter(e => !mine.some(d => d.id === e.manifest.id)).map(original));
  drawList();
}
