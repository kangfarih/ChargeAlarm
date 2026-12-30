// The effects: drafts, submissions, and what is published.
import library from '../generated/library.json' with { type: 'json' };
import { effectGlsl } from '../shared/assemble.mjs';
import { CATEGORIES, checkManifest, checkOnline, heavyCode, ID, idFromTitle } from '../shared/rules.mjs';
import { compileProblems } from './compile.mjs';
import { readControls, resolveControls } from '../shared/params.mjs';
import { query, tx } from './db.mjs';
import { Refused } from './http.mjs';
import { entryFor, nextVersion, signList } from './publishing.mjs';

// ---------------------------------------------------------------- the effects built into the apps

// The database is their main copy: the version the apps ship, plus any update of one published online since, which
// the next app build takes in (tools/effects/pull.mjs). Until the table is filled by web/import.mjs, the repo's copy
// stands in.
let builtInCache = null, builtInAt = 0;
const BUILT_IN_SECONDS = 30;

/** The effects built into the apps, in the apps' order: { manifest, glsl } like the repo's copy. */
export async function builtIns() {
  if (builtInCache && Date.now() - builtInAt < BUILT_IN_SECONDS * 1000) return builtInCache;
  try {
    const rows = await query(`select b.manifest, b.glsl, v.version, v.manifest as newer, v.source from builtins b
      left join versions v on v.id = b.id and v.listed order by b.position, b.id`);
    // An update keeps the apps' names for the effect. Unpublishing it brings back the version the apps ship.
    builtInCache = rows.length ? rows.map(({ manifest, glsl, version, newer, source }) => version === null ? { manifest, glsl }
      : { manifest: { ...newer, version, bundled: true, androidName: manifest.androidName, swiftCase: manifest.swiftCase }, glsl: source }) : library.builtIn;
  } catch (e) {
    console.error('built-in effects read from the repo copy:', e.message);
    builtInCache = library.builtIn;
  }
  builtInAt = Date.now();
  return builtInCache;
}
/** What the Studio's pages need besides the effects online: the shared shader code and the built-in effects. */
export const siteLibrary = async () => {
  // Vercel keeps this answer for an hour, so it must not start from a copy another server's publishing has made old.
  forgetBuiltIns();
  return { common: library.common, platform: library.platform, textureFiles: library.textureFiles, builtIn: await builtIns() };
};
/** After publishing or unpublishing, so the next answer has the change. */
export const forgetBuiltIns = () => { builtInCache = null; };
export const builtIn = async id => (await builtIns()).find(e => e.manifest.id === id);
/** The picture the app shows for a built-in effect, when the database has one. */
export const builtInPicture = async id => (await query('select picture from builtins where id = $1', [id]))[0]?.picture ?? undefined;


/** What a guest may do, kept lower than for a GitHub account because a guest costs nothing to make. */
export const GUEST = { drafts: 10, waiting: 2, queue: 30 };

/**
 * Keeps only the fields an effect has, and refuses anything that would not build. [unfinished] is for a draft, whose
 * code may be half typed: it is checked in full when it is submitted or published.
 */
export function clean(id, manifest, glsl, { unfinished = false } = {}) {
  const m = manifest;
  if (!m || typeof m !== 'object' || typeof glsl !== 'string') throw new Refused(400, 'The effect is incomplete.');
  const list = x => (Array.isArray(x) ? x : []);
  const word = (x, most) => String(x ?? '').slice(0, most);
  // Such characters can break the database, or hide lines from whoever reviews the effect.
  const texts = [m.title, ...list(m.params).flatMap(p => [p?.name, p?.label])].filter(t => typeof t === 'string');
  if (texts.some(t => /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(t) || !t.isWellFormed()) || glsl.includes('\0') || !glsl.isWellFormed()) throw new Refused(400, 'The effect contains characters that are not allowed.');
  // The controls are declared in the code. An older effect without declarations keeps its sliders in the manifest.
  const declared = readControls(glsl);
  if (declared.errors.length) throw new Refused(400, `Line ${declared.errors[0].line}: ${declared.errors[0].text}`);
  if (declared.params.flatMap(p => [p.label, ...(p.options || [])]).some(t => /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(t))) throw new Refused(400, 'The effect contains characters that are not allowed.');
  const legacy = declared.declared ? [] : list(m.params).map(p => ({ name: word(p?.name, 40), label: word(p?.label || p?.name, 40), min: p?.min, max: p?.max, default: p?.default, step: Number.isFinite(p?.step) && p.step > 0 ? p.step : 0.01 }));
  const result = {
    id, title: typeof m.title === 'string' ? m.title.trim() : '', category: m.category, dimCenter: m.dimCenter === true, glow: list(m.glow),
    textures: list(m.textures).map(t => ({ file: word(t?.file, 80), wrap: word(t?.wrap ?? 'repeat', 10) })),
    params: legacy,
  };
  // A copy of the declared controls, for whoever reads the manifest (search, the list the app gets later).
  if (declared.declared) result.params = resolveControls(result, glsl).params;
  try {
    checkManifest({ ...result, version: 1 }, glsl, library.textureFiles, { unfinished });
    checkOnline(result, glsl);
    if (!unfinished) effectGlsl(result, glsl);   // fails on brackets that do not match
  } catch (e) { throw new Refused(400, e.message); }
  return result;
}

