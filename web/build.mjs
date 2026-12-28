#!/usr/bin/env node
// Packs the site into web/dist/, which is what gets deployed: the app's pages (built by Vite), the server,
// the shader code and the textures.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { ROOT } from '../tools/effects/load.mjs';
import { PICTURES, TEXTURES, writeLibrary } from './library.mjs';

const web = path.join(ROOT, 'web'), dist = path.join(web, 'dist');
fs.mkdirSync(dist, { recursive: true });
for (const f of fs.readdirSync(dist)) if (f !== '.vercel') fs.rmSync(path.join(dist, f), { recursive: true });   // .vercel: which project this is
await build({ configFile: path.join(web, 'vite.config.ts'), logLevel: 'warn' });   // into dist/public
const copy = (from, to) => fs.cpSync(from, path.join(dist, to), { recursive: true });
for (const f of ['api', 'lib', 'package.json', 'package-lock.json', 'vercel.json']) copy(path.join(web, f), f);
const deployedPackage = path.join(dist, 'package.json');
const deployed = JSON.parse(fs.readFileSync(deployedPackage, 'utf8'));
delete deployed.scripts;
fs.writeFileSync(deployedPackage, JSON.stringify(deployed, null, 2) + '\n');
writeLibrary(path.join(dist, 'generated/library.json'));
for (const f of ['assemble.mjs', 'params.mjs', 'rules.mjs']) copy(path.join(ROOT, 'tools/effects', f), `shared/${f}`);
for (const f of fs.readdirSync(TEXTURES)) if (/\.(png|jpg)$/.test(f)) copy(path.join(TEXTURES, f), 'public/textures/' + f);
copy(PICTURES, 'public/app');
// The shader guide, for agents and anyone who wants the plain text. The /guide page shows this same file.
fs.copyFileSync(path.join(ROOT, 'docs/shader-format.md'), path.join(dist, 'public/guide.md'));
console.log('packed into ' + path.relative(process.cwd(), dist));
