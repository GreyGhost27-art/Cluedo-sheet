(() => {
'use strict';
const C = window.CARDS;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'clue.sheet.v2';
const COLORS = ['#c0392b', '#d4a017', '#2f6db5', '#2e8b57', '#7d3c98', '#888'];

// state: { players:[names], marks:{cardId:{idx:'x'|'y'|'q'}}, hl:{cardId:true}, text:'' }
let st = load();
let setupCount = 3;

function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (_) { return null; } }
function save() { localStorage.setItem(KEY, JSON.stringify(st)); }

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
$('#startBtn').addEventListener('click', () => {
  const players = [...document.querySelectorAll('#names input')].map((i, n) => i.value.trim() || 'P' + (n + 1));
  st = { players, marks: {}, hl: {}, text: '' };
  save(); showApp();
});

/* ---------- sheet ---------- */
function showApp() {
  $('#setup').hidden = true; $('#app').hidden = false;
  $('#notesText').value = st.text || '';
  renderSheet();
}
function renderSheet() {
  const ps = st.players;
  let h = '<table class="sheet"><thead><tr><th class="c0">Players</th>' +
    ps.map((p, i) => `<th data-rename="${i}"><i class="dot" style="background:${COLORS[i]}"></i><span>${esc(p)}</span></th>`).join('') + '</tr></thead><tbody>';
  [['Suspects', C.SUSPECTS], ['Weapons', C.WEAPONS], ['Rooms', C.ROOMS]].forEach(([title, list]) => {
    h += `<tr class="cat"><td colspan="${ps.length + 1}">${title}</td></tr>`;
    list.forEach((c) => {
      h += `<tr class="${st.hl[c.id] ? 'sol' : ''}"><td class="name" data-hl="${c.id}">${esc(c.name)}${st.hl[c.id] ? ' ★' : ''}</td>`;
      ps.forEach((_, i) => {
        const v = (st.marks[c.id] || {})[i] || '';
        h += `<td class="cell ${v ? 'v-' + v : ''}" data-c="${c.id}" data-p="${i}">${{ x: '✗', y: '✓', q: '?' }[v] || ''}</td>`;
      });
      h += '</tr>';
    });
  });
  $('#sheetWrap').innerHTML = h + '</tbody></table>';
}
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

/* ---------- tabs, rules, reset ---------- */
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#nav button').forEach((x) => x.classList.toggle('on', x === b));
  $('#pane-sheet').hidden = b.dataset.tab !== 'sheet';
  $('#pane-rules').hidden = b.dataset.tab !== 'rules';
  $('main').scrollTop = 0;
}));
function showRules(kind) {
  document.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x.dataset.r === kind));
  $('#rules').innerHTML = window.RULES.common + window.RULES[kind] + window.RULES.note;
}
document.querySelector('.seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showRules(b.dataset.r); });
$('#resetBtn').addEventListener('click', () => {
  if (!confirm('Start a new game? This clears the current sheet.')) return;
  localStorage.removeItem(KEY); st = null;
  $('#app').hidden = true; $('#setup').hidden = false; renderSetup();
});
window.addEventListener('beforeunload', (e) => { if (st && Object.keys(st.marks).length) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- boot ---------- */
showRules('multi');
if (st && st.players) showApp(); else renderSetup();
})();