/** Refuses an effect that does not compile, at any of its detail levels. */
async function mustCompile(m, glsl) {
  const detail = readControls(glsl).detail;
  const levels = detail ? detail.levels.map((_, i) => i) : [undefined];
  const [p] = await compileProblems({ common: library.common, platform: library.platform, manifest: m, glsl, levels });
  if (!p) return;
  const at = p.detail !== undefined ? `at detail ${detail.levels[p.detail]}, ` : '';
  const where = at + (p.line ? `line ${p.line}` : 'in the shared code');
  throw new Refused(400, `It does not compile, ${where}: ${p.text}`);
}

/** Refuses loops that would make an effect too slow on a phone. */
function mustBeLight(glsl) {
  const [p] = heavyCode(glsl);
  if (p) throw new Refused(400, `It would be too slow on a phone. Line ${p.line}: ${p.text}.`);
}

/** A name belongs to whoever used it first. Built-in names are the admin's. */
async function mustBeFree(client, person, id) {
  if (await builtIn(id) && !person.admin) throw new Refused(409, 'That name is used by an effect in the app. Please pick another.');
  const { rows } = await client.query(
    `select owner from drafts where id = $1 union select owner from versions where id = $1
     union select owner from submissions where id = $1 and status = 'submitted'`, [id]);
  // An effect whose author deleted their account can only be taken over by the admin.
  if (rows.some(r => (r.owner === null ? !person.admin : r.owner !== person.githubId))) throw new Refused(409, 'That name is already used. Please pick another.');
}

/** The ids of the person's own published effects, for the site to offer a remix of them. */
export const mine = async person => (await query('select id from versions where listed and owner = $1 order by id', [person.githubId])).map(r => r.id);
export const drafts = person => query(
  `select d.id, d.manifest, d.glsl, d.revision, d.updated_at, coalesce(d.saved_by is not null and d.saved_by <> d.owner, false) as by_admin,
     (select version from versions v where v.id = d.id and listed) as published,
     (select json_build_object('number', number, 'status', status, 'note', note) from submissions s
      where s.id = d.id and s.owner = d.owner order by number desc limit 1) as submission
   from drafts d where owner = $1 order by updated_at desc`, [person.githubId]);

/**
 * Drafts that are not out yet. An author keeps their draft after it is published, to make the next version from,
 * so one that is the same as its published version is left out, and one changed since says which version is out.
 */
export const adminDrafts = () => query(
  `select * from (
     select d.id, d.manifest, d.glsl, d.revision, d.updated_at, d.owner as github_id, p.username, coalesce(p.guest, false) as guest,
       v.version as published,
       v.version is not null and (d.glsl is distinct from v.source
         or (select jsonb_object_agg(k, d.manifest::jsonb -> k) from unnest(array['title', 'category', 'dimCenter', 'textures', 'glow']) k)
            is distinct from (select jsonb_object_agg(k, v.manifest::jsonb -> k) from unnest(array['title', 'category', 'dimCenter', 'textures', 'glow']) k)) as changed
     from drafts d left join people p on p.github_id = d.owner
     left join versions v on v.id = d.id and v.listed and v.owner is not distinct from d.owner
     where not exists (
       select 1 from submissions s
       where s.id = d.id and s.owner = d.owner and s.status = 'submitted'
     )
   ) x where published is null or changed
   order by updated_at desc`);

export const adminDraft = (githubId, id) => tx(async client => {
  const { rows } = await client.query(
    `select d.id, d.manifest, d.glsl, d.revision, d.updated_at, d.owner as github_id,
            p.username, coalesce(p.guest, false) as guest
       from drafts d left join people p on p.github_id = d.owner
       where d.owner = $1 and d.id = $2`,
    [githubId, id]);
  if (!rows.length) throw new Refused(404, 'That saved draft is no longer available.');
  return rows[0];
});

// ---------------------------------------------------------------- history of saves

/** How many earlier saves of a draft are kept. */
export const HISTORY = 30;
let historyReady = false;
/** The site may run before the database has the history table; then saves work as before, without history. */
async function hasHistory(client) {
  historyReady ||= (await client.query(`select to_regclass('draft_history') is not null as ok`)).rows[0].ok;
  return historyReady;
}
/** Keeps the draft as it is now, before a save changes it. */
async function keepOld(client, owner, id, revision) {
  if (!(await hasHistory(client))) return;
  await client.query(
    `insert into draft_history (id, owner, revision, manifest, glsl, saved_at, saved_by)
     select id, owner, revision, manifest, glsl, updated_at, saved_by from drafts where id = $1 and owner = $2 and revision = $3
     on conflict do nothing`, [id, owner, revision]);
  await client.query(
    `delete from draft_history where id = $1 and owner = $2 and revision not in
       (select revision from draft_history where id = $1 and owner = $2 order by revision desc limit $3)`, [id, owner, HISTORY]);
}

export const history = (person, id) => tx(async client => {
  if (!(await hasHistory(client))) return [];
  // by_admin: someone other than the author made that save, which only the admin can.
  const { rows } = await client.query(`select revision, saved_at, coalesce(saved_by is not null and saved_by <> owner, false) as by_admin
    from draft_history where id = $1 and owner = $2 order by revision desc`, [id, person.githubId]);
  return rows;
});

