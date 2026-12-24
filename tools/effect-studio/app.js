// Effect Studio: preview and edit screen effects. Runs the same shader text the apps get.
import { assembleGlsl, paramsOf, paramUniform } from '/assemble.mjs';

const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const RENDER = q.has('render');            // used by tools/effects/render-web.mjs: one still frame
if (RENDER) { document.body.classList.add('render'); document.documentElement.style.background = 'transparent'; }

const VERT = `#version 300 es
out vec2 vUv;
void main() {
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    vUv = vec2(p.x, 1.0 - p.y);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

let data, cur, saved, program, uni = {}, errorLines = [];
const values = {};                 // parameter name -> current slider value
const state = { playing: true, time: 0, last: 0, fade: 1, fadeFrom: null, cursor: null };
const gl = $('gl').getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: RENDER });
if (!gl) document.body.textContent = 'This browser has no WebGL2.';

// ---------------------------------------------------------------- textures
const textures = [makeTex(), makeTex(), makeTex()];
function makeTex(rgba = [0, 0, 0, 255]) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  return t;
}
function setTexture(unit, source, wrap) {
  const mode = { repeat: gl.REPEAT, mirror: gl.MIRRORED_REPEAT, clamp: gl.CLAMP_TO_EDGE }[wrap || 'repeat'];
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
}
const imageCache = {};
function loadImage(file) {
  return imageCache[file] ||= new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('texture ' + file)); i.src = '/textures/' + file; });
}
async function bindEffectTextures() {
  for (let u = 0; u < 2; u++) { // grey placeholder until the images load
    gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, textures[u]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
  }
  const list = cur.manifest.textures || [];
  await Promise.all(list.map(async (t, u) => { try { setTexture(u, await loadImage(t.file), t.wrap); } catch (e) { log(e.message); } }));
}

// A stand-in for "whatever is on the screen", used behind the effect.
const sample = document.createElement('canvas');
function drawSample(w, h) {
  sample.width = w; sample.height = h;
  const c = sample.getContext('2d');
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
  const ctx2 = $('under').getContext('2d');
  $('under').width = w; $('under').height = h; ctx2.drawImage(sample, 0, 0);
  setTexture(2, sample, 'clamp');
}

// ---------------------------------------------------------------- program
function log(msg, ok) { const l = $('log'); l.textContent = msg; l.className = ok ? 'ok' : ''; }

function build() {
  const m = cur.manifest;
  const src = assembleGlsl({ common: data.common, platform: data.platform, effects: [{ manifest: m, glsl: cur.glsl }], mode: 'web', markStart: true });
  const full = `#version 300 es\n#define EFFECT ${m.id}\n${RENDER ? '#define FX_ONLY\n' : ''}${src}`;
  const startLine = full.split('\n').findIndex(l => l.startsWith('//@@EFFECT_START')) + 1;
  const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, full);
  errorLines = [];
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    const raw = gl.getShaderInfoLog(fs) || '';
    const lines = raw.split('\n').filter(Boolean).map(l => {
      const n = /ERROR: \d+:(\d+):/.exec(l);
      if (!n) return l;
      const rel = Number(n[1]) - startLine;
      if (rel >= 1) { errorLines.push(rel); return `line ${rel}: ${l.replace(/^ERROR: \d+:\d+:\s*/, '')}`; }
      return `shared library (line ${n[1]}): ${l.replace(/^ERROR: \d+:\d+:\s*/, '')}`;
    });
    log(lines.join('\n'));
    paintGutter();
    return false;
  }
  const p = gl.createProgram();
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { log(gl.getProgramInfoLog(p)); return false; }
  program = p; uni = {};
  for (const n of ['uSize', 'uTime', 'uStrength', 'uFade', 'uAmount', 'uKind', 'uPercent', 'uLive', 'uCursor', 'uTex0', 'uTex1', 'uScreen'])
    uni[n] = gl.getUniformLocation(p, n);
  for (const pr of paramsOf(m)) uni[pr.name] = gl.getUniformLocation(p, paramUniform(m.id, pr.name));
  log(`Compiled. ${full.split('\n').length} lines for ${m.title}.`, true);
  paintGutter();
  return true;
}

