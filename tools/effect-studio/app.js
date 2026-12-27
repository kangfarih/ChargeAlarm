// Effect Studio: preview and edit screen effects. Runs the same shader text the apps get.
import { BUILTIN_PARAMS } from '/shared/assemble.mjs';
import { addControl, migrateEffect, readControls, removeControl, setDefault } from '/shared/params.mjs';
import { createPlayer } from '/player.js';

const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const RENDER = q.has('render');            // used by tools/effects/render-web.mjs: one still frame
if (RENDER) { document.body.classList.add('render'); document.documentElement.style.background = 'transparent'; }

let data, cur, saved, errorLines = [];
const state = { playing: true, time: 0, last: 0, fade: 1, fadeFrom: null, cursor: null };
// A stand-in for "whatever is on the screen", used behind the effect.
function drawSample(c, w, h) {
  c.fillStyle = '#eef1f6'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#2f6fed'; c.fillRect(0, 0, w, 64 * h / 780);
  c.fillStyle = '#fff'; c.font = `600 ${18 * h / 780}px sans-serif`; c.fillText('Mail', 16, 40 * h / 780);
  for (let i = 0; i < 9; i++) {
    const y = (86 + i * 78) * h / 780, s = h / 780;
    c.fillStyle = '#fff'; c.fillRect(10, y, w - 20, 66 * s);
    c.fillStyle = ['#ff7a59', '#34c38f', '#5b8def', '#f4b740'][i % 4]; c.beginPath(); c.arc(40, y + 33 * s, 18 * s, 0, 7); c.fill();
    c.fillStyle = '#222'; c.font = `600 ${14 * s}px sans-serif`; c.fillText('Message ' + (i + 1), 70, y + 26 * s);
    c.fillStyle = '#8a93a6'; c.font = `${12 * s}px sans-serif`; c.fillText('A line of preview text for the screen behind the effect', 70, y + 48 * s);
  }
  $('under').width = w; $('under').height = h; $('under').getContext('2d').drawImage(c.canvas, 0, 0);
}

// ---------------------------------------------------------------- program
function log(msg, ok) { const l = $('log'); l.textContent = msg; l.className = ok ? 'ok' : ''; }

function build() {
  const r = player.load(cur.manifest, cur.glsl);
  errorLines = r.errors.map(e => e.line).filter(Boolean);
  log(r.ok ? `Compiled. ${r.lines} lines for ${cur.manifest.title}.` : r.errors.map(e => `${e.line ? 'line ' + e.line : 'shared library'}: ${e.text}`).join('\n'), r.ok);
  player.ready().catch(e => log(e.message));
  paintGutter();
  return r.ok;
}

function size() {
  if (RENDER) return [360, 780];
  const dpr = Math.min(2, window.devicePixelRatio || 1), r = $('phone').getBoundingClientRect();
  return [Math.round(r.width * dpr), Math.round(r.height * dpr)];
}
let lastSize = [0, 0];
function frame(now) {
  if (!RENDER) requestAnimationFrame(frame);
  const dt = state.last ? (now - state.last) / 1000 : 0; state.last = now;
  if (state.playing && !RENDER) { state.time += dt; if (state.time > 60) state.time = 0; $('time').value = state.time; }
  if (state.fadeFrom !== null) { state.fade = Math.max(0, 1 - (now - state.fadeFrom) / 400); if (state.fade <= 0) { state.fadeFrom = null; setTimeout(() => (state.fade = 1), 500); } }
  const [w, h] = size();
  lastSize = [w, h];
  $('timeLabel').textContent = state.time.toFixed(1) + ' s';
  Object.assign(player.state, { time: state.time, fade: state.fade, cursor: state.cursor, kind: Number($('kind').value), percent: Number($('percent').value), live: Number($('mode').value) });
  player.draw(w, h);
  fpsCount++; if (now - fpsT > 500) { $('fps').textContent = Math.round(fpsCount * 1000 / (now - fpsT)) + ' fps'; fpsCount = 0; fpsT = now; }
}
let fpsCount = 0, fpsT = 0;

