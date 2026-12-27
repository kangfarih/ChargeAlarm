// Plays one effect on a canvas with WebGL2, from the same shader text the apps get.
import { assembleGlsl, paramsOf, paramUniform, withControls } from '/shared/assemble.mjs';
import { readControls } from '/shared/params.mjs';

const VERT = `#version 300 es
out vec2 vUv;
void main() {
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    vUv = vec2(p.x, 1.0 - p.y);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The alarm screen's own background, for pictures and for trying an effect. */
export function alarmBackdrop(c, w, h, color = '#455a64') {
  const s = h / 780;
  c.fillStyle = '#05080a'; c.fillRect(0, 0, w, h);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, color); g.addColorStop(1, '#05080a');
  c.globalAlpha = 0.8; c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.globalAlpha = 1;
  // The same soft light as in the app (EffectView.backdropPicture).
  for (const [x, y, r] of [[0.1, 0.1, 260], [0.95, 0.36, 230], [0.1, 0.68, 270], [0.85, 0.92, 230]]) {
    const light = c.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * s);
    light.addColorStop(0, 'rgba(255,255,255,.22)'); light.addColorStop(0.5, 'rgba(255,255,255,.07)'); light.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = light; c.fillRect(0, 0, w, h);
  }
}

/**
 * [still] keeps the last frame readable, for tools that save the page as a picture.
 * [backdrop](context, width, height) draws what the effect sees behind it.
 */
export function createPlayer(canvas, { common, platform, backdrop = alarmBackdrop, still = false }) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: still });
  if (!gl) return null;
  const behind = document.createElement('canvas');
  // detail: the detail level to try (null = the effect's own default).
  const state = { time: 0, fade: 1, live: 1, kind: 0, percent: 80, cursor: null, detail: null };
  const values = {};
  let program = null, uni = {}, manifest = null, ready = Promise.resolve(), size = [0, 0];

  const textures = [0, 1, 2].map(() => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    return t;
  });
  function setTexture(unit, source, wrap) {
    const mode = { repeat: gl.REPEAT, mirror: gl.MIRRORED_REPEAT, clamp: gl.CLAMP_TO_EDGE }[wrap || 'repeat'];
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    // vUv uses a top-left origin. WebGL image/canvas uploads otherwise keep
    // the source's bottom as v=0, which turns texture effects upside down.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
  }
  const images = {};
  const loadImage = file => (images[file] ||= new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not load the texture ' + file)); i.src = '/textures/' + file; }));
  function useTextures(list) {
    for (let u = 0; u < 2; u++) { // grey until the pictures load
      gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, textures[u]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    }
    return Promise.all(list.map(async (t, u) => { const image = await loadImage(t.file); if (manifest.textures === list) setTexture(u, image, t.wrap); }));
  }

  /** Compiles an effect. Errors carry the line number in the effect's own code, or null for the shared code. */
  function load(m, glsl) {
    const declared = readControls(glsl);
    if (declared.errors.length) { program = null; return { ok: false, errors: declared.errors }; }
    let src;
    try { src = assembleGlsl({ common, platform, effects: [{ manifest: m, glsl }], mode: 'web', markStart: true, detail: state.detail ?? undefined }); }
    catch (e) { program = null; return { ok: false, errors: [{ line: null, text: `Check the brackets of paint( and liveOut(: ${e.message}` }] }; }
    const full = `#version 300 es\n#define EFFECT ${m.id}\n${still ? '#define FX_ONLY\n' : ''}${src}`;
    const start = full.split('\n').findIndex(l => l.startsWith('//@@EFFECT_START')) + 1;
    const fail = (...errors) => { program = null; return { ok: false, errors }; };
    if (gl.isContextLost()) return fail({ line: null, text: 'The graphics of this page stopped, which a heavy effect can cause. Reload the page.' });
    const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
    const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, full);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      return fail(...(gl.getShaderInfoLog(fs) || 'The shader did not compile.').replace(/\0/g, '').split('\n').filter(Boolean).map(l => {
        const n = /^ERROR: \d+:(\d+):\s*/.exec(l), line = n ? Number(n[1]) - start : 0;
        return { line: line >= 1 ? line : null, text: n ? l.slice(n[0].length) : l };
      }));
    }
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return fail({ line: null, text: gl.getProgramInfoLog(p) || 'The shader did not link.' });
    if (program) gl.deleteProgram(program);
    program = p; uni = {};
    for (const n of ['uSize', 'uTime', 'uStrength', 'uFade', 'uAmount', 'uKind', 'uPercent', 'uLive', 'uCursor', 'uTex0', 'uTex1', 'uScreen']) uni[n] = gl.getUniformLocation(p, n);
    manifest = { ...withControls(m, glsl), textures: m.textures || [] };
    for (const pr of paramsOf(manifest)) uni[pr.name] = gl.getUniformLocation(p, paramUniform(m.id, pr.name));
    ready = useTextures(manifest.textures);
    ready.catch(() => {});
    return { ok: true, errors: [], lines: full.split('\n').length };
  }

  function setControl(at, p, v) {
    if (p.type === 'vec2') gl.uniform2f(at, v[0], v[1]);
    else if (p.type === 'color') gl.uniform3f(at, v[0], v[1], v[2]);
    else if (p.type === 'choice') gl.uniform1i(at, v);
    else if (p.type === 'bool') gl.uniform1i(at, v ? 1 : 0);
    else gl.uniform1f(at, v);
  }

  function draw(w, h) {
    if (!program || gl.isContextLost()) return false;
    if (w !== size[0] || h !== size[1]) {
      size = [w, h]; canvas.width = w; canvas.height = h; behind.width = w; behind.height = h;
      backdrop(behind.getContext('2d'), w, h);
      setTexture(2, behind, 'clamp');
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform2f(uni.uSize, w, h);
    gl.uniform1f(uni.uTime, state.time);
    gl.uniform1f(uni.uStrength, Math.min(1, 0.6 + state.time / 50));
    gl.uniform1f(uni.uFade, state.fade);
    gl.uniform1f(uni.uAmount, 1);
    gl.uniform1f(uni.uKind, state.kind);
    gl.uniform1f(uni.uPercent, state.percent);
    gl.uniform1f(uni.uLive, state.live);
    gl.uniform2f(uni.uCursor, ...(state.cursor || [w / 2, h / 2]));
    for (let u = 0; u < 3; u++) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, textures[u]); }
    gl.uniform1i(uni.uTex0, 0); gl.uniform1i(uni.uTex1, 1); gl.uniform1i(uni.uScreen, 2);
    for (const pr of paramsOf(manifest)) if (uni[pr.name]) setControl(uni[pr.name], pr, values[pr.name] ?? pr.default);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  return {
    state, values, load, draw, behind,
    /**
     * Milliseconds a frame at w by h, over [frames] frames, waiting for the graphics to finish. null when no effect
     * runs. It draws on this player's canvas, so use a player of its own that nobody sees.
     */
    measure(w, h, frames = 20) {
      if (!program || gl.isContextLost()) return null;
      const keep = state.time, px = new Uint8Array(4);
      const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // waits for the frames before it
      draw(w, h); sync();
      const start = performance.now();
      for (let i = 0; i < frames; i++) { state.time = keep + i / 60; draw(w, h); }
      sync();
      state.time = keep;
      return gl.isContextLost() ? null : (performance.now() - start) / frames;
    },
    /** The effect's controls, after the last load that ran: the built-in two first. */
    controls: () => (manifest ? paramsOf(manifest) : []),
    ready: () => ready,
    /** What the effect sees behind it on the alarm screen: draw(context, width, height), or null for the alarm's own. */
    useBackdrop(draw) { backdrop = draw || alarmBackdrop; size = [0, 0]; },
    clear: () => { program = null; },
    lost: () => gl.isContextLost(),
    /** The small picture the app shows, as base64 JPEG: the effect on the alarm screen, with its saved settings. */
    async picture() {
      await ready;
      const keep = [{ ...state }, { ...values }, size, backdrop];
      const out = document.createElement('canvas');
      out.width = 360; out.height = 780;
      try {
        for (const k of Object.keys(values)) delete values[k];
        Object.assign(state, { time: 4, fade: 1, live: 1, kind: 0, percent: 80, cursor: null });
        backdrop = alarmBackdrop; size = [0, 0];
        if (!draw(360, 780)) throw new Error('The effect is not running, so there is no picture of it.');
        const c = out.getContext('2d');
        c.drawImage(behind, 0, 0); c.drawImage(canvas, 0, 0);
      } finally { Object.assign(state, keep[0]); Object.assign(values, keep[1]); size = [0, 0]; backdrop = keep[3]; }
      return out.toDataURL('image/jpeg', 0.86).split(',')[1];
    },
    destroy() { program = null; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
