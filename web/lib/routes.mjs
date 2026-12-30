// Every address the server answers, and who may use it.
import * as auth from './auth.mjs';
import { likes, setLike } from './likes.mjs';
import * as store from './store.mjs';
import { BRIEFLY, CACHED, emptyCache, json, LIBRARY, LISTED, picture, Refused, site } from './http.mjs';

const ROLES = ['anyone', 'person', 'admin'];
const routes = [];
/**
 * [role] is required on purpose: an address without one stops the server from starting.
 * [fromApp] is for the Android app, which has no website address to show; it must prove itself another way.
 */
function route(method, pattern, role, handler, { blockedToo = false, fromApp = false } = {}) {
  if (!ROLES.includes(role) || typeof handler !== 'function') throw new Error(`${method} ${pattern} needs a role`);
  routes.push({ method, pattern: new RegExp(`^${pattern}$`), role, handler, blockedToo, fromApp });
}

const text = (value, most, what) => {
  const t = typeof value === 'string' ? value.trim() : '';
  if (!t || t.length > most) throw new Refused(400, `${what} needs 1 to ${most} characters.`);
  if (t.includes('\0') || !t.isWellFormed()) throw new Refused(400, `${what} contains characters that are not allowed.`);
  return t;
};
const done = async work => { await work; return json({ ok: true }); };
/** For everything that changes what is published. [gone] is the effect that is no longer, whose pictures go too. */
const publicly = async (work, gone) => { const result = await work; store.forgetBuiltIns(); await emptyCache(gone); return json(result ?? { ok: true }); };
const download = (body, type, headers = CACHED) => {
  if (body === undefined) throw new Refused(404, 'Not found');
  return new Response(body, { headers: { 'Content-Type': type, ...headers, 'X-Content-Type-Options': 'nosniff' } });
};
const FILE = { ...CACHED, 'Cache-Control': 'public, max-age=3600' };   // a file never changes, so browsers may keep it a while
const NAME = '([a-z][a-z0-9]*)', NUMBER = '([0-9]{1,9})';

// What the Android app downloads. Version 0.1.18 depends on these addresses.
route('GET', '/catalog\\.json', 'anyone', async () => download((await store.signedList())?.text, 'application/json'));
route('GET', '/catalog\\.sig', 'anyone', async () => download((await store.signedList())?.signature, 'text/plain'));
route('GET', `/fx/${NAME}-${NUMBER}\\.glsl`, 'anyone', async ({ params: [id, v] }) => download(await store.file('code', id, v), 'text/plain; charset=utf-8', FILE));
// Version 2 of an effect's code, with its controls as uniforms, for apps that set them.
route('GET', `/fx2/${NAME}-${NUMBER}\\.glsl`, 'anyone', async ({ params: [id, v] }) => download((await store.file('code2', id, v)) ?? undefined, 'text/plain; charset=utf-8', FILE));
// The shared shader code and the built-in effects, which the database holds.
route('GET', '/library\\.json', 'anyone', async () => json(await store.siteLibrary(), 200, LIBRARY));
route('GET', `/api/builtins/${NAME}\\.jpg`, 'anyone', async ({ params: [id] }) => download(await store.builtInPicture(id), 'image/jpeg', FILE));
route('GET', `/thumb/${NAME}-${NUMBER}\\.jpg`, 'anyone', async ({ params: [id, v] }) => download(await store.file('picture', id, v), 'image/jpeg', picture(id)));

route('GET', '/api/discover', 'anyone', async () => json(await store.discover(), 200, CACHED));
route('GET', '/api/categories', 'anyone', async () => json(await store.categories(), 200, LISTED));
// Searching and paging.
const whole = (value, otherwise) => (value === null || value === '' ? otherwise : /^[0-9]{1,6}$/.test(value) ? Number(value) : NaN);
route('GET', '/api/effects', 'anyone', async ({ request }) => {
  const p = new URL(request.url).searchParams;
  return json(await store.search({ q: p.get('q') ?? '', category: p.get('category') ?? '', sort: p.get('sort') || 'popular', limit: whole(p.get('limit'), 24), offset: whole(p.get('offset'), 0) }), 200, LISTED);
});
route('GET', `/api/effects/${NAME}`, 'anyone', async ({ params: [id] }) => {
  const [found] = (await store.search({ id, limit: 1 })).items;
  if (!found) throw new Refused(404, 'That effect is not published.');
  return json(found, 200, LISTED);
});
route('GET', `/api/effects/${NAME}/source`, 'anyone', async ({ params: [id] }) => {
  const s = await store.source(id);
  if (!s) throw new Refused(404, 'That effect is not published.');
  return json(s, 200, CACHED);
});