export const savedVersion = (person, id, revision) => tx(async client => {
  const rows = (await hasHistory(client))
    ? (await client.query('select revision, manifest, glsl, saved_at from draft_history where id = $1 and owner = $2 and revision = $3', [id, person.githubId, revision])).rows : [];
  if (!rows.length) throw new Refused(404, 'That save is no longer kept.');
  return rows[0];
});

// ---------------------------------------------------------------- published versions

/**
 * Every version of effect [id] that [person] may open again: their own, and for the admin everyone's, with the one
 * the apps ship when it was never published here. $1 is the effect, $2 the person, $3 whether that is the admin.
 */
const VERSIONS = `(
  select version, manifest, source as glsl, picture, listed, published_at, false as in_app from versions where id = $1 and (owner = $2 or $3)
  union all
  select coalesce((manifest->>'version')::int, 1), manifest, glsl, picture, false, null, true from builtins b where id = $1 and $3
    and not exists (select 1 from versions v where v.id = b.id and v.version = coalesce((b.manifest->>'version')::int, 1))
) as v`;
const seen = (person, id) => [id, person.githubId, !!person.admin];
export const versions = (person, id) => query(`select version, listed, published_at, in_app, picture is not null as pictured from ${VERSIONS} order by version desc`, seen(person, id));
export async function version(person, id, number) {
  const [found] = await query(`select version, manifest, glsl from ${VERSIONS} where version = $4`, [...seen(person, id), number]);
  if (!found) throw new Refused(404, 'That version is not there any more.');
  // The apps' names and numbers for it are not part of a draft.
  const { androidName: _a, swiftCase: _s, version: _v, bundled: _b, native: _n, ...manifest } = found.manifest;
  return { ...found, manifest };
}
export const versionPicture = async (person, id, number) => (await query(`select picture from ${VERSIONS} where version = $4`, [...seen(person, id), number]))[0]?.picture ?? undefined;

/** The admin revises someone's draft. It stays theirs; the save is marked as the admin's, and theirs is kept in history. */
export const saveAdminDraft = (admin, githubId, id, { manifest, glsl, revision }) => tx(async client => {
  const m = clean(id, manifest, glsl);
  // Submitting locks the person too, so an effect cannot go into review between this look and the save.
  await client.query('select 1 from people where github_id = $1 for update', [githubId]);
  const { rows: held } = await client.query(`select 1 from submissions where id = $1 and owner = $2 and status = 'submitted'`, [id, githubId]);
  if (held.length) throw new Refused(409, 'This effect is waiting for review now. Edit it from Review.', 'waiting');
  await keepOld(client, githubId, id, revision);
  const { rows } = await client.query(
    `update drafts set manifest = $1, glsl = $2, revision = revision + 1, updated_at = now(), saved_by = $6
     where owner = $3 and id = $4 and revision = $5 returning revision`,
    [JSON.stringify(m), glsl, githubId, id, revision, admin.githubId]);
  if (!rows.length) throw new Refused(409, 'The author changed or deleted this draft since you opened it. Copy your code, then open it again.', 'changed');
  return rows[0];
});

/**
 * The admin revises an effect waiting for review. It stays waiting, now with the revised code, so Approve
 * publishes what the admin checked. The author's draft gets the same change, with their own version kept in history.
 */
export const editSubmission = (admin, number, { manifest, glsl }) => tx(async client => {
  const s = await waiting(client, number);
  const m = clean(s.id, manifest, glsl);
  await mustCompile(m, glsl);
  await client.query('update submissions set manifest = $2, glsl = $3, edited_by = $4 where number = $1', [number, JSON.stringify(m), glsl, admin.githubId]);
  const { rows: [draft] } = await client.query('select revision from drafts where id = $1 and owner = $2 for update', [s.id, s.owner]);
  if (draft) {
    await keepOld(client, s.owner, s.id, draft.revision);
    await client.query('update drafts set manifest = $3, glsl = $4, revision = revision + 1, updated_at = now(), saved_by = $5 where id = $1 and owner = $2',
      [s.id, s.owner, JSON.stringify(m), glsl, admin.githubId]);
  }
  return { ok: true };
});

/** Save version: puts the draft as it is now in its history. A second time without a change adds nothing. */
export const keepDraft = (person, id) => tx(async client => keepOld(client, person.githubId, id, (await ownDraft(client, person, id)).revision));

/**
 * Saves the person's draft. The Studio saves by itself while they type, so it says with [keep] when the text from
 * before this save belongs in the history; otherwise the newest 30 would be used up in minutes.
 */
