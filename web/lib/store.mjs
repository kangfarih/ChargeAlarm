// The effects: drafts, submissions, and what is published.
import library from '../generated/library.json' with { type: 'json' };
import { effectGlsl } from '../shared/assemble.mjs';
import { checkManifest, checkOnline, ID, idFromTitle } from '../shared/rules.mjs';
import { query, tx } from './db.mjs';
import { Refused } from './http.mjs';
import { entryFor, nextVersion, signList } from './publishing.mjs';

export const builtIn = id => library.builtIn.find(e => e.manifest.id === id);

/** Keeps only the fields an effect has, and refuses anything that would not build. */
export function clean(id, manifest, glsl) {
  const m = manifest;
  if (!m || typeof m !== 'object' || typeof glsl !== 'string') throw new Refused(400, 'The effect is incomplete.');
  const list = x => (Array.isArray(x) ? x : []);
  const word = (x, most) => String(x ?? '').slice(0, most);
  // Such characters can break the database, or hide lines from whoever reviews the effect.
  const texts = [m.title, ...list(m.params).flatMap(p => [p?.name, p?.label])].filter(t => typeof t === 'string');
  if (texts.some(t => /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(t) || !t.isWellFormed()) || glsl.includes('\0') || !glsl.isWellFormed()) throw new Refused(400, 'The effect contains characters that are not allowed.');
  const result = {
    id, title: typeof m.title === 'string' ? m.title.trim() : '', category: m.category, dimCenter: m.dimCenter === true, glow: list(m.glow),
    textures: list(m.textures).map(t => ({ file: word(t?.file, 80), wrap: word(t?.wrap ?? 'repeat', 10) })),
    params: list(m.params).map(p => ({ name: word(p?.name, 40), label: word(p?.label || p?.name, 40), min: p?.min, max: p?.max, default: p?.default, step: Number.isFinite(p?.step) && p.step > 0 ? p.step : 0.01 })),
  };
  try {
    checkManifest({ ...result, version: 1 }, glsl, library.textureFiles);
    checkOnline(result, glsl);
    effectGlsl(result, glsl);   // fails on brackets that do not match
  } catch (e) { throw new Refused(400, e.message); }
  return result;
}

/** A name belongs to whoever used it first. Built-in names are the admin's. */
async function mustBeFree(client, person, id) {
  if (builtIn(id) && !person.admin) throw new Refused(409, 'That name is used by an effect in the app. Please pick another.');
  const { rows } = await client.query(
    `select owner from drafts where id = $1 union select owner from versions where id = $1
     union select owner from submissions where id = $1 and status = 'submitted'`, [id]);
  // An effect whose author deleted their account can only be taken over by the admin.
  if (rows.some(r => (r.owner === null ? !person.admin : r.owner !== person.githubId))) throw new Refused(409, 'That name is already used. Please pick another.');
}

export const drafts = person => query(
  `select d.id, d.manifest, d.glsl, d.revision,
     (select version from versions v where v.id = d.id and listed) as published,
     (select json_build_object('number', number, 'status', status, 'note', note) from submissions s
      where s.id = d.id and s.owner = d.owner order by number desc limit 1) as submission
   from drafts d where owner = $1 order by updated_at desc`, [person.githubId]);

export async function saveDraft(person, id, { manifest, glsl, revision }) {
  if (!ID.test(id)) throw new Refused(400, 'The name needs at least one letter.');
  const m = clean(id, manifest, glsl);
  return tx(async client => {
    await client.query('select 1 from people where github_id = $1 for update', [person.githubId]);
    await mustBeFree(client, person, id);
    if (revision) {
      const { rows } = await client.query(
        'update drafts set manifest = $1, glsl = $2, revision = revision + 1, updated_at = now() where id = $3 and owner = $4 and revision = $5 returning revision',
        [JSON.stringify(m), glsl, id, person.githubId, revision]);
      if (!rows.length) throw new Refused(409, 'This effect was changed or deleted somewhere else. Copy your code, then reload the page.');
      return rows[0];
    }
    if (id !== idFromTitle(m.title) && !(person.admin && builtIn(id))) throw new Refused(400, 'The name does not fit this effect. Please make it again.');
    const { rows: [{ count }] } = await client.query('select count(*)::int from drafts where owner = $1', [person.githubId]);
    if (count >= 50) throw new Refused(409, 'You have 50 effects, which is the most. Delete one first.');
    const { rows } = await client.query(
      'insert into drafts (id, owner, manifest, glsl) values ($1, $2, $3, $4) on conflict do nothing returning revision', [id, person.githubId, JSON.stringify(m), glsl]);
    if (!rows.length) throw new Refused(409, 'That name is already used. Please pick another.');
    return rows[0];
  });
}