// ---------------------------------------------------------------- UI
function select(id) {
  const e = data.effects.find(x => x.manifest.id === id);
  cur = { manifest: structuredClone(e.manifest), glsl: e.glsl };
  // The controls are declared in the code; an older effect gets its sliders moved there.
  Object.assign(cur, migrateEffect(cur.manifest, cur.glsl));
  delete cur.changed;
  saved = JSON.stringify(cur);
  for (const k of Object.keys(values)) delete values[k];
  $('fn').textContent = id;
  $('code').value = cur.glsl;
  renderList(); renderMeta(); renderParams(); updateText(); mark();
  if (cur.manifest.native) { player.clear(); $('code').value = '// Drawn in Swift (macos/Sources/Effects.swift), so there is no shader to edit.'; $('code').readOnly = true; log('Native effect: Mac only.', true); return; }
  $('code').readOnly = false;
  build();
}

function renderList() {
  $('effects').innerHTML = '';
  for (const e of data.effects) {
    const li = document.createElement('li');
    li.className = e.manifest.id === cur?.manifest.id ? 'on' : '';
    li.innerHTML = `<span>${e.manifest.title}</span><small>${e.manifest.native ? 'Mac' : ''}</small>`;
    li.onclick = () => { if (dirty() && !confirm('Discard unsaved changes?')) return; select(e.manifest.id); };
    $('effects').appendChild(li);
  }
}

const dirty = () => !!cur && JSON.stringify(cur) !== saved;
function mark() { $('dirty').textContent = dirty() ? 'unsaved' : ''; }

const hex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const unhex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

function renderMeta() {
  const m = cur.manifest, tex = m.textures || [];
  const opts = ['', ...data.textureFiles].map(f => `<option value="${f}">${f || '(none)'}</option>`).join('');
  $('meta').innerHTML = `
    <div class="row"><label>Name</label><input type="text" id="mTitle" value="${m.title.replace(/"/g, '&quot;')}"></div>
    <div class="row"><label>Id</label><span><code>${m.id}</code> (fixed once the effect exists)</span></div>
    <div class="row"><label>Category</label><input type="text" id="mCat" list="cats" value="${(m.category || 'Other').replace(/"/g, '&quot;')}"><datalist id="cats"><option>Magic</option><option>Weather</option><option>Alert</option><option>Retro</option></datalist></div>
    <div class="row"><label>Mac glow</label><input type="color" class="sw" id="mGlow" value="${hex(m.glow)}"></div>
    <div class="row"><label>Dim middle</label><span><input type="checkbox" id="mDim" ${m.dimCenter ? 'checked' : ''}> keeps text readable</span></div>
    ${[0, 1].map(i => `<div class="row"><label>Texture ${i}</label><span><select id="mTex${i}">${opts}</select> <select id="mWrap${i}"><option>repeat</option><option>mirror</option><option>clamp</option></select></span></div>`).join('')}`;
  $('mTitle').oninput = e => { m.title = e.target.value; mark(); };
  $('mCat').oninput = e => { m.category = e.target.value.trim() || 'Other'; mark(); };
  $('mGlow').oninput = e => { m.glow = unhex(e.target.value); mark(); };
  $('mDim').onchange = e => { m.dimCenter = e.target.checked; mark(); updateText(); };
  for (const i of [0, 1]) {
    $('mTex' + i).value = tex[i]?.file || ''; $('mWrap' + i).value = tex[i]?.wrap || 'repeat';
    const apply = () => {
      const t = [0, 1].map(k => ({ file: $('mTex' + k).value, wrap: $('mWrap' + k).value })).filter(x => x.file);
      m.textures = t; mark(); build();
    };
    $('mTex' + i).onchange = apply; $('mWrap' + i).onchange = apply;
  }
}

