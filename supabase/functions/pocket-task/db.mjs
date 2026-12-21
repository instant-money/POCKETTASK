import pg from 'npm:pg@8.16.3';
import {randomUUID} from 'node:crypto';
import {email, validEmail, validPassword, hashPassword} from './security.mjs';

let pool, ready, connectionString;
export function configureDb(password) {
  if (connectionString) return;
  const raw=Deno.env.get('SUPABASE_DB_URL');
  if (!raw) throw new Error('Supabase database configuration is unavailable');
  const url=new URL(raw);
  // Use the platform-provided host; never use its privileged credential.
  // Support both direct and pooled usernames if the platform changes the URL format.
  const original=decodeURIComponent(url.username);
  const suffix=original.includes('.') ? original.slice(original.indexOf('.')) : '';
  url.username='pocket_task_runtime'+suffix;
  url.password=password;
  connectionString=url.toString();
}
export function db() {
  if (!pool) {

    if (!connectionString) throw new Error('DATABASE_URL is missing');
    pool = new pg.Pool({connectionString,max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,query_timeout:15000});
    pool.on('error', e => console.error('Pocket Task database connection:', e.code || e.name || 'Error'));
  }
  return pool;
}
export async function closeDb() { if (pool) await pool.end(); pool=undefined; ready=undefined; }
export async function tx(fn) {
  const client = await db().connect();
  try { await client.query('BEGIN'); const result=await fn(client); await client.query('COMMIT'); return result; }
  catch(e) { await client.query('ROLLBACK'); throw e; }
  finally {client.release();}
}
export function init() {
  if (!ready) ready=tx(async c=>{
    await c.query('SELECT pg_advisory_xact_lock(491672104)');
    const owner = await c.query("SELECT id FROM pocket_task.staff WHERE role='super' LIMIT 1");
    if (!owner.rowCount) {
      throw Error('Initial administrator needs to be provisioned privately');

    }
    await c.query('DELETE FROM pocket_task.sessions WHERE expires_at < now()');
    await c.query('DELETE FROM pocket_task.limits WHERE expires_at < now()');
  }).catch(e=>{ready=null; throw e;});
  return ready;
}
export async function rateLimit(key,max,seconds) {
  const r=await db().query(`INSERT INTO pocket_task.limits(key,hits,expires_at) VALUES ($1,1,now()+($2::int*interval '1 second'))
    ON CONFLICT (key) DO UPDATE SET hits=CASE WHEN limits.expires_at<now() THEN 1 ELSE limits.hits+1 END,
    expires_at=CASE WHEN limits.expires_at<now() THEN excluded.expires_at ELSE limits.expires_at END RETURNING hits`,[key,seconds]);
  return r.rows[0].hits <= max;
}