const ownDraft = async (client, person, id) => {
  const { rows } = await client.query('select * from drafts where id = $1 and owner = $2', [id, person.githubId]);
  if (!rows.length) throw new Refused(404, 'You have no effect with that name.');
  return rows[0];
};

export const deleteDraft = (person, id) => tx(async client => {
  await ownDraft(client, person, id);
  await client.query(`delete from submissions where id = $1 and owner = $2 and status <> 'published'`, [id, person.githubId]);
  await client.query('delete from drafts where id = $1', [id]);
});

// ---------------------------------------------------------------- publishing

/** Waits for any other publishing to finish, so two at once cannot lose one or share a number. */
async function lockList(client) {
  await client.query(`insert into list (seq, text, signature) values (0, '', '') on conflict do nothing`);
  return (await client.query('select seq, retired from list for update')).rows[0];
}
async function saveList(client, seq, retired) {
  if (!process.env.EFFECTS_SIGNING_KEY) throw new Error('EFFECTS_SIGNING_KEY is not set');
  const { rows } = await client.query('select entry from versions where listed');
  const { text, signature } = signList({ seq, entries: rows.map(r => r.entry), retired }, process.env.EFFECTS_SIGNING_KEY);
  await client.query('update list set seq = $1, text = $2, signature = $3, retired = $4', [seq, text, signature, JSON.stringify(retired)]);
}

/** The picture the admin's browser drew: a JPEG of 360 by 780. */
function readPicture(base64) {
  const p = Buffer.from(typeof base64 === 'string' ? base64 : '', 'base64');
  const bad = () => new Refused(400, 'The picture of the effect is missing or has the wrong size.');
  if (p.length > 1_000_000 || p.length < 100 || p[0] !== 0xff || p[1] !== 0xd8) throw bad();
  for (let i = 2; i + 9 < p.length && p[i] === 0xff;) {
    const kind = p[i + 1];
    if (kind >= 0xc0 && kind <= 0xc2) { if (p.readUInt16BE(i + 5) === 780 && p.readUInt16BE(i + 7) === 360) return p; break; }
    i += 2 + p.readUInt16BE(i + 2);
  }
  throw bad();
}

export async function publishInto(client, { id, manifest, glsl, picture, owner }) {
  const m = clean(id, manifest, glsl), image = readPicture(picture);
  const list = await lockList(client);
  const { rows: [{ last }] } = await client.query('select max(version) as last from versions where id = $1', [id]);
  const version = nextVersion({ published: last ?? 0, retired: Object.hasOwn(list.retired, id) ? list.retired[id] : 0, builtIn: builtIn(id)?.manifest.version });
  const { entry, code } = entryFor(m, glsl, image, version);
  await client.query('update versions set listed = false where id = $1 and listed', [id]);
  await client.query('insert into versions (id, version, entry, code, picture, manifest, source, listed, owner) values ($1,$2,$3,$4,$5,$6,$7,true,$8)',
    [id, version, JSON.stringify(entry), code, image, JSON.stringify(m), glsl, owner]);
  const { [id]: _, ...retired } = list.retired;
  await saveList(client, list.seq + 1, retired);
  return { version, seq: list.seq + 1 };
}

export const publishDraft = (person, id, picture) => tx(async client => {
  const d = await ownDraft(client, person, id);
  return publishInto(client, { id, manifest: d.manifest, glsl: d.glsl, picture, owner: person.githubId });
});

export const unpublish = id => tx(async client => {
  const list = await lockList(client);
  const { rows } = await client.query('update versions set listed = false where id = $1 and listed returning version', [id]);
  if (!rows.length) throw new Refused(404, 'That effect is not published.');
  await saveList(client, list.seq + 1, { ...list.retired, [id]: rows[0].version });
  await client.query('update reports set open = false where id = $1', [id]);
});

// ---------------------------------------------------------------- submissions

export const submit = (person, id) => tx(async client => {
  const { rows: [me] } = await client.query('select terms_at, blocked from people where github_id = $1 for update', [person.githubId]);
  if (!me?.terms_at) throw new Refused(409, 'Please accept the terms first.', 'terms');
  if (me.blocked) throw new Refused(403, 'Your account cannot submit effects.');
  const d = await ownDraft(client, person, id);
  const m = clean(id, d.manifest, d.glsl);
  const { rows: waiting } = await client.query(`select id from submissions where owner = $1 and status = 'submitted'`, [person.githubId]);
  if (waiting.some(w => w.id === id)) throw new Refused(409, 'This effect is already waiting for review. Withdraw it first to send a newer one.');
  if (waiting.length >= 5) throw new Refused(409, 'You have 5 effects waiting for review, which is the most.');
  // Only the latest answer about an effect is kept, so old copies cannot pile up.
  await client.query(`delete from submissions where id = $1 and owner = $2 and status = 'rejected'`, [id, person.githubId]);
  const { rows } = await client.query('insert into submissions (id, owner, manifest, glsl) values ($1, $2, $3, $4) returning number', [id, person.githubId, JSON.stringify(m), d.glsl]);
  return rows[0];
});

