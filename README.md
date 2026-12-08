# Clue Detective Sheet

A phone-friendly **empty detective sheet** for Clue (Cluedo): pick 2–6 players, tap squares to mark ✗ / ✓ / ?, and keep notes. Everything is saved on your device, so closing the app or switching tabs never clears it. The **Rules** tab has separate rules for 2-player and 3–6-player games.

No server, no database, no build step: deploy `public/` as a static site.

## Deploy (Vercel)
Push to GitHub and import the repo — Vercel serves `public/` (see `vercel.json`). Any Upstash/Redis storage you added is no longer needed.

## Run locally
```powershell
npx serve public
```