function renderParams() {
  const box = $('params'), read = readControls(cur.glsl);
  box.innerHTML = '';
  for (const e of read.errors) { const r = document.createElement('div'); r.className = 'row p'; r.textContent = `line ${e.line}: ${e.text}`; box.appendChild(r); }
  [...BUILTIN_PARAMS, ...read.params].forEach((p, i) => {
    const builtin = i < 2, row = document.createElement('div');
    row.className = 'row p';
    const v = values[p.name] ?? p.default, label = document.createElement('label');
    label.textContent = p.label || p.name; label.title = p.note || '';
    row.appendChild(label);
    const set = x => { values[p.name] = x; };
    const slider = (start, put) => {
      const range = Object.assign(document.createElement('input'), { type: 'range', min: p.min, max: p.max, step: p.step || 0.01, value: start });
      const num = Object.assign(document.createElement('input'), { type: 'number', step: p.step || 0.01, value: start });
      range.oninput = () => { num.value = range.value; put(Number(range.value)); };
      num.oninput = () => { range.value = num.value; put(Number(num.value)); };
      return [range, num];
    };
    if (p.type === 'vec2') {
      const at = [...v], span = document.createElement('span');
      for (const k of [0, 1]) span.append(...slider(at[k], n => { at[k] = n; set([...at]); }));
      row.append(span, document.createElement('span'));
    } else if (p.type === 'color') {
      const c = Object.assign(document.createElement('input'), { type: 'color', value: hex(v) });
      c.oninput = () => set(unhex(c.value)); row.append(c, document.createElement('span'));
    } else if (p.type === 'choice') {
      const sel = document.createElement('select');
      p.options.forEach((o, k) => sel.add(new Option(o, k)));
      sel.value = v; sel.onchange = () => set(Number(sel.value)); row.append(sel, document.createElement('span'));
    } else if (p.type === 'bool') {
      const b = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!v });
      b.onchange = () => set(b.checked); row.append(b, document.createElement('span'));
    } else row.append(...slider(v, set));
    box.appendChild(row);
    const det = document.createElement('div');
    det.className = 'row p';
    if (!builtin) {
      det.innerHTML = `<span><code>p_${p.name}</code></span><span><button class="def">Use as default</button> <button class="x" title="Remove">×</button></span><span></span>`;
      det.querySelector('.def').onclick = () => { if (values[p.name] === undefined) return; editCode(setDefault(cur.glsl, p.name, values[p.name])); delete values[p.name]; };
      det.querySelector('.x').onclick = () => { delete values[p.name]; editCode(removeControl(cur.glsl, p.name)); };
    } else det.innerHTML = `<span></span><small class="hint">Saved default: ${p.default} (${p.note}). Move the slider to try; to change what the apps use, add your own control.</small><span></span>`;
    box.appendChild(det);
  });
}
// The Parameters panel changes the declarations at the top of the code.
function editCode(glsl) { cur.glsl = glsl; $('code').value = glsl; mark(); paintGutter(); renderParams(); build(); }
$('addParam').onclick = () => {
  const name = prompt('Control name (letters and digits, starts lowercase; use it in the shader as p_name):');
  if (!name) return;
  const kind = prompt('Kind: float, vec2, color, choice or bool', 'float');
  try { editCode(addControl(cur.glsl, name.trim(), (kind || 'float').trim())); } catch (e) { alert(e.message); }
};

function updateText() {
  const low = $('kind').value === '1', p = $('percent').value, m = cur?.manifest;
  $('percentLabel').textContent = p + '%';
  $('bigPercent').textContent = p + '%';
  $('headline').textContent = low ? 'Plug in your charger' : 'Unplug your charger';
  $('body').textContent = `Battery is at ${p}% (alert set at ${low ? 20 : 80}%).`;
  const live = $('mode').value === '1', text = $('showText').checked;
  $('text').style.display = text ? '' : 'none';
  $('dim').style.display = live && text ? 'block' : 'none';
  $('dimCenter').style.display = live && text && m?.dimCenter ? 'block' : 'none';
  $('under').style.display = live ? 'none' : '';
  $('phone').className = $('shape').value === 'wide' ? 'wide' : '';
}

