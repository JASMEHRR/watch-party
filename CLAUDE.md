# OnePieceIt (watch-party)

Free peer to peer watch party: synced movies, video call, chat, games. Plain TypeScript + Vite, no UI framework. Live at https://onepieceit.vercel.app

## Map
- `src/main.ts` (about 11,000 lines) is the room page. Never read it whole: search for the function, then read around it.
- `src/party.ts` connections and shared state, `src/transfer.ts` and `src/sources.ts` sending the movie, `src/pro.ts` Pro codes, `src/account.ts` sign-in, `src/fx.ts` effects.
- Games: `src/<game>.ts`, rules in `<game>-engine.ts`, drawing in `<game>-draw.ts`. Most have their own `<game>.html`.
- `extension/` browser extension, `desktop/` Electron app, `public/sw.js` serves the half-downloaded movie, `api/` Vercel functions.

## Commands
- `npm run dev`, `npm run typecheck`, `npm run build`
- Tests are separate browser scripts, there is no `npm test`. Run `npm run build && npm run preview`, then only the one that fits: `node tests/<name>.mjs` (shared code in `tests/helpers.mjs`).

## Gotchas
- A push to `main` goes live on both Vercel (about 40 seconds) and the GitHub Pages copy. Pushing another branch only makes a Vercel preview. `firestore.rules` deploy separately.
- `private/` holds real Pro codes. Never commit, print or copy them.
- People in a room can be on different versions: keep old message shapes working.

## Read only when the task needs it
`DECISIONS.md` (search it by feature name), `BUILD_LIST.md` (what was asked and its status).

## Working rules
1. Think first: if a request has two readings, pick the likely one, say which in a line, carry on. Do not stop to ask.
2. Simplest change that works. No extra layers, options or files nobody asked for.
3. Touch only what the task needs. Report other problems, do not fix them in passing.
4. Name the check before coding, then run it until it passes. Say plainly what was not checked.
5. Search first, then read only the lines you need.
