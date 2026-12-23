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
Free rooms fit 6 people. Pro (12 people, links, screen share, pop out, more layouts and reactions, HD camera, auto leave, ducking, privacy guard and sleep timer, layout lock and switch on play, ready check with 3 2 1, reaction timeline, ambient light, Up next) is unlocked with a code, and one person's code covers the whole room.

- Make codes: double-click `Make Pro codes.bat`, or run `node tools/pro-codes.mjs new 3 --days 30 --note "for Aman"` (`--lifetime` for codes that never run out, `--until 2027-01-31` for a fixed end).
- Each code prints with a ready link like `https://onepieceit.vercel.app/#pro=OPI-XXXX-XXXX-XXXX`. Send either.
- The codes are saved only in `private/pro-codes.csv` on this computer (git ignores it). The site gets hashes of them in `public/pro-codes.json`; the tool commits and pushes that file for you.
- `node tools/pro-codes.mjs list` shows your codes. `node tools/pro-codes.mjs revoke OPI-XXXX-XXXX-XXXX` takes one back.
- One code, one Google account: once sign-in is set up (below), a code belongs to the first Google account that unlocks it, and works on that person's devices only. Someone else gets "This code already belongs to another Google account." To free a code, delete its document in the Firestore `claims` collection.
- It is a friendly lock: someone who edits the site's code in their own browser can get around it.
- Give Pro from the site (your own Google account only): sign in on the site, open Pro, and under Give Pro pick how long, then Make a Pro link. Send the link or the PRO- code; the first Google account to open it gets Pro on every device. In a call, People, Give Pro next to someone sends it straight to them. Your gifts lists who claimed each one, and Take back ends it. Your own account is always Pro. Gifts live in the Firestore `gifts` collection, named by a hash of the code; the rules let only your account make, list or delete them.

## Turning on Google sign-in (one time, free Spark plan)
1. https://console.firebase.google.com: Add project, name it `onepieceit` (Google Analytics off).
2. Build > Authentication > Get started > Google > Enable, pick your support email, Save. Then Settings > Authorized domains: add `onepieceit.vercel.app` and `jasmehrr.github.io`.
3. Build > Firestore Database > Create database, location `asia-south1`, production mode. Open the Rules tab, paste the whole of `firestore.rules` from this repo, Publish.
4. Project settings > Your apps > Web (`</>`), register `onepieceit`, copy the four values (apiKey, authDomain, projectId, appId) into `src/firebase-config.ts`, then commit and push. These values are public by design; the rules protect the data.
Until step 4, sign-in stays hidden and codes work on any device as before.

## OnePieceIt Camera FX (browser extension)
The camera effects as a Chrome, Edge or Brave extension for Google Meet, Microsoft Teams, Zoom in the browser,
Discord, Whereby and Jitsi. Source in extension/, install page at /extension.html.
- Build: `node extension/build.mjs` makes extension/build (load it with Load unpacked) and
  extension/release/onepieceit-camera-fx.zip. Models download once into E:/cache/opi-models.
- Test: `node extension/build.mjs --test` then `node tests/extension.mjs` (Chrome, a strict-CSP call page, fake camera).
- Release: `gh release create camera-fx-vX.Y.Z extension/release/onepieceit-camera-fx.zip` (bump VERSION in
  extension/build.mjs first). The site's download button always takes the newest release.
- Pro: the same codes as the site (public/pro-codes.json), checked in the popup.
- Chrome Web Store: needs a one-time 5 USD developer account; then upload the zip.

## OnePieceIt Camera desktop app (Windows, this laptop)

Start it with `desktop/Start OnePieceIt Camera.vbs` (double-click, or pin it). Everything runs on this computer.

On a Mac (effects and the Zoom camera through OBS only): install Node.js LTS, clone this repo, then double-click `desktop/Start on Mac.command` (first start installs what it needs).

