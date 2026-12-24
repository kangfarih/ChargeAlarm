// Shared by every page. Text from people only ever goes in as text, never as HTML.
export const $ = id => document.getElementById(id);

/** el('p', { className: 'soft' }, 'text', otherElement) */
export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'for' ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return e;
}

export async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  } catch { throw new Error('No connection. Please try again.'); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.error || 'Something went wrong. Please try again.'), { status: response.status, code: data?.code });
  return data;
}

/** Fills the bar at the top. Returns who is signed in, or null. */
export async function top() {
  const here = location.pathname, nav = el('nav', { 'aria-label': 'Pages' }), account = el('div', { className: 'account' });
  const link = (href, text) => el('a', { href, ...(here === href ? { 'aria-current': 'page' } : {}) }, text);
  nav.append(link('/', 'Discover'), link('/studio', 'Create'));
  $('top').replaceChildren(el('a', { className: 'brand', href: '/' }, el('img', { src: '/icon.svg', alt: '', width: 36, height: 36 }), el('span', {}, 'Battery Alarm ', el('span', {}, 'Effects Studio'))), nav, account);
  const me = await api('GET', '/api/me').catch(() => null);
  if (me?.admin) nav.append(link('/admin', 'Review'));
  account.append(...(me
    ? [el('span', { className: 'soft small' }, me.username), el('button', { onclick: async () => { await api('POST', '/api/auth/signout'); location.href = '/'; } }, 'Sign out')]
    : [el('a', { className: 'button', href: '/api/auth/start?next=' + encodeURIComponent(here), 'aria-label': 'Sign in with GitHub' }, 'Sign in')]));
  return me;
}

/** The page takes on the colour of the effect that is playing. */
export const light = glow => document.documentElement.style.setProperty('--glow', glow ? `rgb(${glow.map(v => Math.round(v * 255)).join(' ')})` : 'transparent');

/** A small choice of a few, like Charged or Low battery. */
export function choice(label, options, onpick) {
  const box = el('div', { className: 'choice', role: 'group', 'aria-label': label });
  const set = value => { box.replaceChildren(...options.map(([v, text]) => el('button', { 'aria-pressed': String(v === value), onclick: () => { set(v); onpick(v); box.querySelector('[aria-pressed=true]').focus(); } }, text))); };
  set(options[0][0]);
  return box;
}

export const face = (dim, low = false) => el('span', { className: 'face' + (dim ? ' dim' : ''), 'aria-hidden': 'true' },
  el('b', {}, low ? '20%' : '80%'), el('i', {}, low ? 'Plug in your charger' : 'Unplug your charger'));

/** Keeps an effect moving on its canvas until stop(). Someone who prefers less motion starts it themselves. */
export function animate(player, canvas, each = () => {}) {
  const loop = { playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, stop: () => { on = false; } };
  let on = true, last = 0;
  const step = now => {
    if (!on) return;
    if (loop.playing && last) player.state.time = (player.state.time + Math.min(0.1, (now - last) / 1000)) % 60;
    last = now;
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w && h) player.draw(w, h);
    if (player.lost()) { on = false; loop.onlost?.(); return; }
    each();
    requestAnimationFrame(step);
  };
  player.state.time = 3;
  requestAnimationFrame(step);
  return loop;
}

/** A question in a dialog. Resolves with the pressed button's value, or '' when closed. */
export function ask(title, children, ...buttons) {
  return new Promise(resolve => {
    const dialog = el('dialog', { className: 'small-dialog' }, el('h2', {}, title), ...children,
      el('div', { className: 'row' }, ...buttons.map(([value, text, main]) => el('button', { className: main ? 'main' : '', onclick: () => dialog.close(value) }, text)), el('button', { onclick: () => dialog.close('') }, buttons.length ? 'Cancel' : 'Close')));
    dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue); };
    document.body.append(dialog);
    dialog.showModal();
  });
}