function size() {
  if (RENDER) return [360, 780];
  const dpr = Math.min(2, window.devicePixelRatio || 1), r = $('phone').getBoundingClientRect();
  return [Math.round(r.width * dpr), Math.round(r.height * dpr)];
}
let lastSize = [0, 0];
function frame(now) {
  if (!RENDER) requestAnimationFrame(frame);
  if (!program) return;
  const dt = state.last ? (now - state.last) / 1000 : 0; state.last = now;
  if (state.playing && !RENDER) { state.time += dt; if (state.time > 60) state.time = 0; $('time').value = state.time; }
  if (state.fadeFrom !== null) { state.fade = Math.max(0, 1 - (now - state.fadeFrom) / 400); if (state.fade <= 0) { state.fadeFrom = null; setTimeout(() => (state.fade = 1), 500); } }
  const [w, h] = size();
  if (w !== lastSize[0] || h !== lastSize[1]) {
    lastSize = [w, h]; $('gl').width = w; $('gl').height = h; drawSample(w, h);
  }
  $('timeLabel').textContent = state.time.toFixed(1) + ' s';
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);
  gl.uniform2f(uni.uSize, w, h);
  gl.uniform1f(uni.uTime, state.time);
  gl.uniform1f(uni.uStrength, Math.min(1, 0.6 + state.time / 50));
  gl.uniform1f(uni.uFade, state.fade);
  gl.uniform1f(uni.uAmount, 1);
  gl.uniform1f(uni.uKind, Number($('kind').value));
  gl.uniform1f(uni.uPercent, Number($('percent').value));
  gl.uniform1f(uni.uLive, Number($('mode').value));
  const cur2 = state.cursor || [w / 2, h / 2];
  gl.uniform2f(uni.uCursor, cur2[0], cur2[1]);
  for (let u = 0; u < 3; u++) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, textures[u]); }
  gl.uniform1i(uni.uTex0, 0); gl.uniform1i(uni.uTex1, 1); gl.uniform1i(uni.uScreen, 2);
  for (const pr of paramsOf(cur.manifest)) if (uni[pr.name]) gl.uniform1f(uni[pr.name], values[pr.name] ?? pr.default);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  fpsCount++; if (now - fpsT > 500) { $('fps').textContent = Math.round(fpsCount * 1000 / (now - fpsT)) + ' fps'; fpsCount = 0; fpsT = now; }
}
let fpsCount = 0, fpsT = 0;

// ---------------------------------------------------------------- UI
function select(id) {
  const e = data.effects.find(x => x.manifest.id === id);
  cur = { manifest: structuredClone(e.manifest), glsl: e.glsl };
  saved = JSON.stringify(cur);
  for (const k of Object.keys(values)) delete values[k];
  $('fn').textContent = id;
  $('code').value = cur.glsl;
  renderList(); renderMeta(); renderParams(); updateText(); mark();
  if (cur.manifest.native) { program = null; $('code').value = '// Drawn in Swift (macos/Sources/Effects.swift), so there is no shader to edit.'; $('code').readOnly = true; log('Native effect: Mac only.', true); return; }
  $('code').readOnly = false;
  bindEffectTextures();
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
      m.textures = t; mark(); bindEffectTextures(); build();
    };
    $('mTex' + i).onchange = apply; $('mWrap' + i).onchange = apply;
  }
}