- **Hand control** (Ctrl + Alt + H): the cursor follows your knuckles; quick pinch clicks, pinch and hold drags, thumb to middle finger right-clicks, two fingers up scrolls, a held fist pauses, a held thumbs-up opens JARVIS.
- **Workspaces**: arrange your windows, type a name, "Save what is open". Open puts every window back and opens its links and folders.
- **What am I holding**: names everyday things you hold up (80 kinds); "Ask JARVIS about it" sends it to JARVIS.
- **JARVIS**: after JARVIS restarts it can open or save workspaces, switch hand control and camera effects, and say what you are holding ("JARVIS, open my study workspace"). The two apps talk over a private link on this computer only (`desktop/bridge-link.cjs`).
- **Zoom camera (through OBS)**: if Windows blocks the OnePieceIt Camera driver, install OBS (free, obsproject.com) and press "Start the Zoom camera". The app sets OBS up and starts its virtual camera; in Zoom pick "OBS Virtual Camera". JARVIS: "turn on my Zoom camera".
- **Pinch Shot**: the slingshot game, also at https://onepieceit.vercel.app/play.html (works on Mac too).
- Tests: `node tests/desktop-control.mjs`, `desktop-workspaces.mjs`, `desktop-bridge.mjs`, `desktop-holding.mjs` (build `desktop/` first); `node tests/sling.mjs <site>`.