// Code editor
function paintGutter() {
  const n = $('code').value.split('\n').length;
  $('gutter').innerHTML = Array.from({ length: n }, (_, i) => errorLines.includes(i + 1) ? `<span class="bad">${i + 1}</span>` : i + 1).join('\n');
  $('gutter').scrollTop = $('code').scrollTop;
}
let rebuild;
$('code').addEventListener('input', () => {
  cur.glsl = $('code').value; mark(); errorLines = []; paintGutter();
  clearTimeout(rebuild); rebuild = setTimeout(() => { build(); renderParams(); }, 350);
});
$('code').addEventListener('scroll', () => ($('gutter').scrollTop = $('code').scrollTop));
$('code').addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  const t = e.target, s = t.selectionStart;
  t.value = t.value.slice(0, s) + '    ' + t.value.slice(t.selectionEnd);
  t.selectionStart = t.selectionEnd = s + 4;
  t.dispatchEvent(new Event('input'));
});

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || r.statusText);
  return j;
}
async function save() {
  const m = cur.manifest;
  await api('/api/save', { id: m.id, manifest: m, glsl: cur.glsl });
  const e = data.effects.find(x => x.manifest.id === m.id);
  if (e) { e.manifest = structuredClone(m); e.glsl = cur.glsl; } else data.effects.splice(data.effects.length - 1, 0, { manifest: structuredClone(m), glsl: cur.glsl });
  saved = JSON.stringify(cur); mark(); renderList();
}
const show = t => ($('out').textContent = t);
$('save').onclick = async () => { try { await save(); show('Saved effects/fx/' + cur.manifest.id); } catch (e) { show('Not saved: ' + e.message); } };
$('saveBuild').onclick = async () => {
  try { await save(); const r = await api('/api/build'); show('Saved and built.\n' + (r.wrote.length ? 'Updated:\n  ' + r.wrote.join('\n  ') : 'Generated files were already up to date.') + '\n\nNext: build and release the apps as usual.'); }
  catch (e) { show('Not built: ' + e.message); }
};
$('check').onclick = async () => { show('Checking the Metal version (needs a Mac)…'); try { const r = await api('/api/check'); show((r.ok ? 'OK\n' : 'FAILED\n') + r.output); } catch (e) { show(e.message); } };
$('revert').onclick = () => select(cur.manifest.id);
$('new').onclick = () => {
  const title = prompt('Name of the new effect:');
  if (!title) return;
  const id = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!/^[a-z][a-z0-9]*$/.test(id) || data.effects.some(e => e.manifest.id === id)) return alert('Pick a name made of letters and digits that is not used yet.');
  const manifest = { id, title, textures: [], category: 'Magic', bundled: false, dimCenter: false, glow: [0.2, 0.6, 1], params: [] };
  const glsl = `uniform float p_amount; // @label("Amount") @range(0.0, 1.5) @default(1.0)\nvec4 ${id}() {\n    vec2 uv = vUv;\n    float e = edge(uv);\n    float pulse = 0.6 + 0.4 * sin(uTime * 3.0);\n    float glow = smoothstep(0.45, 1.1, e) * pulse * p_amount;\n    vec3 col = vec3(0.2, 0.6, 1.0);\n    if (uLive > 0.5) {\n        // Alarm screen: show a changed copy of the picture behind.\n        return liveOut(mix(scr(uv), col, glow), 1.0);\n    }\n    return paint(col, glow);\n}\n`;
  data.effects.splice(data.effects.length - 1, 0, { manifest, glsl });
  cur = null; select(id); cur.manifest.title = title; saved = ''; mark();
};

// Player controls
$('play').onclick = () => { state.playing = !state.playing; $('play').textContent = state.playing ? 'Pause' : 'Play'; };
$('time').oninput = e => { state.time = Number(e.target.value); };
for (const id of ['kind', 'percent', 'mode', 'shape', 'showText']) $(id).addEventListener('input', updateText);
$('fadeOut').onclick = () => { state.fadeFrom = performance.now(); };
$('gl').addEventListener('pointermove', e => {
  const r = e.target.getBoundingClientRect(), [w, h] = lastSize;
  state.cursor = [(e.clientX - r.left) / r.width * w, (e.clientY - r.top) / r.height * h];
});

// ---------------------------------------------------------------- start
data = await (await fetch('/api/effects')).json();
const player = createPlayer($('gl'), { common: data.common, platform: data.platform, backdrop: drawSample, still: RENDER });
if (!player) document.body.textContent = 'This browser has no WebGL2.';
const values = player.values;      // parameter name -> current slider value
if (RENDER) {
  $('kind').value = '0'; $('percent').value = '80'; $('mode').value = '0';
  state.playing = false; state.time = Number(q.get('t') || 3); state.fade = 1;
  const e = data.effects.find(x => x.manifest.id === q.get('id'));
  cur = { manifest: structuredClone(e.manifest), glsl: e.glsl };
  const ok = build();
  await player.ready().catch(() => {});
  fetch('/api/render-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: cur.manifest.id, t: state.time, ok, log: $('log').textContent }) });
  if (!ok) document.title = 'FAILED ' + $('log').textContent; else { document.title = 'READY'; requestAnimationFrame(frame); }
} else {
  const want = q.get('id') || data.effects.find(e => !e.manifest.native)?.manifest.id;
  select(want);
  requestAnimationFrame(frame);
}
