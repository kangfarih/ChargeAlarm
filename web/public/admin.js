import { $, animate, api, ask, choice, el, face, top } from '/common.js';
import { createPlayer } from '/player.js';

const main = $('main'), me = await top();
if (!me?.admin) {
  main.replaceChildren(el('h1', {}, 'Only the admin can review effects'), me ? el('p', {}, 'You are signed in as ' + me.username + '.') : el('a', { className: 'button main', href: '/api/auth/start?next=/admin' }, 'Sign in with GitHub'));
} else {
  const library = await api('GET', '/library.json');
  const message = el('p', { 'aria-live': 'polite' }), waiting = el('div'), published = el('div'), reports = el('div'), blocked = el('div');
  const part = (title, box) => el('section', {}, el('h2', {}, title), box);
  main.className = 'review';
  main.replaceChildren(el('h1', {}, 'Review'), message, part('Waiting for review', waiting), part('Reports', reports), part('Published', published), part('Blocked people', blocked));

  const say = (text, bad) => { message.textContent = text; message.className = bad ? 'bad' : ''; };
  const act = async (text, job) => { try { await job(); say(text); } catch (e) { say(e.message, true); } await refresh(); };
  const when = t => new Date(t).toLocaleString();
  const row = (...children) => el('div', { className: 'row' }, ...children);
  const entry = (picture, title, about, ...buttons) => el('div', { className: 'entry' }, picture && el('img', { src: '/' + picture, alt: '', loading: 'lazy' }), el('div', {}, el('strong', {}, title), about && el('p', { className: 'soft small' }, about)), ...buttons);
  const orNone = (items, text) => (items.length ? items : [el('p', { className: 'soft' }, text)]);

  const unpublish = async (id, title) => {
    if (await ask(`Unpublish ${title}?`, [el('p', {}, 'It disappears from this site and from the list in the app. Phones that installed it keep it.')], ['yes', 'Unpublish', true]))
      act(`${title} is unpublished.`, () => api('POST', '/api/admin/unpublish', { id }));
  };
  const block = async (githubId, name) => {
    if (await ask(`Block ${name}?`, [el('p', {}, 'They can no longer make or submit effects, and what they have waiting is withdrawn. What is published stays until you unpublish it.')], ['yes', 'Block', true]))
      act(`${name} is blocked.`, () => api('POST', `/api/admin/people/${githubId}/block`, { blocked: true }));
  };

  async function refresh() {
    try {
      const [subs, live, told, people] = await Promise.all(['/api/admin/submissions', '/api/discover', '/api/admin/reports', '/api/admin/people'].map(p => api('GET', p)));
      waiting.replaceChildren(...orNone(subs.map(s => entry(null, s.manifest.title, `by ${s.username}, ${when(s.created_at)}${s.published_source ? ', an update' : ''}`, el('button', { className: 'main', onclick: () => open(s) }, 'Review'))), 'Nothing is waiting.'));
      reports.replaceChildren(...orNone(told.map(r => el('div', { className: 'entry' }, el('div', {}, el('strong', {}, r.title || r.id), el('p', {}, r.reason), el('p', { className: 'soft small' }, `from ${r.reporter || 'someone'}, ${when(r.created_at)}`)),
        row(r.title && el('button', { onclick: () => unpublish(r.id, r.title) }, 'Unpublish'), r.author_id && r.author_id !== me.githubId && el('button', { onclick: () => block(r.author_id, r.author) }, `Block ${r.author}`),
          el('button', { onclick: () => act('The report is closed.', () => api('POST', `/api/admin/reports/${r.number}/close`)) }, 'Close report')))), 'No open reports.'));
      published.replaceChildren(...orNone(live.map(e => entry(e.entry.thumb, e.entry.title, `version ${e.version}${e.author ? ', by ' + e.author : ''}`, el('button', { onclick: () => unpublish(e.id, e.entry.title) }, 'Unpublish'))), 'Nothing is published.'));
      blocked.replaceChildren(...orNone(people.map(p => entry(null, p.username || `account ${p.github_id}`, '', el('button', { onclick: () => act('Unblocked.', () => api('POST', `/api/admin/people/${p.github_id}/block`, { blocked: false })) }, 'Unblock'))), 'Nobody.'));
    } catch (e) { say(e.message, true); }
  }

  function open(s) {
    const canvas = el('canvas'), note = el('p', { className: 'small soft', 'aria-live': 'polite' }, 'Read the code first. A bad effect can freeze this page once it plays.');
    const approve = el('button', { className: 'main', disabled: true }, 'Approve and publish'), reason = el('textarea', { rows: 3, maxLength: 1000 });
    const play = el('button', {}, 'Play');
    let low = 0, live = 1;
    const kind = choice('Alarm', [[0, 'Charged'], [1, 'Low battery']], v => { low = v; view(); });
    const mode = choice('Where it plays', [[1, 'Alarm screen'], [0, 'Over other apps']], v => { live = v; view(); });
    const dialog = el('dialog', {}, el('div', { className: 'detail' },
      el('div', {}, el('div', { className: 'screen' }, canvas, face(s.manifest.dimCenter)), el('p'), row(play, kind, mode)),
      el('div', {}, el('h1', {}, s.manifest.title), el('p', { className: 'soft' }, `${s.manifest.category}, by ${s.username}`), note, row(approve, el('button', { onclick: () => block(s.github_id, s.username).then(() => dialog.close()) }, 'Block this person')),
        el('p'), el('label', { className: 'field' }, 'Or say why not', reason), row(el('button', { onclick: refuse }, 'Reject'), el('button', { onclick: () => dialog.close() }, 'Close')))),
      el('h2', {}, s.published_source ? 'Changes from the published version' : 'Code'), code(s));
    let player, loop;
    dialog.onclose = () => { loop?.stop(); player?.destroy(); dialog.remove(); };
    const stop = text => { approve.disabled = true; note.textContent = text; note.className = 'small bad'; };
    const view = () => { if (player) Object.assign(player.state, { live, kind: low, percent: low ? 20 : 80 }); };
    play.onclick = () => {
      if (loop) { loop.playing = !loop.playing; play.textContent = loop.playing ? 'Pause' : 'Play'; return; }
      player = createPlayer(canvas, library);
      if (!player) return stop('This browser has no WebGL2, so it cannot check effects.');
      const r = player.load(s.manifest, s.glsl);
      if (!r.ok) return stop('It does not run: ' + r.errors.map(e => (e.line ? `line ${e.line}: ` : '') + e.text).join('; '));
      loop = animate(player, canvas);
      loop.playing = true; play.textContent = 'Pause'; view();
      loop.onlost = () => stop('It was too heavy and the graphics stopped. Better not to approve it.');
      note.textContent = 'It runs. Look for fast flashing, and check that the text stays readable.';
      approve.disabled = false;
    };
    const finish = async (text, job) => {
      approve.disabled = true;
      try { await job(); say(text); dialog.close(); await refresh(); } catch (e) {
        if (e.code === 'gone') { say(e.message, true); dialog.close(); await refresh(); return; }
        stop(e.message); approve.disabled = !loop || player.lost();
      }
    };
    approve.onclick = () => finish(`${s.manifest.title} is published.`, async () => api('POST', `/api/admin/submissions/${s.number}/approve`, { picture: await player.picture() }));
    function refuse() {
      if (!reason.value.trim()) return stop('Write a short note, so they know what to change.');
      finish(`${s.manifest.title} was rejected.`, () => api('POST', `/api/admin/submissions/${s.number}/reject`, { note: reason.value }));
    }
    document.body.append(dialog);
    dialog.showModal();
  }

  function code(s) {
    const now = s.glsl.split('\n'), line = (text, kind = '') => el('span', { className: kind }, text);
    const old = s.published_source?.split('\n');
    if (!old || old.length * now.length > 4e6) return el('pre', { className: 'code source' }, ...now.map(l => line(l)));
    // Longest common lines, so only real changes are marked.
    const n = old.length, m = now.length, best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = old[i] === now[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    const all = [];
    for (let i = 0, j = 0; i < n || j < m;) {
      if (i < n && j < m && old[i] === now[j]) { all.push(line('  ' + now[j])); i++; j++; }
      else if (j < m && (i >= n || best[i][j + 1] >= best[i + 1][j])) all.push(line('+ ' + now[j++], 'add'));
      else all.push(line('- ' + old[i++], 'del'));
    }
    return el('pre', { className: 'code source' }, ...all);
  }
  await refresh();
}