export async function saveDraft(person, id, { manifest, glsl, revision, keep = true }) {
  if (!ID.test(id)) throw new Refused(400, 'The name needs at least one letter.');
  const m = clean(id, manifest, glsl, { unfinished: true });
  return tx(async client => {
    await client.query('select 1 from people where github_id = $1 for update', [person.githubId]);
    await mustBeFree(client, person, id);
    // What the admin is looking at must not change under them.
    const { rows: held } = await client.query(`select 1 from submissions where id = $1 and owner = $2 and status = 'submitted'`, [id, person.githubId]);
    if (held.length) throw new Refused(409, 'This effect is waiting for review. Withdraw it to change it.', 'waiting');
    // The same save again, because its answer got lost on the way: it is saved, not changed by someone else.
    const { rows: [same] } = await client.query('select revision from drafts where id = $1 and owner = $2 and glsl = $3 and manifest::jsonb = $4::jsonb', [id, person.githubId, glsl, JSON.stringify(m)]);
    if (same && same.revision !== revision) return same;
    if (revision) {
      if (keep !== false) await keepOld(client, person.githubId, id, revision);
      const { rows } = await client.query(
        'update drafts set manifest = $1, glsl = $2, revision = revision + 1, updated_at = now(), saved_by = $4 where id = $3 and owner = $4 and revision = $5 returning revision',
        [JSON.stringify(m), glsl, id, person.githubId, revision]);
      if (!rows.length) throw new Refused(409, 'This effect was changed or deleted somewhere else. Copy your code, then reload the page.', 'changed');
      return rows[0];
    }
    if (id !== idFromTitle(m.title) && !(person.admin && await builtIn(id))) throw new Refused(400, 'The name does not fit this effect. Please make it again.');
    const { rows: [{ count }] } = await client.query('select count(*)::int from drafts where owner = $1', [person.githubId]);
    const most = person.guest ? GUEST.drafts : 50;
    // A full account must not keep the admin from updating one of the app's own effects.
    if (count >= most && !(person.admin && await builtIn(id))) throw new Refused(409, `You have ${most} effects, which is the most${person.guest ? ' for a guest' : ''}. Delete one first.`);
    const { rows } = await client.query(
      'insert into drafts (id, owner, manifest, glsl) values ($1, $2, $3, $4) on conflict do nothing returning revision', [id, person.githubId, JSON.stringify(m), glsl]);
    if (!rows.length) throw new Refused(409, 'That name is already used. Please pick another.');
    return rows[0];
  });
}

/** An author's draft can change while the admin looks at it, so the admin's page says which save it showed. */
function mustBeSeen(draft, revision) {
  if (revision !== undefined && draft.revision !== revision) throw new Refused(409, 'The author changed this draft since you opened it. Check it again.', 'changed');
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
  if (await hasHistory(client)) await client.query('delete from draft_history where id = $1 and owner = $2', [id, person.githubId]);
});

// ---------------------------------------------------------------- publishing

/** Waits for any other publishing to finish, so two at once cannot lose one or share a number. */
async function lockList(client) {
  await client.query(`insert into list (seq, text, signature) values (0, '', '') on conflict do nothing`);
  return (await client.query('select seq, retired from list for update')).rows[0];
}
async function saveList(client, seq, retired) {
  if (!process.env.EFFECTS_SIGNING_KEY) throw new Error('EFFECTS_SIGNING_KEY is not set');
  const { rows } = await client.query('select entry, entry2 from versions where listed');
  const cats = await categoryMap(client);
  // Older apps read one category, so "category" is the first; newer ones read them all.
  const withCats = e => { const all = cats.of(e.id, e.category); return { ...e, category: all[0], categories: all }; };
  const entries = rows.flatMap(r => (r.entry2 ? [r.entry, r.entry2] : [r.entry])).map(withCats);
  const builtInCategories = Object.fromEntries((await builtIns()).map(b => [b.manifest.id, cats.of(b.manifest.id, b.manifest.category)]));
  const { text, signature } = signList({ seq, entries, retired, categories: cats.order, builtInCategories, defaults: await defaults(client) }, process.env.EFFECTS_SIGNING_KEY);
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
  await mustCompile(m, glsl);
  const list = await lockList(client);
  const { rows: [{ last }] } = await client.query('select max(version) as last from versions where id = $1', [id]);
  const version = nextVersion({ published: last ?? 0, retired: Object.hasOwn(list.retired, id) ? list.retired[id] : 0, builtIn: (await builtIn(id))?.manifest.version });
  const { entry, code, entry2, code2 } = entryFor(m, glsl, image, version);
  await client.query('update versions set listed = false where id = $1 and listed', [id]);
  await client.query('insert into versions (id, version, entry, code, picture, manifest, source, listed, owner, published_at, entry2, code2) values ($1,$2,$3,$4,$5,$6,$7,true,$8,now(),$9,$10)',
    [id, version, JSON.stringify(entry), code, image, JSON.stringify(m), glsl, owner, JSON.stringify(entry2), code2]);
  // A new effect starts in the category its author picked, or Other; one already sorted keeps its categories.
  await client.query(`insert into effect_categories (id, category)
    select $1, coalesce((select name from categories where name = $2), 'Other') where not exists (select 1 from effect_categories where id = $1)
    on conflict do nothing`, [id, m.category]);
  const { [id]: _, ...retired } = list.retired;
  await saveList(client, list.seq + 1, retired);
  return { version, seq: list.seq + 1 };
}

export const publishDraft = (person, id, picture) => tx(async client => {
  const d = await ownDraft(client, person, id);
  return publishInto(client, { id, manifest: d.manifest, glsl: d.glsl, picture, owner: person.githubId });
});

/**
 * The admin publishes a guest's saved draft, with the guest's name on it, as Approve would for a submission.
 * Only guests: authors signed in with GitHub submit their own. And only guests who have accepted the terms, which
 * give the permission to show and offer the effect.
 */
