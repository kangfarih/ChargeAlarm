// GitHub sends people back to a page, not to an effect, so the one they wanted to remix waits in this browser tab.
const KEY = 'remix';

export function rememberRemix(id: string) { try { sessionStorage.setItem(KEY, id); } catch { /* No storage: they pick it again. */ } }

/** The effect to remix after signing in, once. */
export function takeRemix(): string | null {
  try { const id = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); return id; } catch { return null; }
}
