# OnePieceIt overnight build (started 14 Dec 2026, night)

## Goal
Finish line, all checkable on https://onepieceit.vercel.app after the last push:
1. Camera off really releases the camera (light goes off); on again works for everyone.
2. Pop out on tab switch works (movie, YouTube and the call), with a clear hint when Chrome blocks it.
3. Whole UI revamped in the Ascend look (dark liquid glass, cyan accent, Plus Jakarta Sans + JetBrains Mono labels, pill buttons, lucide icons, no green, explicit motion toggle).
4. Pro tier unlocked by codes JasMehr generates (no payments on the site). Many features locked. Anyone's Pro covers the whole room.
5. Sleep timer (eyes closed for N minutes, leaves the call) and privacy guard (second face, camera off and screen blurred). Local only, Pro.
6. Captain can lock everyone's layout, auto switch layout when the movie starts; mute one person just for me; captain mute everyone.
7. Extra features for a great watch party (see stages 7 to 9).
8. All test suites pass locally and on the live site.

## Stages
1. done  Camera off releases the camera (tests/camera.mjs 9/9)
2. done  Pop out fix (tests/popout.mjs 7/7; Chrome trigger itself unverified, automation cannot hide a tab)
3. done  UI revamp, Ascend liquid glass (features 31/31, e2e 38/38, camera 9/9, popout 7/7, resume 3/3)
4. done, not pushed  Pro codes and locks (tools/pro-codes.mjs, Make Pro codes.bat, private/pro-codes.csv)
5. todo  Sleep timer and privacy guard (MediaPipe face landmarker, lazy loaded)
6. todo  Captain layout lock, switch on play, per person mute, mute all
7. todo  Extras A: keyboard shortcuts + cheat sheet, push to talk, QR invite, recent rooms
8. todo  Extras B: ready check + 3 2 1 countdown, moments + reaction timeline
9. todo  Extras C: ambient glow + accent themes, up next queue, knock to join, subtitle offset
10. todo Final: security review, full live test pass, README, report

## Now
Stage 4 committed locally, NOT pushed yet. Passed: tests/pro.mjs 30/30, camera 9/9, popout 7/7, tests/watchers.mjs 12/12. Old tests now give people the test code (givePro in helpers.mjs).
Resume here: 1) read E:/imp/scratch/watch-party/regress4.txt (features, e2e, resume rerun); if anything fails, rerun that suite with the video (node tests/<name>.mjs http://localhost:4173/ E:/imp/scratch/watch-party/test.mp4, e2e also needs "file") and fix. 2) npm run build, start the preview again if it is gone, run node E:/imp/scratch/watch-party/shots-pro.mjs and look at shots/pro-*.png (desktop + phone top bar with the new Pro button). 3) push, wait for Vercel, run tests/pro.mjs and tests/camera.mjs on https://onepieceit.vercel.app/. 4) mark stage 4 done.
Stage 5 started: src/watchers.ts (SleepWatch, GuardWatch rules) + tests/watchers.mjs. Next: npm i @mediapipe/tasks-vision, src/facewatch.ts (FaceLandmarker VIDEO mode, 4 looks a second, wasm via ?url imports, model from Google's model storage at first use), settings under Camera (sleep select Off/2/3/5/10/15/30 min, privacy guard switch, both Pro), shield overlay (camera and mic off, screen blurred, sound muted, "Show the screen"), sleep countdown with "I'm awake".

## Blocked
Nothing yet.

## How to run and test
- Build: `npm run build` (typecheck: `npm run typecheck`)
- Local server: `node node_modules/vite/bin/vite.js preview --port 4173 --strictPort` (Bash, background)
- Tests (Chrome headless via playwright-core):
  - `node tests/features.mjs <url> E:/imp/scratch/watch-party/test.mp4`
  - `node tests/e2e.mjs <url> E:/imp/scratch/watch-party/test.mp4 file`
  - `node tests/resume.mjs <url> E:/imp/scratch/watch-party/test.mp4`
  - `node tests/blackscreen.mjs <url> E:/imp/scratch/watch-party/test.mp4`
- Deploy: push to main. Vercel and GitHub Pages both build by themselves. Check Vercel with `npx vercel ls onepieceit` in the terminal panel (run_in_terminal), not the Bash tool (its login is invisible there).
- Known flake: the ducking check sometimes fails when the fake mic audio never reaches the other side (remote track muted). Rerun.
