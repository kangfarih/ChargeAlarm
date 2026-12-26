// After a deploy, an open tab still asks for the code files of the build before, which no longer exist.
// The page then reloads once to get the new build, instead of sitting there with nothing on screen.

const KEY = 'reloaded-for-new-version';

export const looksStale = (e: unknown) =>
  /dynamically imported module|Importing a module script failed|module script|Unable to preload CSS|error loading dynamically/i.test(String((e as Error)?.message ?? e));

/** Reloads, but not twice in a row within a minute, so a real outage cannot cause endless reloads. */
export function reloadForNewVersion(): boolean {
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last < 60_000) return false;
  sessionStorage.setItem(KEY, String(Date.now()));
  location.reload();
  return true;
}

export function watchForNewVersion() {
  // Vite sends this when a lazily loaded part of the app cannot be fetched.
  addEventListener('vite:preloadError', event => { if (reloadForNewVersion()) event.preventDefault(); });
}
