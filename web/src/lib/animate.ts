import type { Player } from './player.js';

export interface Loop { playing: boolean; stop(): void; onlost?: () => void }

/** Keeps an effect moving on its canvas until stop(). Someone who prefers less motion starts it themselves. */
export function animate(player: Player, canvas: HTMLCanvasElement, each: (now: number) => void = () => {}): Loop {
  let on = true, last = 0;
  const loop: Loop = { playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, stop: () => { on = false; } };
  const step = (now: number) => {
    if (!on) return;
    if (loop.playing && last) player.state.time = (player.state.time + Math.min(0.1, (now - last) / 1000)) % 60;
    last = now;
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w && h) player.draw(w, h);
    if (player.lost()) { on = false; loop.onlost?.(); return; }
    each(now);
    requestAnimationFrame(step);
  };
  player.state.time = 3;
  requestAnimationFrame(step);
  return loop;
}