export const publishTheirDraft = (githubId, id, picture, revision) => tx(async client => {
  const { rows: [author] } = await client.query('select terms_at, blocked, coalesce(guest, false) as guest from people where github_id = $1', [githubId]);
  if (!author) throw new Refused(404, 'That account is gone.');
  if (!author.guest) throw new Refused(403, 'Only a guest\'s draft can be published from here. Authors who signed in with GitHub submit their own.');
  if (!author.terms_at) throw new Refused(409, 'They have not accepted the terms yet, so their draft cannot be published. They accept them when they first submit an effect.', 'terms');
  if (author.blocked) throw new Refused(409, 'That account is blocked.');
  const { rows: [d] } = await client.query('select manifest, glsl, revision from drafts where owner = $1 and id = $2 for update', [githubId, id]);
  if (!d) throw new Refused(404, 'This draft was deleted.');
  mustBeSeen(d, revision);
  if (await builtIn(id) && String(githubId) !== process.env.ADMIN_GITHUB_ID) throw new Refused(409, 'An effect in the app has this name, so this draft cannot be published under it.');
  const { rows: other } = await client.query('select 1 from versions where id = $1 and owner is distinct from $2 limit 1', [id, githubId]);
  if (other.length) throw new Refused(409, "Someone else's effect is published under this name, so this draft cannot be published under it.");
  const result = await publishInto(client, { id, manifest: d.manifest, glsl: d.glsl, picture, owner: githubId });
  // Anything of theirs waiting or turned down for this effect is settled by publishing it.
  await client.query(`update submissions set status = 'published' where id = $1 and owner = $2 and status = 'submitted'`, [id, githubId]);
  return result;
});

export const unpublish = id => tx(async client => {
  const list = await lockList(client);
  const { rows } = await client.query('update versions set listed = false where id = $1 and listed returning version', [id]);
  if (!rows.length) throw new Refused(404, 'That effect is not published.');
  // The app's own effects stay a default: phones have them anyway.
  await client.query('delete from defaults where id = $1 and not exists (select 1 from builtins b where b.id = $1)', [id]);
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
  if (!person.admin) mustBeLight(d.glsl);
  await mustCompile(m, d.glsl);
  const { rows: waiting } = await client.query(`select id from submissions where owner = $1 and status = 'submitted'`, [person.githubId]);
  if (waiting.some(w => w.id === id)) throw new Refused(409, 'This effect is already waiting for review. Withdraw it first to send a newer one.');
  const most = person.guest ? GUEST.waiting : 5;
  if (waiting.length >= most) throw new Refused(409, `You have ${most} effects waiting for review, which is the most${person.guest ? ' for a guest' : ''}.`);
  if (person.guest) {
    // All guests together can only fill part of the review queue, so new accounts cannot bury it.
    const { rows: [{ n }] } = await client.query(`select count(*)::int as n from submissions s join people p on p.github_id = s.owner where p.guest and s.status = 'submitted'`);
    if (n >= GUEST.queue) throw new Refused(429, 'Too many guest effects are waiting for review right now. Please try again later, or sign in with GitHub.');
  }
  await keepOld(client, person.githubId, id, d.revision);
  // Only the latest answer about an effect is kept, so old copies cannot pile up.
  await client.query(`delete from submissions where id = $1 and owner = $2 and status = 'rejected'`, [id, person.githubId]);
  const { rows } = await client.query('insert into submissions (id, owner, manifest, glsl) values ($1, $2, $3, $4) returning number', [id, person.githubId, JSON.stringify(m), d.glsl]);
  return rows[0];
});

/**
 * The admin sends someone's saved draft into review for them, as if they pressed Submit, so it waits on Review
 * for approval. Unlike Submit, it does not need the author to have accepted the terms: the admin decides that.
 */
export const submitTheirDraft = (githubId, id, revision) => tx(async client => {
  const { rows: [author] } = await client.query('select blocked from people where github_id = $1 for update', [githubId]);
  if (!author) throw new Refused(404, 'That account is gone.');
  if (author.blocked) throw new Refused(409, 'That account is blocked.');
  const { rows: [d] } = await client.query('select manifest, glsl, revision from drafts where owner = $1 and id = $2 for update', [githubId, id]);
  if (!d) throw new Refused(404, 'This draft was deleted.');
  mustBeSeen(d, revision);
  const m = clean(id, d.manifest, d.glsl);
  await mustCompile(m, d.glsl);
  const { rows: waiting } = await client.query(`select 1 from submissions where id = $1 and owner = $2 and status = 'submitted'`, [id, githubId]);
  if (waiting.length) throw new Refused(409, 'This effect is already waiting for review.');
  await client.query(`delete from submissions where id = $1 and owner = $2 and status = 'rejected'`, [id, githubId]);
  const { rows } = await client.query('insert into submissions (id, owner, manifest, glsl) values ($1, $2, $3, $4) returning number', [id, githubId, JSON.stringify(m), d.glsl]);
  return rows[0];
});

export async function withdraw(person, number) {
  const rows = await query(`delete from submissions where number = $1 and owner = $2 and status = 'submitted' returning number`, [number, person.githubId]);
  if (!rows.length) throw new Refused(409, 'That submission is no longer waiting.');
}

