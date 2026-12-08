(() => {
'use strict';
const C = window.CARDS;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = window.localStorage;
const ALL = [...C.SUSPECTS, ...C.WEAPONS, ...C.ROOMS];

let session = JSON.parse(LS.getItem('clue.session') || 'null');
let S = null;                       // latest server state
let notes = { gn: 0, marks: {}, text: '' };
let notesLoaded = false;
let tab = LS.getItem('clue.tab') || 'play';
let pick = null;                    // suggestion / accusation modal state
let showSel = null;                 // card chosen to show
let die = null, busy = false, polling = false, timer = null, wakeLock = null;

const card = (id) => C.byId[id];
const player = (id) => S.players.find((p) => p.id === id);
const pname = (id) => (player(id) ? player(id).name : '?');
const sc = (id) => (id && card(id) ? card(id).color : '#999');
const dot = (susId) => `<i class="dot" style="background:${sc(susId)}"></i>`;
const nk = () => `clue.notes.${session.code}.${session.pid}`;

/* ---------- API + polling ---------- */
async function api(action, extra = {}) {
  const body = { action, ...(session ? { code: session.code, pid: session.pid, token: session.token } : {}), ...extra };
  const r = await fetch('/api/game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: 'Bad response' }));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Error'), { status: r.status });
  return j;
}

function schedule() {
  clearTimeout(timer);
  if (session) timer = setTimeout(poll, document.hidden ? 6000 : 1800);
}

async function poll(force) {
  if (!session || polling) return;
  polling = true;
  try {
    const j = await api('state', { v: force || !S ? 0 : S.v, needNotes: !notesLoaded });
    $('#conn').hidden = true;
    if (j.state) applyState(j.state, j.notes);
  } catch (e) {
    if (e.status === 404 || e.status === 401) { toast('That game no longer exists'); clearSession(); }
    else $('#conn').hidden = false;
  } finally { polling = false; schedule(); }
}

async function act(action, extra) {
  if (busy) return null;
  busy = true;
  try {
    const j = await api(action, extra);
    if (j.left) { clearSession(); return j; }
    if (j.state) applyState(j.state);
    return j;
  } catch (e) {
    toast(e.message);
    if (e.status === 404 || e.status === 401) clearSession();
    return null;
  } finally { busy = false; }
}

/* ---------- session ---------- */
function setSession(s) {
  session = s;
  LS.setItem('clue.session', JSON.stringify(s));
  S = null; notesLoaded = false;
  const local = LS.getItem(nk());
  if (local) { try { notes = JSON.parse(local); notesLoaded = true; } catch (_) {} }
  show('game');
  poll(true);
}
function clearSession() {
  LS.removeItem('clue.session');
  session = null; S = null; pick = null; closeModal();
  show('home');
}
function show(which) {
  $('#home').hidden = which !== 'home';
  $('#game').hidden = which !== 'game';
  if (which === 'game') updateWake();
}

/* ---------- state handling ---------- */
function applyState(ns, srvNotes) {
  const prev = S;
  S = ns;
  if (srvNotes && srvNotes.gn === ns.gn) notes = srvNotes;
  notesLoaded = true;
  if (notes.gn !== ns.gn) { notes = { gn: ns.gn, marks: {}, text: '' }; persistNotes(); }
  $('#notesText').value = notes.text || '';

  // notifications
  const myTurnNow = ns.turnPid === ns.me.id && ns.phase === 'act' && ns.status === 'playing';
  const myTurnBefore = prev && prev.turnPid === prev.me.id && prev.phase === 'act' && prev.status === 'playing';
  const mustShowNow = !!(ns.pending && ns.pending.disprover === ns.me.id);
  const mustShowBefore = !!(prev && prev.pending && prev.pending.disprover === prev.me.id);
  if (myTurnNow && !myTurnBefore && prev) { toast("🔔 It's your turn!"); buzz(); }
  if (mustShowNow && !mustShowBefore) { toast('👀 Show a card!'); buzz(); showSel = null; }
  if (prev && prev.status === 'playing' && ns.status === 'finished') buzz();
  if (prev && ns.status === 'lobby' && prev.status !== 'lobby') { pick = null; closeModal(); }

  // modal no longer valid?
  if (pick && !(myTurnNow && !(ns.hasSuggested && pick.mode === 'suggest'))) { pick = null; closeModal(); }
  render();
  updateWake();
}

function persistNotes() {
  if (!session) return;
  LS.setItem(nk(), JSON.stringify(notes));
  clearTimeout(persistNotes.t);
  persistNotes.t = setTimeout(() => api('saveNotes', { notes }).catch(() => {}), 900);
}

/* ---------- deduction engine (only uses facts that are certain) ---------- */
function derive() {
  const f = {};
  const set = (c, p, v) => { f[c] = f[c] || {}; if (f[c][p] == null) { f[c][p] = v; return true; } return false; };
  const ps = S.players.map((p) => p.id), me = S.me.id, hand = new Set(S.hand);
  ALL.forEach((c) => {
    if (hand.has(c.id)) { set(c.id, me, 'y'); ps.forEach((p) => p !== me && set(c.id, p, 'x')); } else set(c.id, me, 'x');
  });
  const unknownShows = [];
  S.log.forEach((e) => {
    if (e.type === 'pass') e.cards.forEach((c) => set(c, e.pid, 'x'));
    if (e.type === 'showed') {
      if (e.card) { set(e.card, e.by, 'y'); ps.forEach((p) => p !== e.by && set(e.card, p, 'x')); }
      else unknownShows.push(e);
    }
  });
  const handN = {}; S.players.forEach((p) => (handN[p.id] = p.handCount));
  let changed = true, guard = 0;
  while (changed && guard++ < 60) {
    changed = false;
    ALL.forEach((c) => {
      const owner = ps.find((p) => f[c.id] && f[c.id][p] === 'y');
      if (owner) ps.forEach((p) => { if (p !== owner && set(c.id, p, 'x')) changed = true; });
    });
    ps.forEach((p) => {
      const ys = ALL.filter((c) => f[c.id] && f[c.id][p] === 'y');
      const open = ALL.filter((c) => !(f[c.id] && f[c.id][p] === 'x'));
      if (ys.length === handN[p]) open.forEach((c) => { if (!ys.includes(c) && set(c.id, p, 'x')) changed = true; });
      else if (open.length === handN[p]) open.forEach((c) => { if (set(c.id, p, 'y')) changed = true; });
    });
    unknownShows.forEach((e) => {
      if (e.cards.some((c) => f[c] && f[c][e.by] === 'y')) return;
      const cand = e.cards.filter((c) => !(f[c] && f[c][e.by] === 'x'));
      if (cand.length === 1 && set(cand[0], e.by, 'y')) changed = true;
    });
    [C.SUSPECTS, C.WEAPONS, C.ROOMS].forEach((cat) => {
      const owned = cat.filter((c) => ps.some((p) => f[c.id] && f[c.id][p] === 'y'));
      if (owned.length === cat.length - 1) cat.filter((c) => !owned.includes(c)).forEach((c) => ps.forEach((p) => { if (set(c.id, p, 'x')) changed = true; }));
    });
  }
  return f;
}
function eff(D, c, p) {
  const m = notes.marks[c];
  if (m && p in m) return m[p];
  return (D[c] && D[c][p]) || '';
}

/* ---------- rendering ---------- */
function render() {
  if (!S) return;
  $('#top').innerHTML = `<span class="title">CLUE</span><span class="who">${dot(S.me.suspect)} ${esc(S.me.name)}</span><span class="code">${esc(S.code)}</span>`;
  renderBanner();
  renderSheet();
  renderPlay();
  renderLog();
  setTab(tab, true);
  const need = S.status === 'playing' && ((S.turnPid === S.me.id && S.phase === 'act') || (S.pending && S.pending.disprover === S.me.id));
  document.querySelector('.pip').hidden = !need;
  document.title = (need ? '🔔 ' : '') + 'Clue Sheet';
}

function renderBanner() {
  const b = $('#banner');
  let t = '', cls = '';
  if (S.status === 'lobby') t = `Lobby · ${S.players.length} player${S.players.length > 1 ? 's' : ''} joined`;
  else if (S.status === 'finished') {
    cls = 'win';
    t = S.winner ? `🏆 ${esc(pname(S.winner))} wins!` : 'Game ended by host';
  } else if (S.pending && S.pending.disprover === S.me.id) { cls = 'alert'; t = `👀 Show a card to ${esc(pname(S.pending.suggester))}`; }
  else if (S.pending) t = `${esc(pname(S.pending.disprover))} is choosing a card to show…`;
  else if (S.turnPid === S.me.id) { cls = 'alert'; t = S.hasSuggested ? "Your turn — accuse or end your turn" : "Your turn — move, then suggest or accuse"; }
  else { const p = player(S.turnPid); t = `${esc(p.name)}'s turn (${esc(card(p.suspect).short)})`; }
  b.className = cls; b.innerHTML = t;
}

function renderSheet() {
  const D = derive(), hand = new Set(S.hand), ps = S.players;
  const playing = S.status !== 'lobby';
  let h = '<table class="sheet"><thead><tr><th class="c0">Players</th>' + ps.map((p) =>
    `<th class="${p.id === S.me.id ? 'me' : ''} ${p.eliminated ? 'out' : ''}">${dot(p.suspect)}<span>${esc(p.name)}</span></th>`).join('') + '</tr></thead><tbody>';
  [['Suspects', C.SUSPECTS], ['Weapons', C.WEAPONS], ['Rooms', C.ROOMS]].forEach(([title, list]) => {
    h += `<tr class="cat"><td colspan="${ps.length + 1}">${title}</td></tr>`;
    list.forEach((c) => {
      const vals = ps.map((p) => eff(D, c.id, p.id));
      const held = vals.includes('y');
      const sol = playing && ps.length && vals.every((v) => v === 'x');
      h += `<tr class="${held ? 'held' : ''} ${sol ? 'sol' : ''}"><td class="name">${esc(c.name)}${hand.has(c.id) ? ' <b class="mine">♦</b>' : ''}${sol ? ' ★' : ''}</td>`;
      ps.forEach((p, i) => {
        const v = vals[i], m = notes.marks[c.id], manual = m && p.id in m;
        const lock = hand.has(c.id);
        const sym = { x: '✗', y: '✓', q: '?' }[v] || '';
        h += `<td class="cell ${v ? 'v-' + v : ''} ${!manual && v ? 'auto' : ''} ${lock ? 'lock' : ''}" data-c="${c.id}" data-p="${p.id}">${sym}</td>`;
      });
      h += '</tr>';
    });
  });
  $('#sheetWrap').innerHTML = h + '</tbody></table>';
}

function cycleCell(c, p) {
  if (S.hand.includes(c)) return;
  const D = derive(), cur = eff(D, c, p), order = ['', 'x', 'y', 'q'];
  const next = order[(order.indexOf(cur) + 1) % order.length];
  notes.marks[c] = notes.marks[c] || {};
  if (next === ((D[c] && D[c][p]) || '')) delete notes.marks[c][p]; else notes.marks[c][p] = next;
  persistNotes(); renderSheet();
}
function resetCell(c, p) {
  if (notes.marks[c]) delete notes.marks[c][p];
  persistNotes(); renderSheet();
}

function tableAction() {
  let idx = -1;
  for (let i = S.log.length - 1; i >= 0; i--) { if (S.log[i].type === 'turn') break; if (S.log[i].type === 'suggest') { idx = i; break; } }
  if (idx < 0) return '';
  const [s, w, r] = S.log[idx].cards;
  return `<div class="table-action">🎯 <b>Board:</b> move <b>${esc(card(s).name)}</b>'s token and the <b>${esc(card(w).name)}</b> into the <b>${esc(card(r).name)}</b> (suggested by ${esc(pname(S.log[idx].by))}).</div>`;
}

function renderPlay() {
  const el = $('#pane-play');
  if (!S) return;
  const me = S.me, isHost = S.hostId === me.id;
  let h = '';
  const plist = () => '<div class="players">' + S.players.map((p) => {
    const turn = S.status === 'playing' && p.id === S.turnPid;
    return `<div class="pl ${turn ? 'turn' : ''} ${p.eliminated ? 'out' : ''}">${dot(p.suspect)}<div class="nm"><b>${esc(p.name)}</b>${p.id === me.id ? '<span class="tag">you</span>' : ''}${p.id === S.hostId ? '<span class="tag">host</span>' : ''}${p.eliminated ? '<span class="tag">out</span>' : ''}${turn ? '<span class="tag">turn</span>' : ''}<small>${p.suspect ? esc(card(p.suspect).name) : 'choosing a character…'}${S.status !== 'lobby' ? ' · ' + p.handCount + ' cards' : ''}</small></div></div>`;
  }).join('') + '</div>';

  if (S.status === 'lobby') {
    const taken = new Set(S.players.filter((p) => p.id !== me.id).map((p) => p.suspect));
    h += `<div class="card"><p class="hint" style="margin-top:0">Game code — friends join with this</p><div class="code-big">${esc(S.code)}</div>
      <div class="row"><button class="btn" data-act="share">Share invite</button><button class="btn ghost" data-act="copy">Copy code</button></div></div>
      <div class="card"><h3>Pick your character</h3><div class="suspects">${C.SUSPECTS.slice().sort((a, b) => a.seat - b.seat).map((c) =>
        `<button class="chip ${me.suspect === c.id ? 'sel' : ''} ${taken.has(c.id) ? 'dis' : ''}" data-act="choose" data-s="${c.id}">${dot(c.id)} ${esc(c.name)}</button>`).join('')}</div>
      <p class="hint">Unpicked characters are assigned randomly. Play order follows the board: Scarlett → Mustard → White → Green → Peacock → Plum.</p></div>
      <div class="card"><h3>Players (${S.players.length}/6)</h3>${plist()}
      ${isHost ? `<button class="btn primary" data-act="start" ${S.players.length < 2 ? 'disabled' : ''}>${S.players.length < 2 ? 'Waiting for at least 2 players…' : 'Start game & deal cards'}</button>` : '<p class="hint">Waiting for the host to start…</p>'}
      <button class="btn ghost" data-act="leave">Leave game</button></div>`;
  } else {
    if (S.status === 'finished') {
      const sol = S.solution;
      h += `<div class="card"><p class="big">${S.winner ? '🏆 ' + esc(pname(S.winner)) + ' solved it!' : 'Game ended'}</p>
        <p class="hint" style="margin:0">${S.reason === 'last' ? 'Last detective standing.' : S.reason === 'accusation' ? 'Correct accusation.' : ''} The envelope held:</p>
        <div class="solution">${[sol.suspect, sol.weapon, sol.room].map((c) => `<span class="chip static sel">${esc(card(c).name)}</span>`).join('')}</div>
        ${isHost ? '<button class="btn primary" data-act="rematch">Play again (same players)</button>' : '<p class="hint">Host can start a rematch.</p>'}
        <button class="btn ghost" data-act="leaveFinished">Back to home</button></div>`;
    } else {
      h += tableAction();
      const pd = S.pending;
      if (pd && pd.disprover === me.id) {
        h += `<div class="card"><p class="big">Show a card</p><p class="hint" style="margin-top:0">${esc(pname(pd.suggester))} suggested ${pd.cards.map((c) => `<b>${esc(card(c).name)}</b>`).join(', ')}. Pick one of your matching cards — only ${esc(pname(pd.suggester))} will see it.</p>
          <div class="chips">${pd.matching.map((c) => `<button class="chip ${showSel === c ? 'sel' : ''}" data-act="selShow" data-card="${c}">${esc(card(c).name)}</button>`).join('')}</div>
          <button class="btn primary" data-act="show" ${showSel ? '' : 'disabled'}>Show ${showSel ? esc(card(showSel).name) : 'selected card'}</button></div>`;
      } else if (S.turnPid === me.id && !pd) {
        h += `<div class="card"><p class="big">Your turn</p>
          <p class="hint" style="margin-top:0">1) Roll &amp; move on the board. 2) If you're in a room, make a suggestion (once per turn). 3) Accuse only when you're sure.</p>
          <div class="dice"><button class="btn" style="margin:0;width:auto" data-act="roll">🎲 Roll dice</button>${die ? `<div class="die">${die[0]}</div><div class="die">${die[1]}</div><b>= ${die[0] + die[1]}</b>` : ''}</div>
          <button class="btn primary" data-act="openSuggest" ${S.hasSuggested ? 'disabled' : ''}>${S.hasSuggested ? 'Suggestion made this turn' : 'Make a suggestion'}</button>
          <div class="row"><button class="btn danger" data-act="openAccuse">Make accusation</button><button class="btn" data-act="endTurn">End turn</button></div></div>`;
      } else if (S.turnPid !== me.id && !pd) {
        const p = player(S.turnPid);
        h += `<div class="card"><p class="big">${esc(p.name)}'s turn</p><p class="hint" style="margin:0">Watch the log. If they suggest, you may have to show a card.</p></div>`;
      }
    }
    h += `<div class="card"><h3>My hand (${S.hand.length})</h3><div class="chips">${S.hand.map((c) => `<span class="chip static">${esc(card(c).name)}</span>`).join('')}</div></div>`;
    h += `<div class="card"><h3>Detectives</h3>${plist()}</div>`;
    if (isHost && S.status === 'playing') h += `<div class="card"><h3>Host controls</h3><p class="hint" style="margin-top:0">Use if someone disappears or the game is stuck.</p>
      <div class="row"><button class="btn" data-act="skip">Skip stuck turn / force card</button><button class="btn ghost" data-act="endGame">End game</button></div></div>`;
  }
  el.innerHTML = h;
}

function logText(e) {
  const n = (id) => `<b>${esc(pname(id))}</b>`;
  const cs = (a) => a.map((c) => esc(card(c).name)).join(' · ');
  switch (e.type) {
    case 'start': return '🃏 Game started — cards dealt.';
    case 'turn': return `${n(e.pid)}'s turn`;
    case 'suggest': return `❓ ${n(e.by)} suggests: ${cs(e.cards)}`;
    case 'pass': return `${n(e.pid)} could not disprove`;
    case 'showed':
      if (e.card && e.to === S.me.id) return `✅ ${n(e.by)} showed you <b>${esc(card(e.card).name)}</b>`;
      if (e.card && e.by === S.me.id) return `✅ You showed ${n(e.to)} <b>${esc(card(e.card).name)}</b>`;
      return `✅ ${n(e.by)} showed a card to ${n(e.to)}${e.forced ? ' (host forced)' : ''}`;
    case 'nodisprove': return '🚫 Nobody could disprove it!';
    case 'accuse': return e.correct ? `⚖️ ${n(e.by)} accused ${cs(e.cards)} — <b>CORRECT!</b>` : `⚖️ ${n(e.by)} accused ${cs(e.cards)} — wrong, out of the game`;
    case 'end': return e.winner ? `🏆 ${n(e.winner)} wins` : 'Game ended by host';
    default: return '';
  }
}
function renderLog() {
  const items = S.log.slice().reverse().map((e) => {
    const t = logText(e); if (!t) return '';
    const cls = e.type === 'turn' ? 'turn' : e.type === 'showed' && e.card ? 'mine' : e.type === 'accuse' && !e.correct ? 'bad' : '';
    return `<li class="${cls}">${t}</li>`;
  }).join('');
  $('#pane-log').innerHTML = `<div class="card" style="padding:6px">${items ? `<ul class="log">${items}</ul>` : '<p class="hint" style="padding:8px">Nothing yet.</p>'}</div>`;
}

/* ---------- modal (suggest / accuse) ---------- */
function openPicker(mode) {
  pick = { mode, s: null, w: null, r: null, armed: false };
  renderModal();
}
function renderModal() {
  const m = $('#modal');
  if (!pick) { m.hidden = true; m.innerHTML = ''; return; }
  const acc = pick.mode === 'accuse', hand = new Set(S.hand);
  const grp = (title, list, key) => `<div class="picker-title">${title}</div><div class="chips">${list.map((c) =>
    `<button class="chip ${pick[key] === c.id ? 'sel' : ''}" data-act="pick" data-k="${key}" data-id="${c.id}">${c.type === 'suspect' ? dot(c.id) + ' ' : ''}${esc(c.name)}${hand.has(c.id) ? '<small>♦ yours</small>' : ''}</button>`).join('')}</div>`;
  const ok = pick.s && pick.w && pick.r;
  m.hidden = false;
  m.innerHTML = `<div class="sheet-modal ${acc ? 'acc' : ''}">
    <h2>${acc ? '⚖️ Final accusation' : '❓ Suggestion'}</h2>
    <p class="hint" style="margin-top:0">${acc ? 'If you are wrong you are eliminated. Make sure you are certain.' : 'The room must be the room your token is in right now.'}</p>
    ${grp('Suspect', C.SUSPECTS, 's')}${grp('Weapon', C.WEAPONS, 'w')}${grp(acc ? 'Room' : 'Room (your current room)', C.ROOMS, 'r')}
    <button class="btn ${acc ? 'danger' : 'primary'}" data-act="submitPick" ${ok ? '' : 'disabled'}>${acc ? (pick.armed ? 'Tap again to confirm — no undo' : 'Accuse') : 'Make suggestion'}</button>
    <button class="btn ghost" data-act="closeModal">Cancel</button></div>`;
}
function closeModal() { pick = null; renderModal(); }

/* ---------- tabs / toasts / misc ---------- */
function setTab(t, silent) {
  tab = t; LS.setItem('clue.tab', t);
  ['sheet', 'play', 'log', 'rules'].forEach((n) => ($('#pane-' + n).hidden = n !== t));
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  if (!silent) $('main').scrollTop = 0;
}
function toast(msg) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
  $('#toast').appendChild(d); setTimeout(() => d.remove(), 3300);
}
function buzz() { try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (_) {} }
async function updateWake() {
  try {
    if (S && S.status === 'playing' && 'wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch (_) {}
}

/* ---------- events ---------- */
const nameIn = $('#name'), codeIn = $('#code');
nameIn.value = LS.getItem('clue.name') || '';
const qp = new URLSearchParams(location.search).get('join');
if (qp) codeIn.value = qp.toUpperCase().slice(0, 4);

async function enter(action, extra) {
  const name = nameIn.value.trim();
  if (!name) { toast('Enter your name first'); nameIn.focus(); return; }
  LS.setItem('clue.name', name);
  try {
    const j = await api(action, { name, ...extra });
    history.replaceState(null, '', location.pathname);
    setSession({ code: j.code, pid: j.pid, token: j.token });
  } catch (e) { toast(e.message); }
}

document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-act]');
  if (!t) return;
  const a = t.dataset.act;
  switch (a) {
    case 'create': return enter('create');
    case 'join': return enter('join', { code: codeIn.value.trim().toUpperCase() });
    case 'tab': return setTab(t.dataset.tab);
    case 'choose': return act('choose', { suspect: S.me.suspect === t.dataset.s ? null : t.dataset.s });
    case 'start': return act('start');
    case 'leave': if (confirm('Leave this game?')) act('leave'); return;
    case 'leaveFinished': return clearSession();
    case 'copy': try { await navigator.clipboard.writeText(S.code); toast('Code copied'); } catch (_) { toast('Code: ' + S.code); } return;
    case 'share': {
      const url = `${location.origin}/?join=${S.code}`;
      if (navigator.share) { try { await navigator.share({ title: 'Clue Detective Sheet', text: `Join my Clue game! Code: ${S.code}`, url }); } catch (_) {} }
      else { try { await navigator.clipboard.writeText(url); toast('Invite link copied'); } catch (_) { toast(url); } }
      return;
    }
    case 'roll': die = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]; return renderPlay();
    case 'openSuggest': return openPicker('suggest');
    case 'openAccuse': return openPicker('accuse');
    case 'closeModal': return closeModal();
    case 'pick': pick[t.dataset.k] = t.dataset.id; pick.armed = false; return renderModal();
    case 'submitPick': {
      if (pick.mode === 'accuse' && !pick.armed) { pick.armed = true; renderModal(); return; }
      const body = { suspect: pick.s, weapon: pick.w, room: pick.r }, mode = pick.mode;
      closeModal();
      const j = await act(mode === 'accuse' ? 'accuse' : 'suggest', body);
      if (j) setTab('play');
      return;
    }
    case 'endTurn': if (confirm('End your turn?')) act('endTurn'); return;
    case 'selShow': showSel = t.dataset.card; return renderPlay();
    case 'show': { const c = showSel; showSel = null; return act('show', { card: c }); }
    case 'skip': if (confirm('Skip the current stuck step?')) act('skip'); return;
    case 'endGame': if (confirm('End the game for everyone?')) act('endGame'); return;
    case 'rematch': return act('rematch');
  }
});

