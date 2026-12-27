export interface PlayerState { time: number; fade: number; live: number; kind: number; percent: number; cursor: [number, number] | null; detail: number | null }
export type ControlValue = number | boolean | number[];
export interface Control {
  name: string; label?: string; type: 'float' | 'vec2' | 'color' | 'choice' | 'bool';
  min?: number; max?: number; step?: number; default: ControlValue; options?: string[]; note?: string;
}
export interface LoadResult { ok: boolean; errors: { line: number | null; text: string }[]; lines?: number }
export interface Player {
  state: PlayerState;
  values: Record<string, ControlValue>;
  controls(): Control[];
  measure(width: number, height: number, frames?: number): number | null;
  load(manifest: unknown, glsl: string): LoadResult;
  draw(width: number, height: number): boolean;
  ready(): Promise<void>;
  useBackdrop(draw: ((c: CanvasRenderingContext2D, w: number, h: number) => void) | null): void;
  clear(): void;
  lost(): boolean;
  picture(): Promise<string>;
  destroy(): void;
}
export function createPlayer(canvas: HTMLCanvasElement, library: unknown): Player | null;
export function alarmBackdrop(c: CanvasRenderingContext2D, w: number, h: number, color?: string): void;
