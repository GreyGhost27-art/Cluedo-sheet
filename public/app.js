(() => {
'use strict';
const C = window.CARDS;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'clue.sheet.v2';
const COLORS = ['#c0392b', '#d4a017', '#2f6db5', '#2e8b57', '#7d3c98', '#888'];

// st: { players:[names], marks:{cardId:{idx:'x'|'y'|'q'}}, hl:{cardId:true}, text:'', online:{code,pid,token}|null }
let st = load();
let setupCount = 3;
let G = null;                       // latest shared-game state from server
let endOpen = false, endForm = { winner: '', suspect: '', weapon: '', room: '' };
let pollTimer = null, syncTimer = null, polling = false;
const nameOf = (id) => { const p = G && G.players.find((x) => x.id === id); return p ? p.name : '?'; };

function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (_) { return null; } }
function save() { localStorage.setItem(KEY, JSON.stringify(st)); scheduleSync(); }
function toast(msg) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
  $('#toast').appendChild(d); setTimeout(() => d.remove(), 3300);
}

/* ---------- API ---------- */
async function api(action, extra = {}) {
  const o = st && st.online;
  const body = { action, ...(o ? { code: o.code, pid: o.pid, token: o.token } : {}), ...extra };
  const r = await fetch('/api/game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: 'Server unavailable' }));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Error'), { status: r.status });
  return j;
}
const payload = () => ({ players: st.players, marks: st.marks, hl: st.hl, text: st.text });

function scheduleSync() {
  if (!st || !st.online) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 2500);
}
async function syncNow() {
  if (!st || !st.online) return;
  clearTimeout(syncTimer);
  try { const j = await api('save', { sheet: payload() }); G = j.game; renderGame(); }
  catch (e) { if (e.status === 404 || e.status === 401) unlink(); }
}
async function poll() {
  clearTimeout(pollTimer);
  if (!st || !st.online) return;
  if (!polling) {
    polling = true;
    try {
      const j = await api('get', { v: G ? G.v : -1 });
      if (j.game) { G = j.game; renderGame(); }
    } catch (e) { if (e.status === 404 || e.status === 401) unlink(); }
    polling = false;
  }
  pollTimer = setTimeout(poll, document.hidden ? 10000 : 3500);
}
function unlink() {
  toast('That online game is no longer available');
  st.online = null; G = null; localStorage.setItem(KEY, JSON.stringify(st));
  $('#gameTab').hidden = true; setTab('sheet');
}

/* ---------- setup ---------- */
function renderSetup() {
  $('#count').innerHTML = [2, 3, 4, 5, 6].map((n) => `<button class="${n === setupCount ? 'on' : ''}" data-n="${n}">${n}</button>`).join('');
  const prev = [...document.querySelectorAll('#names input')].map((i) => i.value);
  $('#names').innerHTML = Array.from({ length: setupCount }, (_, i) =>
    `<input maxlength="10" placeholder="Player ${i + 1}" value="${esc(prev[i] || '')}" autocomplete="off">`).join('');
}
$('#count').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  setupCount = +b.dataset.n; renderSetup();
});
const names = () => [...document.querySelectorAll('#names input')].map((i, n) => i.value.trim() || 'P' + (n + 1));
function freshSheet(online) { st = { players: names(), marks: {}, hl: {}, text: '', online: online || null }; localStorage.setItem(KEY, JSON.stringify(st)); showApp(); }

$('#startBtn').addEventListener('click', () => freshSheet(null));
async function joinOrCreate(action) {
  const name = $('#myName').value.trim();
  if (!name) { toast('Enter your name first'); return $('#myName').focus(); }
  try {
    const j = await api.call(null, action, { name, code: $('#code').value.trim().toUpperCase() });
    G = j.game;
    freshSheet({ code: j.code, pid: j.pid, token: j.token });
    setTab('game');
  } catch (e) { toast(e.message); }
}
$('#createBtn').addEventListener('click', () => joinOrCreate('create'));
$('#joinBtn').addEventListener('click', () => joinOrCreate('join'));
const qp = new URLSearchParams(location.search).get('join');
if (qp) $('#code').value = qp.toUpperCase().slice(0, 4);

