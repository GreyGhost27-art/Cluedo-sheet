'use strict';
/* Storage: Upstash Redis over REST (works with Vercel's Upstash/KV integration),
   falling back to an in-memory Map for local development. No dependencies. */
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const remote = !!(URL_ && TOKEN);

const mem = new Map(); // key -> {val, exp}
const alive = (k) => {
  const e = mem.get(k);
  if (!e) return null;
  if (e.exp && e.exp < Date.now()) { mem.delete(k); return null; }
  return e;
};

async function cmd(args) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const j = await r.json();
  if (j.error) throw new Error('Redis: ' + j.error);
  return j.result;
}

function assertConfigured() {
  if (!remote && process.env.VERCEL) {
    const e = new Error('Storage not configured. Add an Upstash Redis database to the Vercel project (see README).');
    e.status = 500;
    throw e;
  }
}

async function get(key) {
  if (!remote) { const e = alive(key); return e ? JSON.parse(e.val) : null; }
  const r = await cmd(['GET', key]);
  return r ? JSON.parse(r) : null;
}

async function set(key, obj, ttlSec) {
  const val = JSON.stringify(obj);
  if (!remote) { mem.set(key, { val, exp: Date.now() + ttlSec * 1000 }); return; }
  await cmd(['SET', key, val, 'EX', String(ttlSec)]);
}

async function exists(key) {
  if (!remote) return !!alive(key);
  return (await cmd(['EXISTS', key])) === 1;
}

async function del(key) {
  if (!remote) { mem.delete(key); return; }
  await cmd(['DEL', key]);
}

async function tryLock(key, ms) {
  const k = 'lock:' + key;
  if (!remote) {
    if (alive(k)) return false;
    mem.set(k, { val: '1', exp: Date.now() + ms });
    return true;
  }
  return (await cmd(['SET', k, '1', 'NX', 'PX', String(ms)])) === 'OK';
}

async function withLock(key, fn) {
  let got = false;
  for (let i = 0; i < 40 && !got; i++) {
    got = await tryLock(key, 8000);
    if (!got) await new Promise((r) => setTimeout(r, 75));
  }
  if (!got) { const e = new Error('Busy, try again'); e.status = 503; throw e; }
  try { return await fn(); }
  finally { await del('lock:' + key).catch(() => {}); }
}

module.exports = { get, set, del, exists, withLock, assertConfigured, remote };
