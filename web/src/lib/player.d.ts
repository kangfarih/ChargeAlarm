export interface PlayerState { time: number; fade: number; live: number; kind: number; percent: number; cursor: [number, number] | null }
export interface LoadResult { ok: boolean; errors: { line: number | null; text: string }[]; lines?: number }
export interface Player {
  state: PlayerState;
  values: Record<string, number>;
  load(manifest: unknown, glsl: string): LoadResult;
  draw(width: number, height: number): boolean;
  ready(): Promise<void>;
  clear(): void;
  lost(): boolean;
  picture(): Promise<string>;
  destroy(): void;
}
export function createPlayer(canvas: HTMLCanvasElement, library: unknown): Player | null;
export function alarmBackdrop(c: CanvasRenderingContext2D, w: number, h: number, color?: string): void;