route('GET', '/api/likes', 'anyone', async () => json(await likes(), 200, BRIEFLY));
route('POST', '/api/likes', 'anyone', async ({ request, body }) => json(await setLike(request.headers.get('x-real-ip') ?? '', body)), { fromApp: true });

route('GET', '/api/auth/start', 'anyone', ({ request }) => auth.start(request));
route('GET', '/api/auth/callback', 'anyone', ({ request }) => auth.callback(request));
route('POST', '/api/auth/guest', 'anyone', ({ request }) => auth.guest(request, request.headers.get('x-real-ip') ?? ''));
route('POST', '/api/auth/signout', 'anyone', () => auth.signOut());
route('GET', '/api/me', 'anyone', ({ person }) => json(person));

route('POST', '/api/terms', 'person', ({ person }) => done(store.acceptTerms(person)));
route('DELETE', '/api/me', 'person', async ({ person }) => { await store.forget(person); await emptyCache(); return auth.signOut(); }, { blockedToo: true });
route('GET', '/api/mine', 'person', async ({ person }) => json(await store.mine(person)));
route('GET', '/api/drafts', 'person', async ({ person }) => json(await store.drafts(person)));
route('PUT', `/api/drafts/${NAME}`, 'person', async ({ person, params: [id], body }) => json(await store.saveDraft(person, id, body)));
route('POST', `/api/drafts/${NAME}/keep`, 'person', ({ person, params: [id] }) => done(store.keepDraft(person, id)));
route('GET', `/api/drafts/${NAME}/history`, 'person', async ({ person, params: [id] }) => json(await store.history(person, id)));
route('GET', `/api/drafts/${NAME}/history/${NUMBER}`, 'person', async ({ person, params: [id, n] }) => json(await store.savedVersion(person, id, Number(n))));
// Every published version of an effect, for its author or the admin to open again. The picture is there after unpublishing too.
const OWN = { 'Cache-Control': 'private, max-age=86400' };
route('GET', `/api/drafts/${NAME}/versions`, 'person', async ({ person, params: [id] }) => json(await store.versions(person, id)));
route('GET', `/api/drafts/${NAME}/versions/${NUMBER}`, 'person', async ({ person, params: [id, n] }) => json(await store.version(person, id, Number(n))));
route('GET', `/api/drafts/${NAME}/versions/${NUMBER}\\.jpg`, 'person', async ({ person, params: [id, n] }) => download(await store.versionPicture(person, id, Number(n)), 'image/jpeg', OWN));
route('DELETE', `/api/drafts/${NAME}`, 'person', ({ person, params: [id] }) => done(store.deleteDraft(person, id)));
route('POST', '/api/submissions', 'person', async ({ person, body }) => json(await store.submit(person, text(body.id, 40, 'The effect'))));
route('POST', `/api/submissions/${NUMBER}/withdraw`, 'person', ({ person, params: [n] }) => done(store.withdraw(person, n)));
route('POST', '/api/reports', 'person', ({ person, body }) => done(store.report(person, text(body.id, 40, 'The effect'), text(body.reason, 1000, 'The reason'))));

