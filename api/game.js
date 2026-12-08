'use strict';
/* Shared game record. Players keep private sheets; the server stores each saved
   sheet and only reveals them to everyone once the host ends the game. */
const crypto = require('crypto');
const store = require('../lib/store');
const CARDS = require('../public/cards.js');

const TTL = 60 * 60 * 24 * 14;
const err = (status, message) => Object.assign(new Error(message), { status });
const gkey = (c) => 'clue:rec:' + c;
const tok = (n) => crypto.randomBytes(n).toString('hex');
const clean = (n) => String(n || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const ids = (a) => a.map((c) => c.id);

async function newCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let i = 0; i < 30; i++) {
    let c = '';
    for (let k = 0; k < 4; k++) c += L[crypto.randomInt(L.length)];
    if (!(await store.exists(gkey(c)))) return c;
  }
  throw err(500, 'Could not create a game code');
}

async function load(code) {
  if (!/^[A-Z]{4}$/.test(code)) throw err(404, 'Game not found');
  const g = await store.get(gkey(code));
  if (!g) throw err(404, 'Game not found');
  return g;
}
const auth = (g, b) => {
  const p = g.players.find((x) => x.id === b.pid && x.token === b.token);
  if (!p) throw err(401, 'Not in this game');
  return p;
};
async function save(g) { g.v++; await store.set(gkey(g.code), g, TTL); }

function view(g, me) {
  return {
    code: g.code, v: g.v, status: g.status, hostId: g.hostId, me: me.id,
    players: g.players.map((p) => ({ id: p.id, name: p.name, saved: !!g.sheets[p.id], savedAt: g.sheets[p.id] ? g.sheets[p.id].savedAt : null })),
    result: g.result,
    sheets: g.status === 'ended' ? g.sheets : undefined, // hidden until the game is over
  };
}

function cleanSheet(s) {
  if (!s || typeof s !== 'object') throw err(400, 'Bad sheet');
  const out = {
    players: Array.isArray(s.players) ? s.players.slice(0, 6).map((n) => clean(n).slice(0, 10)) : [],
    marks: s.marks && typeof s.marks === 'object' ? s.marks : {},
    hl: s.hl && typeof s.hl === 'object' ? s.hl : {},
    text: String(s.text || '').slice(0, 2000),
  };
  if (JSON.stringify(out).length > 20000) throw err(413, 'Sheet too large');
  return out;
}

async function handle(b) {
  const a = b.action;
  store.assertConfigured();

  if (a === 'create') {
    const name = clean(b.name);
    if (!name) throw err(400, 'Enter your name');
    const me = { id: tok(4), token: tok(16), name };
    const g = { code: await newCode(), v: 0, status: 'open', hostId: me.id, players: [me], sheets: {}, result: null };
    await save(g);
    return { code: g.code, pid: me.id, token: me.token, game: view(g, me) };
  }

  const code = String(b.code || '').toUpperCase().trim();

  if (a === 'join') {
    const name = clean(b.name);
    if (!name) throw err(400, 'Enter your name');
    return store.withLock(gkey(code), async () => {
      const g = await load(code);
      const same = g.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (same) return { code, pid: same.id, token: same.token, game: view(g, same) }; // rejoin
      if (g.status === 'ended') throw err(403, 'That game has finished');
      if (g.players.length >= 6) throw err(403, 'Game is full (6 players max)');
      const me = { id: tok(4), token: tok(16), name };
      g.players.push(me);
      await save(g);
      return { code, pid: me.id, token: me.token, game: view(g, me) };
    });
  }

  if (a === 'get') {
    const g = await load(code);
    const me = auth(g, b);
    if (b.v === g.v) return { unchanged: true };
    return { game: view(g, me) };
  }

  return store.withLock(gkey(code), async () => {
    const g = await load(code);
    const me = auth(g, b);
    if (a === 'save') {
      g.sheets[me.id] = { ...cleanSheet(b.sheet), savedAt: Date.now() };
      await save(g);
      return { game: view(g, me) };
    }
    if (a === 'end') {
      if (g.hostId !== me.id) throw err(403, 'Only the host can end the game');
      if (g.status === 'ended') throw err(400, 'Already ended');
      let winner = b.winner || null;
      if (winner && !g.players.some((p) => p.id === winner)) throw err(400, 'Bad winner');
      let solution = null;
      if (b.solution && (b.solution.suspect || b.solution.weapon || b.solution.room)) {
        const s = b.solution;
        if ((s.suspect && !ids(CARDS.SUSPECTS).includes(s.suspect)) || (s.weapon && !ids(CARDS.WEAPONS).includes(s.weapon)) || (s.room && !ids(CARDS.ROOMS).includes(s.room))) throw err(400, 'Bad solution');
        solution = { suspect: s.suspect || null, weapon: s.weapon || null, room: s.room || null };
      }
      g.status = 'ended';
      g.result = { winner, solution, endedAt: Date.now() };
      await save(g);
      return { game: view(g, me) };
    }
    throw err(400, 'Unknown action');
  });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    res.status(200).json(await handle(body || {}));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
};
