# Watch Party

Free browser watch party. The host adds a movie (a file or a link), everyone gets it sent ahead peer to peer so nobody buffers, the host controls play, pause and seek, and there is a video call and chat. No server, no upload, no account.

## Use it
1. Open the site, enter a name, click **Create a room**.
2. Click **Copy invite link** and send it.
3. Add a movie: **Pick a file**, or **Paste a link** (`localhost` / `127.0.0.1` links, or `https://` links with range support and CORS).
4. Press play. Everyone follows.

Switching devices: open the room on the other device, choose **Send from this device too** and pick the same file. It is recognised and keeps sending. If the host left, press **Become host**.

## Limits
- Host should use Chrome or Edge. MP4 (H.264 + AAC) plays everywhere; many MKV files do not.
- Each viewer needs free disk space about the size of the movie (browser storage).
- About 2 to 5 people (direct connections).
- Some strict networks block direct connections. Add a TURN relay in `.env` (see `DECISIONS.md`).

## Develop
```
npm install
npm run dev
npm run typecheck
npm run build
npm run preview          # then, in another terminal:
node tests/e2e.mjs http://localhost:4173/ path/to/test.mp4 file   # or: link
```
