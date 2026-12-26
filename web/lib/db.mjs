import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';

let pool;
function connect() {
  if (pool) return pool;
  // Without limits, a database that is slow to wake keeps a page waiting until the function itself times out
  // (300 seconds). With them the request fails within seconds, and the page can say so and offer to try again.
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 10_000, query_timeout: 20_000, idleTimeoutMillis: 30_000 });
  // The database closes idle connections when it goes to sleep. That is normal, and must not stop the server.
  pool.on('error', e => console.error('idle database connection closed:', e.message));
  attachDatabasePool(pool);   // on Vercel: close idle connections before the instance is paused
  return pool;
}

export const query = async (text, values) => (await connect().query(text, values)).rows;

/** Runs [work] so that all of it is saved or none of it. */
export async function tx(work) {
  const client = await connect().connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally { client.release(); }
}

export const close = () => pool?.end();