function renderParams() {
  const m = cur.manifest, box = $('params');
  box.innerHTML = '';
  paramsOf(m).forEach((p, i) => {
    const builtin = i < 2, row = document.createElement('div');
    row.className = 'row p';
    const v = values[p.name] ?? p.default;
    row.innerHTML = `<label title="${p.note || ''}">${p.label || p.name}</label><input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}"><input type="number" step="${p.step}" value="${v}">`;
    const [, range, num] = row.children;
    const set = x => { values[p.name] = Number(x); range.value = x; num.value = x; };
    range.oninput = () => set(range.value); num.oninput = () => set(num.value);
    box.appendChild(row);
    if (!builtin) {
      const det = document.createElement('div');
      det.className = 'row p';
      det.innerHTML = `<span><code>p_${p.name}</code></span><span>default <input type="number" step="${p.step}" value="${p.default}" style="width:70px"> min <input type="number" value="${p.min}" style="width:60px"> max <input type="number" value="${p.max}" style="width:60px"> <button class="x" title="Remove">×</button></span><span></span>`;
      const [d, lo, hi] = det.querySelectorAll('input');
      const own = m.params.find(x => x.name === p.name);
      d.onchange = () => { own.default = Number(d.value); values[p.name] = own.default; mark(); renderParams(); };
      lo.onchange = () => { own.min = Number(lo.value); mark(); renderParams(); };
      hi.onchange = () => { own.max = Number(hi.value); mark(); renderParams(); };
      det.querySelector('button').onclick = () => { m.params = m.params.filter(x => x.name !== p.name); mark(); renderParams(); build(); };
      box.appendChild(det);
    } else {
      const d = document.createElement('div');
      d.className = 'row p';
      d.innerHTML = `<span></span><small class="hint">Saved default: ${p.default} (${p.note}). Move the slider to try; to change what the apps use, add your own parameter.</small><span></span>`;
      box.appendChild(d);
    }
  });
}
$('addParam').onclick = () => {
  const name = prompt('Parameter name (letters and digits, starts lowercase; use it in the shader as p_name):');
  if (!name) return;
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name) || paramsOf(cur.manifest).some(p => p.name === name)) return alert('That name is not allowed or already used.');
  cur.manifest.params.push({ name, label: name, min: 0, max: 2, default: 1, step: 0.01 });
  mark(); renderParams(); build();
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
  clearTimeout(rebuild); rebuild = setTimeout(build, 350);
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
// Publishing changes catalog/site on this computer; only Deploy puts it online.
async function run(message, work) {
  show(message);
  try { show((await work()).output); data = await (await fetch('/api/effects')).json(); if (!dirty()) select(cur.manifest.id); }
  catch (e) { show(e.message); }
}
$('publish').onclick = () => run('Checking and publishing…', async () => { await save(); return api('/api/publish', { id: cur.manifest.id }); });
$('unpublish').onclick = () => run('Unpublishing…', () => api('/api/unpublish', { id: cur.manifest.id }));
$('deploy').onclick = () => {
  if (!confirm('Put everything published on this computer online now?')) return;
  run('Deploying…', () => api('/api/deploy'));
};
$('new').onclick = () => {
  const title = prompt('Name of the new effect:');
  if (!title) return;
  const id = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!/^[a-z][a-z0-9]*$/.test(id) || data.effects.some(e => e.manifest.id === id)) return alert('Pick a name made of letters and digits that is not used yet.');
  const manifest = { id, title, textures: [], category: 'Magic', bundled: false, dimCenter: false, glow: [0.2, 0.6, 1], params: [{ name: 'amount', label: 'Amount', min: 0, max: 1.5, default: 1, step: 0.01 }] };
  const glsl = `vec4 ${id}() {\n    vec2 uv = vUv;\n    float e = edge(uv);\n    float pulse = 0.6 + 0.4 * sin(uTime * 3.0);\n    float glow = smoothstep(0.45, 1.1, e) * pulse * p_amount;\n    vec3 col = vec3(0.2, 0.6, 1.0);\n    if (uLive > 0.5) {\n        // Alarm screen: show a changed copy of the picture behind.\n        return liveOut(mix(scr(uv), col, glow), 1.0);\n    }\n    return paint(col, glow);\n}\n`;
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
data.effects = data.effects.filter(e => RENDER ? true : true);
if (RENDER) {
  $('kind').value = '0'; $('percent').value = '80'; $('mode').value = '0';
  state.playing = false; state.time = Number(q.get('t') || 3); state.fade = 1;
  const e = data.effects.find(x => x.manifest.id === q.get('id'));
  cur = { manifest: structuredClone(e.manifest), glsl: e.glsl };
  await bindEffectTextures();
  const ok = build();
  fetch('/api/render-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: cur.manifest.id, t: state.time, ok, log: $('log').textContent }) });
  if (!ok) document.title = 'FAILED ' + $('log').textContent; else { document.title = 'READY'; requestAnimationFrame(frame); }
} else {
  const want = q.get('id') || data.effects.find(e => !e.manifest.native)?.manifest.id;
  select(want);
  requestAnimationFrame(frame);
}