/* ---------- sheet ---------- */
function showApp() {
  $('#setup').hidden = true; $('#app').hidden = false;
  $('#notesText').value = st.text || '';
  $('#gameTab').hidden = !st.online;
  renderSheet();
  if (st.online) { renderGame(); poll(); }
}
function sheetTable(s, ro) {
  const ps = s.players;
  let h = `<table class="sheet ${ro ? 'ro' : ''}"><thead><tr><th class="c0">Players</th>` +
    ps.map((p, i) => `<th ${ro ? '' : `data-rename="${i}"`}><i class="dot" style="background:${COLORS[i]}"></i><span>${esc(p)}</span></th>`).join('') + '</tr></thead><tbody>';
  [['Suspects', C.SUSPECTS], ['Weapons', C.WEAPONS], ['Rooms', C.ROOMS]].forEach(([title, list]) => {
    h += `<tr class="cat"><td colspan="${ps.length + 1}">${title}</td></tr>`;
    list.forEach((c) => {
      const hl = s.hl && s.hl[c.id];
      h += `<tr class="${hl ? 'sol' : ''}"><td class="name" ${ro ? '' : `data-hl="${c.id}"`}>${esc(c.name)}${hl ? ' ★' : ''}</td>`;
      ps.forEach((_, i) => {
        const v = ((s.marks || {})[c.id] || {})[i] || '';
        h += `<td class="cell ${v ? 'v-' + v : ''}" ${ro ? '' : `data-c="${c.id}" data-p="${i}"`}>${{ x: '✗', y: '✓', q: '?' }[v] || ''}</td>`;
      });
      h += '</tr>';
    });
  });
  return h + '</tbody></table>';
}
function renderSheet() { $('#sheetWrap').innerHTML = sheetTable(st, false); }
function setMark(c, p, v) {
  st.marks[c] = st.marks[c] || {};
  if (v) st.marks[c][p] = v; else delete st.marks[c][p];
  save(); renderSheet();
}

let lp = null, fired = false;
const wrap = $('#sheetWrap');
wrap.addEventListener('pointerdown', (e) => {
  const td = e.target.closest('td.cell'); if (!td) return;
  fired = false;
  lp = setTimeout(() => { fired = true; setMark(td.dataset.c, td.dataset.p, ''); try { navigator.vibrate && navigator.vibrate(40); } catch (_) {} }, 550);
});
['pointerup', 'pointerleave', 'pointercancel', 'scroll'].forEach((n) => wrap.addEventListener(n, () => clearTimeout(lp), true));
wrap.addEventListener('click', (e) => {
  const td = e.target.closest('td.cell');
  if (td) {
    if (fired) return;
    const cur = ((st.marks[td.dataset.c] || {})[td.dataset.p]) || '';
    const order = ['', 'x', 'y', 'q'];
    return setMark(td.dataset.c, td.dataset.p, order[(order.indexOf(cur) + 1) % 4]);
  }
  const nm = e.target.closest('[data-hl]');
  if (nm) { st.hl[nm.dataset.hl] = !st.hl[nm.dataset.hl]; save(); return renderSheet(); }
  const th = e.target.closest('[data-rename]');
  if (th) {
    const i = +th.dataset.rename, n = prompt('Player name', st.players[i]);
    if (n && n.trim()) { st.players[i] = n.trim().slice(0, 10); save(); renderSheet(); }
  }
});
wrap.addEventListener('contextmenu', (e) => e.preventDefault());
$('#notesText').addEventListener('input', (e) => { st.text = e.target.value; save(); });