// sheet cell tap + long-press reset
let lp = null, lpFired = false;
const sheetWrap = $('#sheetWrap');
sheetWrap.addEventListener('pointerdown', (e) => {
  const td = e.target.closest('td.cell'); if (!td) return;
  lpFired = false;
  lp = setTimeout(() => { lpFired = true; resetCell(td.dataset.c, td.dataset.p); buzz(); }, 550);
});
['pointerup', 'pointerleave', 'pointercancel', 'scroll'].forEach((n) => sheetWrap.addEventListener(n, () => clearTimeout(lp), true));
sheetWrap.addEventListener('click', (e) => {
  const td = e.target.closest('td.cell'); if (!td || lpFired) return;
  cycleCell(td.dataset.c, td.dataset.p);
});
sheetWrap.addEventListener('contextmenu', (e) => e.preventDefault());

$('#notesText').addEventListener('input', (e) => { notes.text = e.target.value; persistNotes(); });

// Resume instantly when the tab/app comes back — never reload, just re-sync.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { updateWake(); poll(true); } });
window.addEventListener('focus', () => poll(true));
window.addEventListener('online', () => poll(true));
window.addEventListener('pageshow', () => poll(true));
window.addEventListener('beforeunload', (e) => { if (S && S.status === 'playing') { e.preventDefault(); e.returnValue = ''; } });

/* ---------- boot ---------- */
if (session) { setSession(session); } else show('home');
})();
