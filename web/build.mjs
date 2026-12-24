#!/usr/bin/env node
// Packs the site into web/dist/, which is what gets deployed: pages, server, shader code and textures.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../tools/effects/load.mjs';
import { PICTURES, TEXTURES, writeLibrary } from './library.mjs';

const web = path.join(ROOT, 'web'), dist = path.join(web, 'dist');
fs.mkdirSync(dist, { recursive: true });
for (const f of fs.readdirSync(dist)) if (f !== '.vercel') fs.rmSync(path.join(dist, f), { recursive: true });   // .vercel: which project this is
const copy = (from, to) => fs.cpSync(from, path.join(dist, to), { recursive: true });
for (const f of ['api', 'lib', 'public', 'package.json', 'package-lock.json', 'vercel.json']) copy(path.join(web, f), f);
writeLibrary(path.join(dist, 'generated/library.json'));
copy(path.join(dist, 'generated/library.json'), 'public/library.json');
for (const f of ['assemble.mjs', 'rules.mjs']) for (const to of ['shared', 'public/shared']) copy(path.join(ROOT, 'tools/effects', f), `${to}/${f}`);
for (const f of fs.readdirSync(TEXTURES)) if (/\.(png|jpg)$/.test(f)) copy(path.join(TEXTURES, f), 'public/textures/' + f);
copy(PICTURES, 'public/app');
console.log('packed into ' + path.relative(process.cwd(), dist));
