# Clue Detective Sheet

A phone-friendly **detective sheet** for Clue (Cluedo), 2–6 players: tap squares to mark ✗ / ✓ / ?, keep notes, and read the rules for 2-player and 3–6-player games. Your sheet is saved on the device, so closing the app or switching tabs never clears it.

## Record a game with friends (optional)
- One player taps **Create online game** and shares the 4-letter code; the others **Join**.
- Everyone fills in their own private sheet (it auto-saves).
- When the game is over the host taps **Finish game**, picks the winner (and optionally the solution), and **every player can then see everyone's sheets**. Sheets stay hidden until then.
- Playing without the online option needs no server at all.

## Deploy (Vercel)
1. Push to GitHub and import the repo (`public/` is served as the site, `api/game.js` is the serverless function).
2. For the online record, add **Storage → Marketplace → Upstash Redis** to the project and redeploy (adds `KV_REST_API_URL` / `KV_REST_API_TOKEN`).

## Run locally
```powershell
node dev-server.js   # http://localhost:3000, in-memory storage
```
