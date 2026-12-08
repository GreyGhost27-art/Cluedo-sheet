/* Rules text, shown in the Rules tab. */
window.RULES = {
  common: `
    <div class="card"><h3>The goal</h3>
      <p>Work out the <b>suspect, weapon and room</b> hidden in the envelope. Be the first to make the correct <b>accusation</b>.</p>
      <p>The deck has 21 cards: <b>6 suspects</b>, <b>6 weapons</b> and <b>9 rooms</b>.</p></div>`,

  multi: `
    <div class="card"><h3>Setup (3–6 players)</h3><ol>
      <li>Separate the cards into suspects, weapons and rooms. Shuffle each pile.</li>
      <li>Without looking, put <b>one of each</b> into the envelope. That is the solution.</li>
      <li>Shuffle the other <b>18 cards</b> together and deal them all out, clockwise. If they don't divide evenly, some players get one extra card:
        <ul><li>3 players: 6 each</li><li>4 players: 5, 5, 4, 4</li><li>5 players: 4, 4, 4, 3, 3</li><li>6 players: 3 each</li></ul></li>
      <li>Everyone takes a detective sheet. Mark the cards in your own hand — you know they aren't the solution.</li>
      <li>Put each character's token on its start space. <b>Miss Scarlett goes first</b>; play passes clockwise. Only characters that are being played take turns.</li>
    </ol></div>
    <div class="card"><h3>On your turn</h3><ol>
      <li><b>Roll &amp; move.</b> Move that many spaces (no diagonals, no re-using a space in the same turn, and you can't pass through another token). Enter a room through a doorway; the count ends there. You may skip the roll and use a <b>secret passage</b> in a corner room instead.</li>
      <li><b>Suggest.</b> When you are in a room you may suggest: <i>"I suggest it was [suspect] with the [weapon] in the [this room]."</i> You can only name the room you are standing in. Move the named suspect's token and the weapon into that room.</li>
      <li><b>Others try to disprove.</b> Starting with the player on your left and going clockwise, the first player holding <b>any</b> of the three cards must <b>secretly show you one</b> of them (their choice if they hold several). Only you see it; everyone else only knows that a card was shown. Players who cannot disprove say so, and the question moves on. If nobody can, you have learned something big.</li>
      <li><b>Accuse (optional).</b> On your turn, once you're sure, name a suspect, weapon and room — <b>any room, not only yours</b>. Secretly look in the envelope. If you're right, show everyone and win. If you're wrong, put the cards back without showing anyone: you're <b>out of the game</b>.</li>
    </ol></div>
    <div class="card"><h3>Good to know</h3><ul>
      <li>One suggestion per turn. If you were moved into a room by another player's suggestion, you may suggest from there without moving first.</li>
      <li>An eliminated player stays on the board as a blocker and <b>must still show cards</b> to disprove suggestions. Their token can still be moved by suggestions.</li>
      <li>If everyone else is eliminated, the last detective left wins.</li>
      <li>Naming cards from your own hand in a suggestion is allowed — it's a good bluff.</li>
    </ul></div>
    <div class="card"><h3>Using this sheet (3–6 players)</h3><ul>
      <li>One column per opponent. Mark ✓ when you know they hold a card and ✗ when you know they don't.</li>
      <li>When someone shows <i>you</i> a card, put ✓ in their column.</li>
      <li>When a player <i>can't</i> disprove, put ✗ for them on all three suggested cards.</li>
      <li>When you see a card shown to someone else, put ? on the three suggested cards in the shower's column.</li>
    </ul></div>`,

  two: `
    <div class="card"><h3>2-player variant</h3>
      <p>Play follows the standard rules (see 3–6 players) with the changes below. With only two detectives, one opponent answers every suggestion, so the game is faster and more puzzle-like.</p></div>
    <div class="card"><h3>What changes</h3><ol>
      <li><b>Setup.</b> Prepare the envelope and deal as normal. Hasbro's two-player variant then shuffles the leftover cards and places <b>four face down in four rooms</b>, so extra cards stay hidden until found — <b>check the exact step in your printed game guide</b>, as editions differ.</li>
      <li><b>The other player always answers.</b> If you suggest and your opponent holds any of the three cards, they <b>must</b> show you one. If they hold none, they say so — and you know none of those cards is in their hand.</li>
      <li><b>Everything else is the same:</b> roll and move, secret passages, one suggestion per turn, accuse on your turn with the envelope check. A wrong accusation means you lose, so your opponent wins.</li>
    </ol></div>
    <div class="card"><h3>Using this sheet (2 players)</h3><ul>
      <li>You have <b>one opponent column</b>. Every card is in your hand, your opponent's hand, or the envelope (or a face-down room card if you use that setup).</li>
      <li>Cards in your hand: ✗ in the opponent's column. Cards they show you: ✓.</li>
      <li>If they cannot disprove a suggestion, ✗ all three cards for them — each is either in your hand or the envelope. If you hold none of them, you've found the solution cards!</li>
      <li>Anything that is ✗ for the opponent <i>and</i> not in your hand is a prime solution suspect.</li>
    </ul></div>`,

  note: `<p class="hint">Summary of the classic rules, written for quick reference. The printed guide in your box is the final word.</p>`
};
