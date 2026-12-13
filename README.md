# OnePieceIt (free watch party)

Live: https://onepieceit.vercel.app (also https://jasmehrr.github.io/watch-party/)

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

## Pro codes (no payments on the site)
Free rooms fit 4 people. Pro (12 people, links, screen share, pop out, more layouts and reactions, HD camera, auto leave, ducking) is unlocked with a code, and one person's code covers the whole room.

- Make codes: double-click `Make Pro codes.bat`, or run `node tools/pro-codes.mjs new 3 --days 30 --note "for Aman"` (`--lifetime` for codes that never run out, `--until 2027-01-31` for a fixed end).
- Each code prints with a ready link like `https://onepieceit.vercel.app/#pro=OPI-XXXX-XXXX-XXXX`. Send either.
- The codes are saved only in `private/pro-codes.csv` on this computer (git ignores it). The site gets hashes of them in `public/pro-codes.json`; the tool commits and pushes that file for you.
- `node tools/pro-codes.mjs list` shows your codes. `node tools/pro-codes.mjs revoke OPI-XXXX-XXXX-XXXX` takes one back.
- It is a friendly lock: someone who edits the site's code in their own browser can get around it.

## OnePieceIt features
- Pick a file, paste a local link (sent ahead peer to peer), or paste a YouTube or web video link (everyone streams it directly, in sync).
- Layouts: Big screen (default, small fading chat on the movie), Movie and side panel, Cameras below, Side by side.
- Captain tools on each crew tile: Give control, Make captain, Mute, Remove.
- Settings: lower the movie while someone talks; delete the movie from this device when it ends.
- Tests: `node tests/e2e.mjs <site> <video> file`, `node tests/features.mjs <site> <video>`, `node tests/resume.mjs <site> <video>`, `node tests/pro.mjs <site>` (needs the test code: `node tools/pro-codes.mjs new 1 --lifetime --note test --no-push`, then publish the list).