export async function withdraw(person, number) {
  const rows = await query(`delete from submissions where number = $1 and owner = $2 and status = 'submitted' returning number`, [number, person.githubId]);
  if (!rows.length) throw new Refused(409, 'That submission is no longer waiting.');
}

export const queue = () => query(
  `select s.number, s.id, s.manifest, s.glsl, s.created_at, p.username, p.github_id,
     (select source from versions v where v.id = s.id and listed) as published_source
   from submissions s left join people p on p.github_id = s.owner where status = 'submitted' order by number`);

const waiting = async (client, number) => {
  const { rows } = await client.query(`select * from submissions where number = $1 and status = 'submitted' for update`, [number]);
  if (!rows.length) throw new Refused(409, 'This submission was withdrawn or already handled.', 'gone');
  return rows[0];
};

export const approve = (number, picture) => tx(async client => {
  const s = await waiting(client, number);
  if (builtIn(s.id) && s.owner !== process.env.ADMIN_GITHUB_ID) throw new Refused(409, 'An effect in the app now has this name. Reject it and ask for another name.');
  const result = await publishInto(client, { id: s.id, manifest: s.manifest, glsl: s.glsl, picture, owner: s.owner });
  await client.query(`update submissions set status = 'published' where number = $1`, [number]);
  return result;
});

export const reject = (number, note) => tx(async client => {
  await waiting(client, number);
  await client.query(`update submissions set status = 'rejected', note = $2 where number = $1`, [number, note]);
});

// ---------------------------------------------------------------- what everyone can read

export const discover = () => query(
  `select v.id, v.version, v.entry, p.username as author from versions v left join people p on p.github_id = v.owner where listed order by v.manifest->>'title'`);
export const source = async id => (await query('select manifest, source as glsl from versions where id = $1 and listed', [id]))[0];
export const signedList = async () => (await query('select text, signature from list where seq > 0'))[0];
/** An older version still downloads while the effect is published: a phone may hold a list from a moment ago. */
export const file = async (column, id, version) =>
  (await query(`select ${column === 'code' ? 'code' : 'picture'} as data from versions v where id = $1 and version = $2 and exists (select 1 from versions w where w.id = v.id and listed)`, [id, version]))[0]?.data;

// ---------------------------------------------------------------- people and reports

export const acceptTerms = person => query('update people set terms_at = coalesce(terms_at, now()) where github_id = $1', [person.githubId]);

export async function report(person, id, reason) {
  if (!(await source(id))) throw new Refused(404, 'That effect is not published.');
  await query('insert into reports (id, reporter, reason) values ($1, $2, $3) on conflict do nothing', [id, person.githubId, reason]);
}
export const reports = () => query(
  `select r.number, r.id, r.reason, r.created_at, p.username as reporter, v.manifest->>'title' as title, a.username as author, a.github_id as author_id
   from reports r left join people p on p.github_id = r.reporter
   left join versions v on v.id = r.id and v.listed left join people a on a.github_id = v.owner where r.open order by r.number`);
export const closeReport = number => query('update reports set open = false where number = $1', [number]);
export const blockedPeople = () => query('select github_id, username from people where blocked order by username');

export const setBlocked = (githubId, blocked) => tx(async client => {
  if (githubId === process.env.ADMIN_GITHUB_ID) throw new Refused(400, 'You cannot block yourself.');
  const { rows } = await client.query('update people set blocked = $2 where github_id = $1 returning github_id', [githubId, blocked]);
  if (!rows.length) throw new Refused(404, 'There is no such person.');
  if (blocked) await client.query(`delete from submissions where owner = $1 and status = 'submitted'`, [githubId]);
});

/** Removes a person. What they published stays, without their name. */
export const forget = person => tx(async client => {
  const id = [person.githubId];
  const { rows: [me] } = await client.query('select blocked from people where github_id = $1 for update', id);
  await client.query('delete from drafts where owner = $1', id);
  await client.query(`delete from submissions where owner = $1 and status <> 'published'`, id);
  await client.query('update submissions set owner = null where owner = $1', id);
  await client.query('update versions set owner = null where owner = $1', id);
  await client.query('delete from reports where reporter = $1', id);
  // A blocked account keeps only its number, or deleting it would lift the block.
  if (me?.blocked) await client.query(`update people set username = '', terms_at = null where github_id = $1`, id);
  else await client.query('delete from people where github_id = $1', id);
});
