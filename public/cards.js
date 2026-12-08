/* Shared card data (browser + server). Sheet order; `seat` = turn order on the board. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CARDS = factory();
})(this, function () {
  const SUSPECTS = [
    { id: 'green',    name: 'Rev. Green',   short: 'Green',    color: '#2e8b57', seat: 3 },
    { id: 'mustard',  name: 'Col. Mustard', short: 'Mustard',  color: '#d4a017', seat: 1 },
    { id: 'peacock',  name: 'Mrs Peacock',  short: 'Peacock',  color: '#2f6db5', seat: 4 },
    { id: 'plum',     name: 'Prof. Plum',   short: 'Plum',     color: '#7d3c98', seat: 5 },
    { id: 'scarlett', name: 'Miss Scarlett', short: 'Scarlett', color: '#c0392b', seat: 0 },
    { id: 'white',    name: 'Mrs White',    short: 'White',    color: '#f4f4f4', seat: 2 },
  ].map(c => ({ ...c, type: 'suspect' }));
  const WEAPONS = [
    { id: 'spanner',     name: 'Spanner' },
    { id: 'candlestick', name: 'Candle Stick' },
    { id: 'revolver',    name: 'Revolver' },
    { id: 'pipe',        name: 'Lead Piping' },
    { id: 'dagger',      name: 'Dagger' },
    { id: 'rope',        name: 'Rope' },
  ].map(c => ({ ...c, type: 'weapon' }));
  const ROOMS = [
    { id: 'kitchen',      name: 'Kitchen' },
    { id: 'hall',         name: 'Hall' },
    { id: 'billiard',     name: 'Billiard Room' },
    { id: 'lounge',       name: 'Lounge' },
    { id: 'study',        name: 'Study' },
    { id: 'library',      name: 'Library' },
    { id: 'conservatory', name: 'Conservatory' },
    { id: 'dining',       name: 'Dining Room' },
    { id: 'ballroom',     name: 'Ballroom' },
  ].map(c => ({ ...c, type: 'room' }));
  const byId = {};
  [...SUSPECTS, ...WEAPONS, ...ROOMS].forEach(c => (byId[c.id] = c));
  return { SUSPECTS, WEAPONS, ROOMS, byId };
});