/* ---------- Game tab (shared record) ---------- */
const fmtTime = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function renderGame() {
  const el = $('#pane-game');
  if (!st || !st.online || !G) return;
  const host = G.hostId === G.me, ended = G.status === 'ended';
  const mine = G.players.find((p) => p.id === G.me);
  let h = '';
  if (!ended) {
    h += `<div class="card"><p class="hint" style="margin:0">Game code — friends join with this</p><div class="code-big">${esc(G.code)}</div>
      <div class="row"><button class="btn" data-g="share">Share invite</button><button class="btn ghost" data-g="copy">Copy code</button></div></div>`;
  }
  if (ended) {
    const r = G.result, sol = r.solution;
    h += `<div class="card"><p class="winner">${r.winner ? '🏆 ' + esc(nameOf(r.winner)) + ' won!' : 'Game finished'}</p>
      ${sol ? `<p class="hint" style="margin:0 0 6px">The envelope held:</p><div class="chips">${[sol.suspect, sol.weapon, sol.room].filter(Boolean).map((c) => `<span class="chip">${esc(C.byId[c].name)}</span>`).join('')}</div>` : '<p class="hint" style="margin:0">No solution was recorded.</p>'}</div>`;
    h += '<h3 style="margin:14px 4px 8px">Everyone\'s sheets</h3>';
    G.players.forEach((p) => {
      const s = G.sheets[p.id];
      h += `<details class="sheetbox" ${p.id === G.me ? 'open' : ''}><summary>${esc(p.name)}${p.id === G.me ? ' (you)' : ''}${p.id === (r.winner || '') ? ' 🏆' : ''}${s ? '' : ' — no sheet saved'}</summary>${s ? `<div style="background:var(--paper);padding:6px;border-radius:10px;overflow-x:auto">${sheetTable(s, true)}</div>${s.text ? `<p class="hint">Notes: ${esc(s.text)}</p>` : ''}` : ''}</details>`;
    });
    h += '<button class="btn ghost" data-g="leave">Leave &amp; start a new sheet</button>';
  } else {
    h += `<div class="card"><h3>Players (${G.players.length}/6)</h3>` + G.players.map((p) =>
      `<div class="pl"><div class="nm"><b>${esc(p.name)}</b>${p.id === G.me ? '<span class="tag">you</span>' : ''}${p.id === G.hostId ? '<span class="tag">host</span>' : ''}<br><small>${p.saved ? 'sheet saved ' + fmtTime(p.savedAt) : 'no sheet saved yet'}</small></div>${p.saved ? '<span class="tag ok">✓ saved</span>' : ''}</div>`).join('') +
      `<button class="btn primary" data-g="save">Save my sheet now</button>
       <p class="hint">Your sheet also auto-saves a couple of seconds after each change. Other players can't see it until the host ends the game.</p></div>`;
    if (host) {
      const opts = (list) => '<option value="">— not recorded —</option>' + list.map((c) => `<option value="${c.id}" ${false}>${esc(c.name)}</option>`).join('');
      h += `<div class="card"><h3>Finish the game</h3>${endOpen ? `
        <label>Winner</label><select data-f="winner"><option value="">No winner</option>${G.players.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
        <label>Solution (optional)</label>
        <select data-f="suspect">${opts(C.SUSPECTS)}</select><select data-f="weapon">${opts(C.WEAPONS)}</select><select data-f="room">${opts(C.ROOMS)}</select>
        <p class="hint">Make sure everyone has saved their sheet first. Ending reveals all sheets to every player.</p>
        <button class="btn danger" data-g="end">End game &amp; reveal sheets</button><button class="btn ghost" data-g="cancelEnd">Cancel</button>` :
        '<p class="hint" style="margin-top:0">When someone wins, finish the game to let everyone see all the sheets.</p><button class="btn" data-g="openEnd">Finish game…</button>'}</div>`;
    }
    h += '<button class="btn ghost" data-g="leave">Leave online game (keep my sheet)</button>';
  }
  el.innerHTML = h;
  el.querySelectorAll('select[data-f]').forEach((s) => (s.value = endForm[s.dataset.f] || ''));
}
$('#pane-game').addEventListener('change', (e) => { const f = e.target.dataset.f; if (f) endForm[f] = e.target.value; });
$('#pane-game').addEventListener('click', async (e) => {
  const t = e.target.closest('[data-g]'); if (!t) return;
  switch (t.dataset.g) {
    case 'copy': try { await navigator.clipboard.writeText(G.code); toast('Code copied'); } catch (_) { toast('Code: ' + G.code); } return;
    case 'share': {
      const url = `${location.origin}/?join=${G.code}`;
      if (navigator.share) { try { await navigator.share({ title: 'Clue Detective Sheet', text: `Join my Clue game! Code: ${G.code}`, url }); } catch (_) {} }
      else { try { await navigator.clipboard.writeText(url); toast('Invite link copied'); } catch (_) { toast(url); } }
      return;
    }
    case 'save': await syncNow(); toast('Sheet saved'); return;
    case 'openEnd': endOpen = true; return renderGame();
    case 'cancelEnd': endOpen = false; return renderGame();
    case 'end':
      if (!confirm('End the game and reveal all sheets to everyone?')) return;
      try {
        await syncNow();
        const j = await api('end', { winner: endForm.winner || null, solution: { suspect: endForm.suspect, weapon: endForm.weapon, room: endForm.room } });
        G = j.game; endOpen = false; renderGame();
      } catch (err) { toast(err.message); }
      return;
    case 'leave':
      if (G.status !== 'ended' && !confirm('Leave the online game? Your sheet stays on this phone.')) return;
      if (G.status === 'ended') { resetAll(); return; }
      st.online = null; G = null; clearTimeout(pollTimer); localStorage.setItem(KEY, JSON.stringify(st));
      $('#gameTab').hidden = true; setTab('sheet');
  }
});

/* ---------- tabs, rules, reset ---------- */
function setTab(t) {
  document.querySelectorAll('#nav button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
  ['sheet', 'game', 'rules'].forEach((n) => ($('#pane-' + n).hidden = n !== t));
  $('main').scrollTop = 0;
}
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
function showRules(kind) {
  document.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x.dataset.r === kind));
  $('#rules').innerHTML = window.RULES.common + window.RULES[kind] + window.RULES.note;
}
document.querySelector('.seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showRules(b.dataset.r); });
function resetAll() {
  clearTimeout(pollTimer); clearTimeout(syncTimer);
  localStorage.removeItem(KEY); st = null; G = null; endOpen = false;
  $('#app').hidden = true; $('#setup').hidden = false; setTab('sheet'); renderSetup();
}
$('#resetBtn').addEventListener('click', () => {
  if (!confirm('Start a new game? This clears the current sheet' + (st && st.online ? ' and leaves the online game' : '') + '.')) return;
  resetAll();
});

// come back instantly after switching tabs / apps
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (st && st.online) syncNow(); } else poll(); });
window.addEventListener('beforeunload', (e) => { if (st && Object.keys(st.marks).length && !(G && G.status === 'ended')) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- boot ---------- */
showRules('multi');
if (st && st.players) showApp(); else renderSetup();
})();
