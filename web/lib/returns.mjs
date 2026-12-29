// Where signing in with GitHub may bring people back to. The pages ask for one of these, and the server checks it again,
// so nobody can make a sign-in link that ends somewhere else.
const RETURNS = /^\/(?:admin(?:\/(?:review|reports)\/[0-9]{1,9}|\/library(?:\/(?:published|drafts|categories))?|\/people)?|start(?:\?from=[a-z][a-z0-9]{0,39})?|studio(?:\/[a-z][a-z0-9]{0,39})?)?$/;

/** @param {string | null | undefined} next @param {string} [otherwise] */
export const returnTo = (next, otherwise = '/studio') => (typeof next === 'string' && RETURNS.test(next) ? next : otherwise);