export const queue = () => query(
  `select s.number, s.id, s.manifest, s.glsl, s.created_at, p.username, p.github_id, coalesce(p.guest, false) as guest,
     s.edited_by is not null as edited,
     (select source from versions v where v.id = s.id and listed) as published_source,
     (select v.manifest->>'title' from versions v where v.id = s.id and listed) as published_title
   from submissions s left join people p on p.github_id = s.owner where status = 'submitted' order by number`);

const waiting = async (client, number) => {
  const { rows } = await client.query(`select * from submissions where number = $1 and status = 'submitted' for update`, [number]);
  if (!rows.length) throw new Refused(409, 'This submission was withdrawn or already handled.', 'gone');
  return rows[0];
};

/** [seen] is the effect as the admin's page showed it, so what is published is what was checked. */
export const approve = (number, picture, seen) => tx(async client => {
  const s = await waiting(client, number);
  if (seen) {
    const { rows } = await client.query('select 1 from submissions where number = $1 and glsl = $2 and manifest::jsonb = $3::jsonb', [number, String(seen.glsl), JSON.stringify(seen.manifest ?? null)]);
    if (!rows.length) throw new Refused(409, 'This effect was changed since you opened it. Check it again.', 'changed');
  }
  if (await builtIn(s.id) && s.owner !== process.env.ADMIN_GITHUB_ID) throw new Refused(409, 'An effect in the app now has this name. Reject it and ask for another name.');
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
  `select v.id, v.version, v.entry, p.username as author, coalesce(p.guest, false) as guest, v.published_at
   from versions v left join people p on p.github_id = v.owner where listed order by v.manifest->>'title'`);
// ---------------------------------------------------------------- categories

/** The categories in order, and each effect's own, in that order. One with none falls back to its author's pick, or Other. */
async function categoryMap(client) {
  const run = client ? (t, v) => client.query(t, v).then(r => r.rows) : query;
  const order = (await run('select name from categories order by position, name')).map(r => r.name);
  const of = {};
  for (const { id, category } of await run('select e.id, e.category from effect_categories e join categories c on c.name = e.category order by c.position, c.name')) (of[id] ||= []).push(category);
  const fallback = order.includes('Other') ? 'Other' : order[order.length - 1];
  return { order, of: (id, picked) => of[id] || [order.includes(picked) ? picked : fallback] };
}

/** The list the app downloads names the categories, so a change shows on phones: sign it again. */
async function resign(client) {
  const list = await lockList(client);
  if (list.seq > 0) await saveList(client, list.seq + 1, list.retired);
}

const CATEGORY = /^[\p{L}\p{N}][\p{L}\p{N} &'-]{0,23}$/u;
function categoryName(name) {
  const n = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!CATEGORY.test(n)) throw new Refused(400, 'A category name needs 1 to 24 letters, numbers, spaces, &, \' or -.');
  return n;
}

/** Everyone sees the categories in order, with how many effects each has. */
export async function categories() {
  const cats = await categoryMap();
  const ids = [...new Set([...(await query('select id, manifest from versions where listed')).map(r => [r.id, r.manifest.category]),
    ...(await builtIns()).map(b => [b.manifest.id, b.manifest.category])].map(JSON.stringify))].map(JSON.parse);
  const seen = new Map();
  for (const [id, picked] of ids) if (!seen.has(id)) seen.set(id, cats.of(id, picked));
  return cats.order.map(name => ({ name, count: [...seen.values()].filter(c => c.includes(name)).length }));
}

/** The admin's view: the categories, and every effect people can see with its categories. */
export async function adminCategories() {
  const cats = await categoryMap();
  const published = await query(`select v.id, v.manifest->>'title' as title, v.manifest->>'category' as picked, '/' || (v.entry->>'thumb') as thumb from versions v where v.listed`);
  const online = new Set(published.map(e => e.id));
  const effects = [...published.map(e => ({ ...e, built_in: false })),
    ...(await builtIns()).filter(b => !online.has(b.manifest.id)).map(b => ({ id: b.manifest.id, title: b.manifest.title, picked: b.manifest.category, thumb: `/app/${b.manifest.id}.jpg`, built_in: true }))]
    .map(({ picked, ...e }) => ({ ...e, categories: cats.of(e.id, picked) }))
    .sort((a, b) => a.title.localeCompare(b.title));
  return { categories: cats.order, effects };
}

export const addCategory = name => tx(async client => {
  const n = categoryName(name);
  const { rows } = await client.query('select 1 from categories where lower(name) = lower($1)', [n]);
  if (rows.length) throw new Refused(409, `There is already a category called ${n}.`);
  await client.query(`insert into categories (name, position) values ($1, (select coalesce(max(position), 0) + 1 from categories where name <> 'Other'))`, [n]);
  await client.query(`update categories set position = (select max(position) + 1 from categories) where name = 'Other'`);
  await resign(client);
});

export const renameCategory = (from, to) => tx(async client => {
  const n = categoryName(to);
  if (from === 'Other') throw new Refused(409, 'Other stays, for effects in no other category.');
  const { rows: [old] } = await client.query('select name from categories where name = $1 for update', [from]);
  if (!old) throw new Refused(404, 'That category is gone.');
  const { rows } = await client.query('select 1 from categories where lower(name) = lower($1) and name <> $2', [n, from]);
  if (rows.length) throw new Refused(409, `There is already a category called ${n}.`);
  await client.query('update categories set name = $2 where name = $1', [from, n]);
  // The authors' picks follow the new name, so drafts and later versions land in it too.
  for (const table of ['drafts', 'versions', 'builtins', 'submissions'])
    await client.query(`update ${table} set manifest = jsonb_set(manifest::jsonb, '{category}', to_jsonb($2::text))::json where manifest->>'category' = $1`, [from, n]);
  await resign(client);
});

export const moveCategory = (name, by) => tx(async client => {
  const order = (await client.query(`select name from categories where name <> 'Other' order by position, name for update`)).rows.map(r => r.name);
  const at = order.indexOf(name), to = at + (by < 0 ? -1 : 1);
  if (at < 0) throw new Refused(404, 'That category is gone, or it is Other, which stays last.');
  if (to < 0 || to >= order.length) return;
  [order[at], order[to]] = [order[to], order[at]];
  for (const [i, n] of order.entries()) await client.query('update categories set position = $2 where name = $1', [n, i + 1]);
  await client.query(`update categories set position = $1 where name = 'Other'`, [order.length + 1]);
  await resign(client);
});

/** Puts the categories in this order, as dragged on the Admin page. Other stays last. */
export const setCategoryOrder = names => tx(async client => {
  const have = (await client.query(`select name from categories where name <> 'Other' for update`)).rows.map(r => r.name);
  const order = Array.isArray(names) ? names.filter(n => n !== 'Other') : [];
  if (order.length !== have.length || new Set(order).size !== have.length || order.some(n => !have.includes(n)))
    throw new Refused(409, 'The categories changed meanwhile. Refresh and try again.');
  for (const [i, n] of order.entries()) await client.query('update categories set position = $2 where name = $1', [n, i + 1]);
  await client.query(`update categories set position = $1 where name = 'Other'`, [order.length + 1]);
  await resign(client);
});

export const deleteCategory = name => tx(async client => {
  if (name === 'Other') throw new Refused(409, 'Other stays, for effects in no other category.');
  const { rows: only } = await client.query(`select id from effect_categories e where category = $1 and not exists (select 1 from effect_categories o where o.id = e.id and o.category <> $1)
    and (exists (select 1 from versions v where v.id = e.id and v.listed) or exists (select 1 from builtins b where b.id = e.id))`, [name]);
  const { rowCount } = await client.query('delete from categories where name = $1', [name]);
  if (!rowCount) throw new Refused(404, 'That category is gone.');
  // An effect left in no category goes to Other, and so do the authors' picks. One that was never sorted keeps its pick.
  await client.query(`insert into effect_categories (id, category) select unnest($1::text[]), 'Other' on conflict do nothing`, [only.map(r => r.id)]);
  for (const table of ['drafts', 'versions', 'builtins', 'submissions'])
    await client.query(`update ${table} set manifest = jsonb_set(manifest::jsonb, '{category}', '"Other"')::json where manifest->>'category' = $1`, [name]);
  await resign(client);
});

/** Puts one effect in exactly these categories, in the order the categories are kept. */
export const setEffectCategories = (id, names) => tx(async client => {
  if (!Array.isArray(names) || !names.length || names.length > 12 || names.some(n => typeof n !== 'string')) throw new Refused(400, 'Pick at least one category.');
  const known = (await client.query('select name from categories where name = any($1)', [names])).rows.map(r => r.name);
  if (known.length !== new Set(names).size) throw new Refused(409, 'One of those categories is gone. Refresh and try again.');
  const { rows } = await client.query('select 1 from versions where id = $1 and listed union select 1 from builtins where id = $1', [id]);
  if (!rows.length && !(await builtIn(id))) throw new Refused(404, 'That effect is not published.');
  // One change at a time: two quick taps on the same effect would otherwise both delete, then both add.
  await lockList(client);
  await client.query('delete from effect_categories where id = $1', [id]);
  for (const n of known) await client.query('insert into effect_categories (id, category) values ($1, $2) on conflict do nothing', [id, n]);
  await resign(client);
});

// ---------------------------------------------------------------- default effects

/** New alerts start with these, so every phone has to have them. */
const ALWAYS = ['water', 'danger'], MOST_DEFAULTS = 30;

/** The effects every phone gets by itself, in the app's order. One that is no longer to be had is left out. */
export async function defaults(client) {
  const text = `select id from defaults d where exists (select 1 from versions v where v.id = d.id and v.listed)
    or exists (select 1 from builtins b where b.id = d.id) order by position, id`;
  return (client ? (await client.query(text)).rows : await query(text)).map(r => r.id);
}
export const adminDefaults = async () => ({ ids: await defaults(), always: ALWAYS, most: MOST_DEFAULTS });

/** [from] is the list the admin's page started with, so a change made in another window is not lost. */
export const setDefaults = (ids, from) => tx(async client => {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) throw new Refused(400, 'That is not a list of effects.');
  if (ids.length > MOST_DEFAULTS) throw new Refused(409, `At most ${MOST_DEFAULTS} effects can be defaults.`);
  if (ALWAYS.some(id => !ids.includes(id))) throw new Refused(409, 'Water filling and Danger siren stay defaults: new alerts start with them.');
  await lockList(client);
  if (JSON.stringify(await defaults(client)) !== JSON.stringify(from)) throw new Refused(409, 'The list changed meanwhile. Refresh and try again.');
  const { rows: known } = await client.query('select id from versions where listed and id = any($1) union select id from builtins where id = any($1)', [ids]);
  if (known.length !== ids.length) throw new Refused(409, 'One of those effects is no longer published. Refresh and try again.');
  await client.query('delete from defaults');
  await client.query('insert into defaults (id, position) select id, n from unnest($1::text[]) with ordinality as t(id, n)', [ids]);
  await resign(client);
});

