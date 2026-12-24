import pg from 'pg';

let pool;
const connect = () => (pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 }));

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