## OnePieceIt features
- **Games** (start card footer, or More on the call bar): every game plays inside the site in one panel. In a room they play against the people there: **Eight Ball** (pool: invite the room, the first to join plays you, others can watch; or play the computer, or two players on one screen) and **Pinch Shot** (slingshot, 8 levels; race the room on the same tower with a live score board, standings after each level). Invites show as a toast with Join. Tests: `node tests/pool-engine.mjs`, `tests/pool.mjs`, `tests/pool-room.mjs`, `tests/sling-room.mjs`, `tests/games.mjs`.
- **Creatures** (start card footer, or More on the call bar): seven ASCII animals full screen. Drawn in fine characters, each animal in a colour of its own (or all one colour, or natural). Pick one or all seven; run across, swim around, or a koi school crossing on a diagonal; how many; see-through over the site or dark water. Your pointer is food they swim after (Follow cursor turns that off), the page under them keeps working, Esc closes. The same creatures are the **screensaver**: after 3 idle minutes they cross the page (never during a movie or a call with others; Settings, Look, Screensaver). Test: `node tests/saver.mjs`.
- **Send to TV**: on the TV open `onepieceit.vercel.app/tv.html` (or OnePieceIt in Glass Home on a Fire TV); in your room press More, Send to TV and type the code it shows. The TV joins by itself and shows only the movie. Remote: OK or Play/Pause plays and pauses, left and right skip 10 seconds, rewind and fast forward 30, up shows the bar, Back twice leaves. Test: `node tests/tv.mjs <site> <video>`.
- **Fog mirror** (Effects panel, On your camera, free): your camera turns into a steamed-up mirror for everyone in the call. Breathe on your mic and it fogs from your mouth outward; voices, hums and beeps do not count. Pinch thumb and first finger (or drag the mouse) to write through it; it slowly clears by itself; Wipe clean clears it at once. Also on its own at fog.html. Tests: `tests/fog.mjs`, `tests/fog-fx.mjs`.
- **Vanish switch**: the top of the effects menu turns vanishing off entirely (button, G key and hand signs), remembered on this device.
- Pick a file, paste a local link (sent ahead peer to peer), or paste a YouTube or web video link (everyone streams it directly, in sync).
- Look: Cinema glass. On Big screen the movie fills the window and the bars float on it as clear glass; while the movie plays they slide away after 3 seconds and come back on any mouse move, tap or key. The call bar does the same in every layout (setting: Hide controls when idle).
- Themes (start page or settings): Grand voyage, Treasure map, Night at sea. Original art drawn in CSS and SVG.
- One bar: the call bar holds full screen and a Movie button that opens every movie option.
- Resize freely (settings, on by default): drag the side panel's edge and the camera box's corner to any size.
- Layouts: Big screen (default, small fading chat on the movie), Movie and side panel, Side by side, Cameras only.
- Captain tools on each crew tile: Give control, Make captain, Lower hand, Mute mic, Remove. Everyone gets Mute for me on other people's tiles (only you stop hearing them).
- Captain settings (Pro): Everyone sees my layout locks everyone's layout menu to the captain's. Mute everyone sits at the top of the crew list.
- When the movie starts (Pro, in settings): switch your layout the first time each movie plays, for example from Cameras only to Big screen.
- Behind you (free, in Effects): blur your room or put a picture there. The plain room is never sent, not even for a moment.
- Brighten me in the dark (free, in Effects and Settings): lifts a dark camera picture only as much as it needs.
- Volume for each person (free, in People): how loud each one is for you alone. Kept on this device. Not on iPhones and iPads, which ignore a page's volume.
- Vote (free, in More): ask the room what to watch, with 2 to 4 choices. Whoever started it, or the captain, ends it.
- Show me around (in More): a short walkthrough of the room, which opens by itself the first time you start one.
- Settings: lower the movie while someone talks; delete the movie from this device when it ends.
- Privacy guard (Pro): if a second face shows up behind you for about a second, your camera and mic turn off, the sound stops and the screen blurs until you press Show the screen.
- Sleep timer (Pro): if your eyes stay closed for the minutes you pick (2 to 30), a 60 second countdown starts, then you leave the room. Opening your eyes or "I'm awake" stops it.
- Keyboard: K or Space play and pause, arrows skip 10 seconds, M mic, V camera, H hand, hold T to talk while muted, 1 to 8 reactions, F full screen, P pop out, L next layout, ? shows the list.
- Ready check (Pro): the captain asks, everyone taps I'm ready, then a big 3 2 1 on every screen and the movie starts.
- Caption timing: when captions come early or late, pick Captions 1 s later (or earlier) next to the caption size. It moves them for everyone.
- Up next (Pro): the captain lines up YouTube or video links. When the movie ends, the next one starts for everyone after 5 seconds, or press Play now.
- Ambient light (Pro): the movie's colors glow softly around it. On by default with Pro, off in Settings. Not for YouTube, whose frames can't be read.
- Moments: press B or Mark moment in the reactions menu. Everyone's moments show as dots under the movie; click one to jump a few seconds before it.
- Reaction timeline (Pro): bars over the timeline show where the crew reacted the most.
- Invite opens a sheet with the link (copied for you), a QR code to join from a phone, and Share where the browser has it.
- The start page lists rooms you were in lately, with who was there and the movie, so you can jump back in. Kept on your device only.
- Both run Google's MediaPipe face landmarker in the browser on your own camera picture. Nothing is recorded or sent. The model loads only when you turn one of them on.
- Tests: `node tests/e2e.mjs <site> <video> file`, `node tests/features.mjs <site> <video>`, `node tests/resume.mjs <site> <video>`, `node tests/pro.mjs <site>`, `node tests/face.mjs <site>`, `node tests/captain.mjs <site> <video>`, `node tests/extras.mjs <site> <video>`, `node tests/moments.mjs <site> <video>`, `node tests/polish.mjs <site> <video>` (needs the test code: `node tools/pro-codes.mjs new 1 --lifetime --note test --no-push`, then publish the list).

## Turn on YouTube search (free, about 5 minutes)

The "Find a movie" panel searches free films with no setup. YouTube search needs a free YouTube key, kept on Vercel so it never appears in the page.

1. Open https://console.cloud.google.com, create a project (any name). No billing account is needed.
2. APIs and Services, Library: search "YouTube Data API v3" and press Enable.
3. APIs and Services, Credentials: Create credentials, API key. Edit it and under API restrictions pick only "YouTube Data API v3". Save.
4. Vercel dashboard, the onepieceit project, Settings, Environment Variables: add `YT_API_KEY` with that key, for Production. Then Deployments, the latest one, Redeploy.

The free quota is 10,000 units a day; one search costs 100, so about 100 new searches a day. Repeated searches are cached for a day. When the quota runs out the panel says so and people can still paste links.