// ---------------------------------------------------------------- searching

const builtInRows = async () => JSON.stringify((await builtIns()).map(e => ({ id: e.manifest.id, title: e.manifest.title, category: e.manifest.category, version: e.manifest.version ?? 1, glow: e.manifest.glow })));
const ORDER = {
  popular: 'likes desc, lower(e.title), e.id',
  newest: 'e.published_at desc nulls last, lower(e.title), e.id',
  name: 'lower(e.title), e.id',
};
export const SORTS = Object.keys(ORDER);

/**
 * Every effect people can see, the app's own and the published ones, searched and sorted by the database.
 * An effect of the app that was updated online is listed once, as the online version.
 */
export async function search({ q = '', category = '', sort = 'popular', limit = 24, offset = 0, id = '' } = {}) {
  if (!SORTS.includes(sort)) throw new Refused(400, `Sort by one of: ${SORTS.join(', ')}.`);
  if (typeof category !== 'string' || category.length > 24) throw new Refused(400, 'That category does not exist.');
  if (typeof q !== 'string' || q.length > 60 || q.includes('\0') || !q.isWellFormed()) throw new Refused(400, 'The search needs at most 60 characters.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 48 || !Number.isInteger(offset) || offset < 0 || offset > 10_000) throw new Refused(400, 'That page does not exist.');
  const words = q.trim(), like = words ? '%' + words.replace(/[\\%_]/g, c => '\\' + c) + '%' : '';
  const rows = await query(
    `with b as (select * from json_to_recordset($1::json) as x(id text, title text, category text, version int, glow jsonb)),
     o as (select v.id, v.manifest->>'title' as title, v.manifest->>'category' as category, v.version, '/' || (v.entry->>'thumb') as thumb,
             nullif(p.username, '') as author, coalesce(p.guest, false) as guest, v.published_at, false as built_in, exists (select 1 from b where b.id = v.id) as in_app, (v.manifest->'glow')::jsonb as glow
           from versions v left join people p on p.github_id = v.owner where v.listed),
     e as (select * from o union all
           select b.id, b.title, b.category, b.version, '/app/' || b.id || '.jpg', null, false, null::timestamptz, true, true, b.glow
           from b where not exists (select 1 from o where o.id = b.id)),
     l as (select id, count(*)::int as n from likes group by id),
     c as (select x.id, array_agg(x.category order by k.position, k.name) as categories from effect_categories x join categories k on k.name = x.category group by x.id)
     select e.id, e.title, coalesce(c.categories[1], e.category) as category, coalesce(c.categories, array[e.category]) as categories, e.version, e.thumb, e.author, e.guest, e.published_at, e.built_in, e.in_app, e.glow, coalesce(l.n, 0) as likes,
       count(*) over ()::int as total
     from e left join l using (id) left join c using (id)
     where ($2 = '' or e.title ilike $2 or e.author ilike $2 or e.id ilike $2)
       and ($3 = '' or $3 = any(coalesce(c.categories, array[e.category]))) and ($6 = '' or e.id = $6)
     order by ${ORDER[sort]} limit $4 offset $5`,
    [await builtInRows(), like, category, limit, offset, id]);
  const total = rows[0]?.total ?? 0;
  return { items: rows.map(({ total: _, ...r }) => r), total, next: offset + rows.length < total ? offset + rows.length : null };
}

export const source = async id => (await query('select manifest, source as glsl from versions where id = $1 and listed', [id]))[0];
export const signedList = async () => (await query('select text, signature from list where seq > 0'))[0];
/** An older version still downloads while the effect is published: a phone may hold a list from a moment ago. */
export const file = async (column, id, version) =>
  (await query(`select ${{ code: 'code', code2: 'code2' }[column] ?? 'picture'} as data from versions v where id = $1 and version = $2 and exists (select 1 from versions w where w.id = v.id and listed)`, [id, version]))[0]?.data;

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
  if (await hasHistory(client)) await client.query('delete from draft_history where owner = $1', id);
  await client.query(`delete from submissions where owner = $1 and status <> 'published'`, id);
  await client.query('update submissions set owner = null where owner = $1', id);
  await client.query('update versions set owner = null where owner = $1', id);
  await client.query('delete from reports where reporter = $1', id);
  // A blocked account keeps only its number, or deleting it would lift the block.
  if (me?.blocked) await client.query(`update people set username = '', terms_at = null where github_id = $1`, id);
  else await client.query('delete from people where github_id = $1', id);
});
