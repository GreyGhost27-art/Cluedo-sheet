'use strict';
const crypto = require('crypto');
const CARDS = require('../public/cards.js');
const store = require('./store');

const { SUSPECTS, WEAPONS, ROOMS } = CARDS;
const SUS_IDS = SUSPECTS.map((c) => c.id);
const WEP_IDS = WEAPONS.map((c) => c.id);
const ROOM_IDS = ROOMS.map((c) => c.id);
const TTL = 60 * 60 * 24 * 2;
const MAX_PLAYERS = 6;

const err = (status, message) => Object.assign(new Error(message), { status });
const rnd = (n) => crypto.randomInt(n);
const shuffle = (a) => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const gkey = (c) => 'clue:g:' + c;
const nkey = (c, p) => 'clue:n:' + c + ':' + p;
const cleanName = (n) => String(n || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const seatOf = (id) => (CARDS.byId[id] ? CARDS.byId[id].seat : 99);
const token = () => crypto.randomBytes(16).toString('hex');

async function newCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let i = 0; i < 30; i++) {
    let c = '';
    for (let k = 0; k < 4; k++) c += L[rnd(L.length)];
    if (!(await store.exists(gkey(c)))) return c;
  }
  throw err(500, 'Could not create a game code');
}

function log(g, e) {
  g.log.push({ t: Date.now(), ...e });
  if (g.log.length > 400) g.log.splice(0, g.log.length - 400);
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
  const hands = g.hands || {};
  const myHand = hands[me.id] || [];
  const playing = g.status === 'playing';
  let pending = null;
  if (g.pending) {
    pending = { suggester: g.pending.suggester, disprover: g.pending.disprover, cards: g.pending.cards };
    if (g.pending.disprover === me.id) pending.matching = myHand.filter((c) => g.pending.cards.includes(c));
  }
  return {
    code: g.code, v: g.v, gn: g.gn, status: g.status, hostId: g.hostId,
    me: { id: me.id, name: me.name, suspect: me.suspect },
    players: g.players.map((p) => ({
      id: p.id, name: p.name, suspect: p.suspect, eliminated: !!p.eliminated,
      handCount: (hands[p.id] || []).length,
    })),
    hand: myHand,
    turnPid: playing ? g.players[g.turn].id : null,
    phase: g.phase, hasSuggested: !!g.hasSuggested, pending,
    log: g.log.map((e) => (e.type === 'showed' && e.by !== me.id && e.to !== me.id ? { ...e, card: undefined } : e)),
    winner: g.winner || null, reason: g.reason || null,
    solution: g.status === 'finished' ? g.envelope : null,
  };
}

function triple(b) {
  const { suspect, weapon, room } = b;
  if (!SUS_IDS.includes(suspect) || !WEP_IDS.includes(weapon) || !ROOM_IDS.includes(room)) throw err(400, 'Pick one suspect, one weapon and one room');
  return [suspect, weapon, room];
}

function nextTurn(g) {
  const n = g.players.length;
  for (let i = 1; i <= n; i++) {
    const j = (g.turn + i) % n;
    if (!g.players[j].eliminated) { g.turn = j; break; }
  }
  g.phase = 'act'; g.hasSuggested = false; g.pending = null;
  log(g, { type: 'turn', pid: g.players[g.turn].id });
}

function finish(g, winnerId, reason) {
  g.status = 'finished'; g.winner = winnerId; g.reason = reason; g.pending = null;
  log(g, { type: 'end', winner: winnerId, reason });
}

function resolveSuggestion(g, cards) {
  const n = g.players.length;
  for (let i = 1; i < n; i++) {
    const p = g.players[(g.turn + i) % n]; // clockwise; eliminated players still disprove
    const match = (g.hands[p.id] || []).filter((c) => cards.includes(c));
    if (!match.length) { log(g, { type: 'pass', pid: p.id, cards }); continue; }
    g.phase = 'disprove';
    g.pending = { suggester: g.players[g.turn].id, cards, disprover: p.id };
    return;
  }
  log(g, { type: 'nodisprove' });
  g.hasSuggested = true;
}

function showCard(g, card, forced) {
  const pd = g.pending;
  log(g, { type: 'showed', by: pd.disprover, to: pd.suggester, cards: pd.cards, card, forced: !!forced });
  g.hasSuggested = true; g.phase = 'act'; g.pending = null;
}

function startGame(g) {
  const ps = g.players;
  if (ps.length < 2) throw err(400, 'Need at least 2 players');
  const free = SUS_IDS.filter((s) => !ps.some((p) => p.suspect === s));
  const fl = shuffle(free);
  ps.forEach((p) => { if (!p.suspect) p.suspect = fl.pop(); });
  ps.sort((a, b) => seatOf(a.suspect) - seatOf(b.suspect));
  const env = { suspect: SUS_IDS[rnd(6)], weapon: WEP_IDS[rnd(6)], room: ROOM_IDS[rnd(9)] };
  const rest = shuffle([...SUS_IDS, ...WEP_IDS, ...ROOM_IDS].filter((c) => c !== env.suspect && c !== env.weapon && c !== env.room));
  g.hands = {};
  ps.forEach((p) => (g.hands[p.id] = []));
  rest.forEach((c, i) => g.hands[ps[i % ps.length].id].push(c));
  g.envelope = env;
  g.status = 'playing'; g.turn = 0; g.phase = 'act'; g.hasSuggested = false; g.pending = null;
  g.winner = null; g.reason = null; g.log = [];
  ps.forEach((p) => (p.eliminated = false));
  log(g, { type: 'start' });
  log(g, { type: 'turn', pid: ps[0].id });
}

