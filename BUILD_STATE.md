# Camera FX build (started 16 Dec 2026)

## Goal
1. Afterimage looks like the TouchDesigner neon trail tutorial; key 2 switches it and restarts the loop.
2. Hand figure: wire shape over the hand, fingers pick the shape, the other hand sizes, spins and tilts it.
3. A Windows desktop app that puts these effects on a camera every app can pick (Zoom, Meet, Discord, OBS), free.

## Stages
C1. done (06dbb2c, live 39/39)  Afterimage rebuilt; Alt+Shift+2 in the extension
C2. done (b0665ed, cab2154, live 48/48, extension 26/26)  Hand figure on the site and in the extension (1.1.0); zip fixed for Windows Explorer
C4. done (3338523, live)  Lag fix: both models in a background thread; page cost per frame 21 ms to 0.3 ms
C3. blocked  Desktop app (desktop/): Electron window reusing src/fx.ts, preview, keys, global shortcuts, Pro codes, "Install the camera" via the driver installer. Driver built by .github/workflows/softcam.yml (release softcam-v1.8.1-opi1). Not released: Smart App Control blocks it (see Blocked).

## Now
Waiting on JasMehr's choice for C3 (see Blocked).

## Blocked (camera build)
- C3 desktop app: this laptop has Windows Smart App Control on. It refused the freshly built softcam.dll ("An Application Control policy has blocked this file") and Electron's own unsigned helper DLLs (renderer, GPU and network processes crash at start). Any PC with Smart App Control on will do the same with an unsigned app. Ways forward: (a) a paid code signing service (monthly fee, his call); (b) free: run the effects in a signed browser window and send it into desktop calls through OBS Studio's free, signed virtual camera; (c) stay with the extension (web calls).
- Chrome Web Store listing needs JasMehr's one-time 5 USD developer account. Until then: load unpacked from the zip.

# Earlier: OnePieceIt redesign: Cinema glass (started 14 Dec 2026)

## Goal (JasMehr picked look C from E:/imp/scratch/watch-party/previews/preview.html?v=c)
1. No Jarvis orb anywhere (it belongs to Ascend only).
2. Real liquid glass: panels blur and bend what is behind them, bright edge highlights.
3. No accent colors: white and black only, red only for Leave/danger. Bright, not near-black.
4. Big screen: the movie fills the whole window, clear glass panels float on it.
5. While the movie plays, the bars and panels slide away; mouse move, tap or a key brings them back.
6. Resize freely (setting): drag the side panel width and the camera box.
7. Sign in with Google; a Pro code belongs to the first Google account that uses it (Firebase Auth + Firestore, free Spark plan). Replaces the device lock idea.
8. All suites pass locally and live.

## Stages
R1. done  Remove the orb
R2. done  Cinema glass theme (variables, glass, full-bleed movie, lobby)
R3. done  Auto-hide while playing
R4. done  Resize freely
R5. done, unverified live (needs Firebase)  Sign in with Google, one code per account (code built around src/firebase-config.ts; live only after JasMehr sets up Firebase)
R6. done (ab3fe1b, live 244/244)  Screenshots (desktop, phone), full regression, push, live pass, report

## Now
Finished. Only R5 going live waits on the Firebase setup in Blocked.

## Blocked
- Firebase project for sign-in (JasMehr): create project, enable Google sign-in, add domains onepieceit.vercel.app and jasmehrr.github.io, create Firestore, register a web app and paste its config into src/firebase-config.ts. Then publish firestore.rules (paste into the console Rules tab). Waits: R5 going live.
- YouTube search key (JasMehr): free YouTube Data API v3 key in Vercel env var YT_API_KEY, then redeploy. Steps in README "Turn on YouTube search". Waits: the YouTube tab of Find a movie (free films already work).

## Previous build
Stages 1 to 10 of the overnight build are done and live (git log up to 8e0ce3d). Test commands: see README Develop/Tests line.
