# Clue Detective Sheet

Multiplayer, mobile-first detective sheet for Clue (Cluedo), 2–6 players. Use it next to the physical board: the app deals the cards, runs turns, handles suggestions and accusations, and fills in your sheet automatically.

## Run locally (no setup)
```powershell
node dev-server.js     # http://localhost:3000, in-memory storage
```

## Deploy to Vercel
1. Push this folder to GitHub (or run `npx vercel` in this folder).
2. In the Vercel project: **Storage → Marketplace → Upstash Redis → Create/Connect**. This adds the `KV_REST_API_URL` and `KV_REST_API_TOKEN` env vars.
3. Redeploy. Open the URL on your phone and tap *Share → Add to Home Screen* for an app-like feel.

No build step and no npm dependencies. Static files are in `public/`, the API is `api/game.js`, and the game rules are in `lib/game.js`.

## How it works
- **Rooms:** one player creates a game and gets a 4-letter code; the others join by code or invite link.
- **Persistence:** your seat is saved in `localStorage`, and the page re-syncs on focus or tab switch. Closing the browser or switching tabs doesn't lose your place. Your sheet marks and notes are also saved to the server, so they survive on another device if you rejoin with the same name.
- **Hidden info:** hands and the envelope live only on the server. You receive your own hand and the card someone shows you, nothing else.
- **Rules enforced by the server:**
  - Turn order follows the board (Scarlett, Mustard, White, Green, Peacock, Plum).
  - One suggestion per turn.
  - Disproving goes clockwise, and the first player holding a matching card must show one.
  - A wrong accusation eliminates the player, who still shows cards.
  - Last player standing wins.
- **Auto-sheet:** your hand, cards shown to you, "couldn't disprove" passes, hand-size counts and category elimination are all deduced for you. ★ marks cards that are probably in the envelope.
- **Sync:** polling every ~2 s, which is fine on Upstash's free tier for casual play.
