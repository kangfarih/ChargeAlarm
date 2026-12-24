#!/usr/bin/env node
// Prepares the database: makes the tables, and the first time moves in what catalog/site/ already published.
//   DATABASE_URL=... ADMIN_GITHUB_ID=... node web/import.mjs <admin's GitHub name>
import fs from 'node:fs';
import path from 'node:path';
import { load, ROOT } from '../tools/effects/load.mjs';
import { close, tx } from './lib/db.mjs';

const admin = process.env.ADMIN_GITHUB_ID, username = process.argv[2];
if (!process.env.DATABASE_URL || !/^\d+$/.test(admin || '') || !username) { console.error('Set DATABASE_URL and ADMIN_GITHUB_ID, and give the admin\'s GitHub name.'); process.exit(2); }
const SITE = path.join(ROOT, 'catalog/site');

try {
  console.log(await tx(async client => {
    await client.query(fs.readFileSync(path.join(ROOT, 'web/schema.sql'), 'utf8'));
    await client.query('insert into people (github_id, username) values ($1, $2) on conflict do nothing', [admin, username]);
    if ((await client.query('select 1 from list')).rows.length) return 'Tables are ready. A list is already there, so nothing was moved.';
    // The signature covers the exact bytes, so the list goes in as it is.
    const text = fs.readFileSync(path.join(SITE, 'catalog.json'), 'utf8'), signature = fs.readFileSync(path.join(SITE, 'catalog.sig'), 'utf8');
    const { seq, effects, retired } = JSON.parse(text), sources = load().effects;
    for (const entry of effects) {
      const { manifest, glsl } = sources.find(e => e.manifest.id === entry.id);
      const { androidName, swiftCase, version, bundled, native, ...own } = manifest;
      await client.query('insert into versions (id, version, entry, code, picture, manifest, source, listed, owner) values ($1,$2,$3,$4,$5,$6,$7,true,$8)',
        [entry.id, entry.version, JSON.stringify(entry), fs.readFileSync(path.join(SITE, entry.glsl), 'utf8'), fs.readFileSync(path.join(SITE, entry.thumb)), JSON.stringify(own), glsl, admin]);
      await client.query('insert into drafts (id, owner, manifest, glsl) values ($1, $2, $3, $4)', [entry.id, admin, JSON.stringify(own), glsl]);
    }
    await client.query('insert into list (seq, text, signature, retired) values ($1, $2, $3, $4)', [seq, text, signature, JSON.stringify(retired || {})]);
    return `Tables are ready. Moved ${effects.length} effects, list number ${seq}.`;
  }));
} catch (e) { console.error('Nothing was changed:', e.message); process.exitCode = 1; } finally { await close(); }
