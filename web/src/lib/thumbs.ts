// Pictures of effects that have none on the server yet, such as drafts: drawn in this browser from their code,
// one at a time on a canvas nobody sees, and kept for as long as the page is open.
import type { Library } from './api';
import { createPlayer, type Player } from './player.js';

const made = new Map<string, Promise<string | null>>();
let player: Player | null | undefined;
let queue: Promise<unknown> = Promise.resolve();

/** A JPEG data address of the effect on the alarm screen, as the app's own pictures show it; null if it does not run. */
export function pictureOf(library: Library, manifest: { id: string }, glsl: string): Promise<string | null> {
  const key = JSON.stringify(manifest) + '\n' + glsl;
  let job = made.get(key);
  if (!job) {
    job = queue.then(async () => {
      await new Promise(r => setTimeout(r, 30));     // lets the page answer between pictures
      if (player === undefined) player = createPlayer(document.createElement('canvas'), library);
      if (!player || player.lost()) return null;
      try {
        player.state.detail = null;
        if (!player.load(manifest, glsl).ok) return null;
        return 'data:image/jpeg;base64,' + (await player.picture());
      } catch { return null; }
    });
    queue = job.catch(() => null);
    made.set(key, job);
  }
  return job;
}