route('GET', '/api/admin/submissions', 'admin', async () => json(await store.queue()));
route('GET', '/api/admin/drafts', 'admin', async () => json(await store.adminDrafts()));
route('GET', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}`, 'admin', async ({ params: [githubId, id] }) => json(await store.adminDraft(githubId, id)));
// The earlier saves of someone's draft, for the admin's editor on the Review page.
route('GET', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}/history`, 'admin', async ({ params: [githubId, id] }) => json(await store.history({ githubId }, id)));
route('GET', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}/history/${NUMBER}`, 'admin', async ({ params: [githubId, id, n] }) => json(await store.savedVersion({ githubId }, id, Number(n))));
route('GET', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}/versions`, 'admin', async ({ params: [githubId, id] }) => json(await store.versions({ githubId }, id)));
route('GET', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}/versions/${NUMBER}`, 'admin', async ({ params: [githubId, id, n] }) => json(await store.version({ githubId }, id, Number(n))));
route('GET', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}/versions/${NUMBER}\\.jpg`, 'admin', async ({ params: [githubId, id, n] }) => download(await store.versionPicture({ githubId }, id, Number(n)), 'image/jpeg', OWN));
// The admin publishes a guest's saved draft, credited to the guest.
route('POST', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}/submit`, 'admin', async ({ params: [githubId, id], body }) => json(await store.submitTheirDraft(githubId, id, body.revision)));
route('POST', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}/publish`, 'admin', ({ params: [githubId, id], body }) => publicly(store.publishTheirDraft(githubId, id, body.picture, body.revision)));
route('PUT', `/api/admin/drafts/(-?[0-9]{1,18})/${NAME}`, 'admin', async ({ person, params: [githubId, id], body }) => json(await store.saveAdminDraft(person, githubId, id, body)));
// The admin revises an effect waiting for review: it stays waiting, with the new code.
route('PUT', `/api/admin/submissions/${NUMBER}`, 'admin', async ({ person, params: [n], body }) => json(await store.editSubmission(person, n, body)));
route('POST', `/api/admin/submissions/${NUMBER}/approve`, 'admin', ({ params: [n], body }) => publicly(store.approve(n, body.picture, body.seen)));
route('POST', `/api/admin/submissions/${NUMBER}/reject`, 'admin', ({ params: [n], body }) => done(store.reject(n, text(body.note, 1000, 'The note'))));
route('POST', '/api/admin/publish', 'admin', ({ person, body }) => publicly(store.publishDraft(person, text(body.id, 40, 'The effect'), body.picture)));
route('POST', '/api/admin/unpublish', 'admin', ({ body }) => { const id = text(body.id, 40, 'The effect'); return publicly(store.unpublish(id), id); });
route('GET', '/api/admin/categories', 'admin', async () => json(await store.adminCategories()));
route('POST', '/api/admin/categories', 'admin', ({ body }) => publicly(store.addCategory(body.name)));
route('POST', '/api/admin/categories/rename', 'admin', ({ body }) => publicly(store.renameCategory(text(body.from, 24, 'The category'), body.to)));
route('POST', '/api/admin/categories/order', 'admin', ({ body }) => publicly(store.setCategoryOrder(body.names)));
route('POST', '/api/admin/categories/move', 'admin', ({ body }) => publicly(store.moveCategory(text(body.name, 24, 'The category'), Number(body.by))));
route('POST', '/api/admin/categories/delete', 'admin', ({ body }) => publicly(store.deleteCategory(text(body.name, 24, 'The category'))));
route('PUT', `/api/admin/effects/${NAME}/categories`, 'admin', ({ params: [id], body }) => publicly(store.setEffectCategories(id, body.categories)));
route('GET', '/api/admin/defaults', 'admin', async () => json(await store.adminDefaults()));
route('PUT', '/api/admin/defaults', 'admin', ({ body }) => publicly(store.setDefaults(body.ids, body.from)));
route('GET', '/api/admin/reports', 'admin', async () => json(await store.reports()));
route('POST', `/api/admin/reports/${NUMBER}/close`, 'admin', ({ params: [n] }) => done(store.closeReport(n)));
route('GET', '/api/admin/people', 'admin', async () => json(await store.blockedPeople()));
route('POST', '/api/admin/people/(-?[0-9]{1,18})/block', 'admin', ({ params: [id], body }) => done(store.setBlocked(id, body.blocked === true)));

async function readBody(request) {
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new Refused(415, 'Only JSON is accepted.');
  const raw = await request.text();
  if (raw.length > 2_000_000) throw new Refused(413, 'That is too large.');
  try { return JSON.parse(raw || '{}') || {}; } catch { throw new Refused(400, 'That is not valid JSON.'); }
}

export async function handle(request) {
  try {
    const url = new URL(request.url);
    const path = url.searchParams.get('__path') ?? url.pathname;   // set by the rewrites in vercel.json
    const method = request.method === 'HEAD' ? 'GET' : request.method;
    const found = routes.find(r => r.method === method && r.pattern.test(path));
    if (!found) throw new Refused(404, 'Not found');
    const changes = method !== 'GET';
    if (changes && !found.fromApp && request.headers.get('origin') !== site()) throw new Refused(403, 'That did not come from this site.');
    const needsPerson = found.role !== 'anyone' || path === '/api/me';
    const person = needsPerson ? await auth.currentPerson(request) : null;
    if (found.role !== 'anyone') {
      if (!person) throw new Refused(401, 'Please sign in first.');
      if (found.role === 'admin' && !person.admin) throw new Refused(403, 'Only the admin can do that.');
      if (person.blocked && changes && !found.blockedToo) throw new Refused(403, 'Your account has been blocked.');
    }
    const body = changes ? await readBody(request) : {};
    return await found.handler({ request, person, body, params: found.pattern.exec(path).slice(1) });
  } catch (e) {
    if (e instanceof Refused) return json({ error: e.message, code: e.code }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong here. Please try again.' }, 500);
  }
}
