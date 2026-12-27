#!/usr/bin/env node
// Moves the sliders of older drafts and waiting submissions from their manifest into declarations at the top
// of their code, the way new effects are written. Safe to run again: effects that already declare their
// controls are left alone. Published versions keep the code they were published with.
//   DATABASE_URL=... node web/migrate-controls.mjs           only says what it would change
//   DATABASE_URL=... node web/migrate-controls.mjs --write   changes it, all or nothing
// The site works without this: the Studio moves an older effect's sliders when it is opened.
import { effectGlsl } from '../tools/effects/assemble.mjs';
import { migrateEffect, resolveControls } from '../tools/effects/params.mjs';
import { close, tx } from './lib/db.mjs';

const write = process.argv.includes('--write');
if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL.'); process.exit(2); }

/** The new manifest and code, or null when nothing changes. Refuses a move that would change the shader. */
function moved(id, manifest, glsl) {
  const next = migrateEffect(manifest, glsl);
  if (!next.changed) return null;
  const m = { ...next.manifest, params: resolveControls(next.manifest, next.glsl).params };
  if (effectGlsl({ ...manifest, id }, glsl) !== effectGlsl({ ...m, id }, next.glsl)) throw new Error(`${id}: moving the sliders would change its shader`);
  return { manifest: m, glsl: next.glsl };
}

class DryRun extends Error {}
try {
  const report = await tx(async client => {
    const lines = [];
    const drafts = (await client.query('select id, owner, manifest, glsl from drafts order by id for update')).rows;
    for (const d of drafts) {
      const next = moved(d.id, d.manifest, d.glsl);
      if (!next) continue;
      // A new revision, so a Studio tab still open on the old text asks to reload instead of saving over it.
      await client.query('update drafts set manifest = $1, glsl = $2, revision = revision + 1 where id = $3 and owner = $4',
        [JSON.stringify(next.manifest), next.glsl, d.id, d.owner]);
      lines.push(`draft ${d.id} (owner ${d.owner}): ${next.manifest.params.length} sliders moved into the code`);
    }
    const waiting = (await client.query(`select number, id, manifest, glsl from submissions where status = 'submitted' order by number for update`)).rows;
    for (const s of waiting) {
      const next = moved(s.id, s.manifest, s.glsl);
      if (!next) continue;
      await client.query('update submissions set manifest = $1, glsl = $2 where number = $3', [JSON.stringify(next.manifest), next.glsl, s.number]);
      lines.push(`submission ${s.number} (${s.id}): ${next.manifest.params.length} sliders moved into the code`);
    }
    lines.push(lines.length ? `${lines.length} rows ${write ? 'changed' : 'would change'}.` : 'Nothing to move.');
    if (!write) throw new DryRun(lines.join('\n'));   // undoes every update above
    return lines.join('\n');
  });
  console.log(report);
} catch (e) {
  if (e instanceof DryRun) console.log(e.message + '\nNothing was changed. Run again with --write to change it.');
  else { console.error('Nothing was changed:', e.message); process.exitCode = 1; }
} finally { await close(); }
