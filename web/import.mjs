#!/usr/bin/env node
// Prepares the database: makes the tables, and the first time moves in what catalog/site/ already published.
//   DATABASE_URL=... ADMIN_GITHUB_ID=... node web/import.mjs <admin's GitHub name> [effect id ...]
// Effects named by id are copied from effects/fx/ into the admin's drafts, to look at and publish in the Studio.
import fs from 'node:fs';
import path from 'node:path';
import { load, ROOT } from '../tools/effects/load.mjs';
import { close, tx } from './lib/db.mjs';
import { moveWork } from './lib/auth.mjs';
import { PICTURES } from './library.mjs';

// DEV_ADMIN=1 is for a database on this computer, with no real admin: then the admin is the stand-in, number 1.
const admin = process.env.ADMIN_GITHUB_ID || (process.env.DEV_ADMIN === '1' ? '1' : ''), [username, ...ids] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !/^\d+$/.test(admin || '') || !username) { console.error('Set DATABASE_URL and ADMIN_GITHUB_ID, and give the admin\'s GitHub name.'); process.exit(2); }
const ownManifest = ({ androidName, swiftCase, version, bundled, native, ...own }) => own;
const SITE = path.join(ROOT, 'catalog/site');

try {
  console.log(await tx(async client => {
    await client.query(fs.readFileSync(path.join(ROOT, 'web/schema.sql'), 'utf8'));
    await client.query('insert into people (github_id, username) values ($1, $2) on conflict do nothing', [admin, username]);
    // Work made on a computer with the stand-in admin (number 1, named admin) against this database belongs to the real admin.
    let moved = '';
    if (admin !== '1') {
      const { rows: [standIn] } = await client.query(`select 1 from people where github_id = 1 and username = 'admin' and not coalesce(guest, false)`);
      if (standIn) {
        const left = await moveWork(client, '1', admin);
        moved = left ? ` Moved the stand-in admin's work to you, except ${left} item${left === 1 ? '' : 's'} whose name you already use.` : ' Moved the stand-in admin\'s work to you.';
      }
    }
    // The built-in effects move in once. After that the database is their main copy, so the repo never overwrites it.
    const order = JSON.parse(fs.readFileSync(path.join(ROOT, 'effects/index.json'), 'utf8')).order;
    let added = 0;
    for (const { manifest, glsl } of load().effects.filter(e => e.manifest.bundled && !e.manifest.native)) {
      const picture = path.join(PICTURES, `${manifest.id}.jpg`);
      const { rowCount } = await client.query('insert into builtins (id, position, manifest, glsl, picture) values ($1, $2, $3, $4, $5) on conflict (id) do nothing',
        [manifest.id, order.indexOf(manifest.id), JSON.stringify(manifest), glsl, fs.existsSync(picture) ? fs.readFileSync(picture) : null]);
      added += rowCount;
    }
    // The first time only, so an effect the admin took off the list does not come back.
    await client.query('insert into defaults (id, position) select id, position from builtins where not exists (select 1 from defaults)');
    const builtIns = (added ? ` Moved ${added} built-in effects in.` : '') + moved;
    if ((await client.query('select 1 from list')).rows.length) return `Tables are ready.${builtIns} A list is already there, so nothing else was moved.`;
    // The signature covers the exact bytes, so the list goes in as it is.
    const text = fs.readFileSync(path.join(SITE, 'catalog.json'), 'utf8'), signature = fs.readFileSync(path.join(SITE, 'catalog.sig'), 'utf8');
    const { seq, effects, retired } = JSON.parse(text), sources = load().effects;
    for (const entry of effects.filter(e => e.engine === 1)) {
      const { manifest, glsl } = sources.find(e => e.manifest.id === entry.id);
      const own = ownManifest(manifest);
      await client.query('insert into versions (id, version, entry, code, picture, manifest, source, listed, owner) values ($1,$2,$3,$4,$5,$6,$7,true,$8)',
        [entry.id, entry.version, JSON.stringify(entry), fs.readFileSync(path.join(SITE, entry.glsl), 'utf8'), fs.readFileSync(path.join(SITE, entry.thumb)), JSON.stringify(own), glsl, admin]);
      await client.query('insert into drafts (id, owner, manifest, glsl) values ($1, $2, $3, $4)', [entry.id, admin, JSON.stringify(own), glsl]);
    }
    await client.query('insert into list (seq, text, signature, retired) values ($1, $2, $3, $4)', [seq, text, signature, JSON.stringify(retired || {})]);
    return `Tables are ready.${builtIns} Moved ${effects.length} effects, list number ${seq}.`;
  }));
  if (ids.length) console.log(await tx(async client => {
    const sources = load().effects, done = [];
    for (const id of ids) {
      const found = sources.find(e => e.manifest.id === id && !e.manifest.native);
      if (!found) throw new Error(`There is no effect ${id} in effects/fx.`);
      // A draft or name that is already there stays as it is.
      const { rows } = await client.query(`insert into drafts (id, owner, manifest, glsl) select $1, $2, $3, $4
        where not exists (select 1 from drafts where id = $1) on conflict do nothing returning id`, [id, admin, JSON.stringify(ownManifest(found.manifest)), found.glsl]);
      done.push(`${id}: ${rows.length ? 'added to the drafts' : 'already there, left alone'}`);
    }
    return done.join('\n');
  }));
} catch (e) { console.error('Nothing was changed:', e.message); process.exitCode = 1; } finally { await close(); }