async function create(b) {
  store.assertConfigured();
  const name = cleanName(b.name);
  if (!name) throw err(400, 'Enter your name');
  const code = await newCode();
  const me = { id: token().slice(0, 8), token: token(), name, suspect: null };
  const g = { code, v: 0, gn: 1, status: 'lobby', hostId: me.id, players: [me], hands: {}, log: [], created: Date.now() };
  await save(g);
  return { code, pid: me.id, token: me.token, state: view(g, me) };
}

async function join(b) {
  store.assertConfigured();
  const code = String(b.code || '').toUpperCase().trim();
  const name = cleanName(b.name);
  if (!name) throw err(400, 'Enter your name');
  return store.withLock(gkey(code), async () => {
    const g = await load(code);
    const same = g.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (g.status !== 'lobby') {
      if (!same) throw err(403, 'Game already started. Rejoin with the exact name you used.');
      return { code, pid: same.id, token: same.token, state: view(g, same) };
    }
    if (same) throw err(409, 'That name is taken in this game');
    if (g.players.length >= MAX_PLAYERS) throw err(403, 'Game is full (6 players max)');
    const me = { id: token().slice(0, 8), token: token(), name, suspect: null };
    g.players.push(me);
    await save(g);
    return { code, pid: me.id, token: me.token, state: view(g, me) };
  });
}

async function handle(b) {
  const a = b.action;
  if (a === 'create') return create(b);
  if (a === 'join') return join(b);
  const code = String(b.code || '').toUpperCase().trim();

  if (a === 'state') {
    const g = await load(code);
    const me = auth(g, b);
    const out = {};
    if (b.needNotes) out.notes = await store.get(nkey(code, me.id));
    if (b.v === g.v && !b.needNotes) return { unchanged: true };
    out.state = view(g, me);
    return out;
  }
  if (a === 'saveNotes') {
    const g = await load(code);
    const me = auth(g, b);
    const s = JSON.stringify(b.notes || {});
    if (s.length > 30000) throw err(413, 'Notes too large');
    await store.set(nkey(code, me.id), b.notes, TTL);
    return { ok: true };
  }

  return store.withLock(gkey(code), async () => {
    const g = await load(code);
    const me = auth(g, b);
    const isHost = g.hostId === me.id;
    const myTurn = g.status === 'playing' && g.players[g.turn].id === me.id;

    switch (a) {
      case 'choose': {
        if (g.status !== 'lobby') throw err(400, 'Game already started');
        const s = b.suspect || null;
        if (s && !SUS_IDS.includes(s)) throw err(400, 'Bad suspect');
        if (s && g.players.some((p) => p.id !== me.id && p.suspect === s)) throw err(409, 'Already taken');
        me.suspect = s;
        break;
      }
      case 'leave': {
        if (g.status !== 'lobby') throw err(400, 'Cannot leave a running game');
        g.players = g.players.filter((p) => p.id !== me.id);
        if (!g.players.length) { await store.del(gkey(code)); return { left: true }; }
        if (g.hostId === me.id) g.hostId = g.players[0].id;
        await save(g);
        return { left: true };
      }
      case 'start':
        if (!isHost) throw err(403, 'Only the host can start');
        if (g.status !== 'lobby') throw err(400, 'Already started');
        startGame(g);
        break;
      case 'suggest': {
        if (!myTurn || g.phase !== 'act') throw err(400, 'Not your turn to act');
        if (g.hasSuggested) throw err(400, 'You already made a suggestion this turn');
        const cards = triple(b);
        log(g, { type: 'suggest', by: me.id, cards });
        resolveSuggestion(g, cards);
        break;
      }
      case 'show': {
        if (g.phase !== 'disprove' || !g.pending || g.pending.disprover !== me.id) throw err(400, 'Nothing for you to show');
        const c = b.card;
        if (!g.pending.cards.includes(c) || !(g.hands[me.id] || []).includes(c)) throw err(400, 'You cannot show that card');
        showCard(g, c, false);
        break;
      }
      case 'endTurn':
        if (!myTurn || g.phase !== 'act') throw err(400, 'Not your turn');
        nextTurn(g);
        break;
      case 'accuse': {
        if (!myTurn || g.phase !== 'act') throw err(400, 'Not your turn');
        const cards = triple(b);
        const e = g.envelope;
        const correct = cards[0] === e.suspect && cards[1] === e.weapon && cards[2] === e.room;
        log(g, { type: 'accuse', by: me.id, cards, correct });
        if (correct) { finish(g, me.id, 'accusation'); break; }
        me.eliminated = true;
        const active = g.players.filter((p) => !p.eliminated);
        if (active.length <= 1) finish(g, active[0] ? active[0].id : null, 'last');
        else nextTurn(g);
        break;
      }
      case 'skip': {
        if (!isHost || g.status !== 'playing') throw err(403, 'Host only');
        if (g.phase === 'disprove' && g.pending) {
          const m = (g.hands[g.pending.disprover] || []).filter((c) => g.pending.cards.includes(c));
          showCard(g, m[0], true);
        } else nextTurn(g);
        break;
      }
      case 'endGame':
        if (!isHost || g.status !== 'playing') throw err(403, 'Host only');
        finish(g, null, 'ended');
        break;
      case 'rematch':
        if (!isHost || g.status !== 'finished') throw err(403, 'Host only');
        g.status = 'lobby'; g.gn++; g.hands = {}; g.envelope = null; g.log = [];
        g.turn = 0; g.phase = null; g.pending = null; g.winner = null; g.reason = null;
        g.players.forEach((p) => (p.eliminated = false));
        break;
      default:
        throw err(400, 'Unknown action');
    }
    await save(g);
    return { state: view(g, me) };
  });
}

module.exports = { handle };
