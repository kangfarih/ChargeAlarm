#!/usr/bin/env node
// The key that signs the online list. Publishing itself happens in the online Studio (web/).
//   node tools/effects/publish.mjs keygen | pubkey
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KEY = process.env.EFFECTS_KEY || path.join(os.homedir(), '.config/chargealarm/effects-signing.pem');

function keygen() {
  if (fs.existsSync(KEY)) throw new Error(`a key is already at ${KEY}; it is never overwritten`);
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.mkdirSync(path.dirname(KEY), { recursive: true, mode: 0o700 });
  fs.writeFileSync(KEY, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  return publicKey();
}

/** The base64 X.509 public key the app checks the list with. */
const publicKey = () => crypto.createPublicKey(fs.readFileSync(KEY)).export({ type: 'spki', format: 'der' }).toString('base64');

const run = { keygen, pubkey: publicKey }[process.argv[2]];
if (!run) { console.error('usage: publish.mjs keygen | pubkey'); process.exit(2); }
try { console.log(run()); } catch (e) { console.error(e.message); process.exit(1); }
