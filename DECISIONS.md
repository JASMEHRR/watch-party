# Decisions

- Peer to peer instead of cloud storage: zero cost, no file size limit, no card. Undo: add an R2 upload path that sets a link source.
- Trystero (Nostr strategy) for matchmaking: free public relays, no account or server to run. Undo: swap the import in `src/party.ts` for another Trystero strategy (Firebase, Supabase, MQTT).
- Movie is sent ahead in 1 MB pieces over WebRTC data channels and saved in OPFS through a sync access handle in a worker, so huge files write in place. Undo: change `CHUNK_SIZE` in `src/sources.ts`.
- A service worker (`public/sw.js`) serves the partly downloaded movie to the video element with range support, so playback starts before the download ends.
- Movie identity is a SHA-256 of size plus three 256 KB samples. Same movie from a file or a link, on any device, gets the same id, which is what makes device switching work.
- Every viewer also shares the pieces it has (torrent style), so the host's upload is not the only source.
- Room link carries the room id in the URL hash; the id doubles as the signaling password, so relays cannot read connection details.
- No TURN relay by default (free tiers have caps). Set `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` in `.env` to add one.
- Shared state (host, movie, playback) is last writer wins with no validation; the UI only lets the host change movie and playback. Fine for friends, not for strangers.
- Video call is a full mesh: good for about 2 to 5 people.
- Relay (TURN) is optional: set the VITE_TURN_CREDENTIALS_URL GitHub secret (Metered Open Relay credentials URL). Without it, pairs whose Wi-Fi blocks direct links cannot see each other's camera or chat. Undo: delete the secret.
- Identity is persisted per browser ('local'), so a reloading host stays host. Two tabs of one browser count as the same person.
- Saved movies are kept 6 hours after last use in any room, then deleted on the next visit; Leave deletes immediately.
- Renamed to OnePieceIt (pirate theme: night sea, straw gold, sash red; host is "captain"). Original art only (a puzzle-piece logo), no anime characters or logos.
- Public https links and YouTube play straight from the web for everyone (in sync), not peer to peer: no load on the captain's upload. Local links (localhost, LAN) are still sent ahead peer to peer. Undo: route everything through LinkSource in addLink().
- YouTube uses the official IFrame API behind a MediaLike wrapper (src/youtube.ts). YouTube only has fixed speeds, so drift is fixed by seeking, not by small speed changes.
- Removing someone is a shared "removed" list; their browser leaves by itself and is refused on rejoin (same browser identity). It relies on honest clients; fine for friends, not a security boundary.
- Captain mute sends a request; the person's own browser turns the mic off and they can turn it back on (like Google Meet).
- Movie volume drops to 30% while someone else talks (Web Audio level meter, 0.7 s hold). Toggle in Settings.
- Default layout is Big screen with the small fading chat on the movie. Other layouts: Movie and side panel, Cameras below, Side by side.
- Delete when the movie ends is on by default (per device). Watch again re-downloads.
- Also deployed to Vercel as project onepieceit (https://onepieceit.vercel.app), static upload of dist. Not git-linked: redeploy with `npm run build; npx vercel deploy dist --prod --yes --project onepieceit` from a logged-in terminal.
- Cameras only layout (meet): hides the movie, big camera grid plus chat, like a call. Screen sharing sends a second stream tagged kind 'screen'; it shows big in the crew panel and in the camera box on the movie.
- Vercel builds from GitHub on every push (vercel.json: npm ci, npm run build, dist). GitHub Pages keeps deploying too.
- Hand raise lives in each person's profile (hand: timestamp or null), so a late joiner sees raised hands too. The captain can lower one with host-cmd 'lower-hand'.
- Reactions are a fire-and-forget message action limited to 8 fixed emojis (others are ignored), 300 ms apart per sender. They float over the movie, or over the page in Cameras only.
- Auto leave is a per-device setting (Never, 30 min to 3 h, or when the movie ends) with a 60 s warning and a Stay button. Leaving goes through the normal Leave path, so the movie is deleted too.
- Pop out on tab switch uses Chrome's automatic picture-in-picture (mediaSession 'enterpictureinpicture'). Browsers block opening a pop-out without a click, so this is the only way; it does nothing where unsupported. On by default, switch in Settings.
- Your sites: bookmarks are kept in this browser only (localStorage, max 24). A video or YouTube link plays on click; any other site opens in a new tab to find a link. Built-in icons: YouTube and the Internet Archive feature films collection (free, legal).
- Camera off now stops the camera track and sends a blank 1 fps canvas picture in its place (room.replaceTrack), so the camera light goes off; on opens a new camera track. Joining with the camera off never opens it. Undo: revert setCamera in src/main.ts.
- Pop-out: a Pop out button next to the call controls. With no movie it pops out the call (everyone's camera, a shared screen on top). YouTube now pops out too: inside the pop-out window YouTube refuses to play (error 153, the window has no web address), so the player is rebuilt inside public/yt-host.html, a tiny page from this site, carrying over the time and play state.
- Auto pop-out: the media session handler no longer gives up for YouTube or for a call with no movie. If Chrome does not call it, a one-time tip says why (needs mic or camera on, or "Automatic picture-in-picture" allowed in site settings). Chrome's own trigger can't be tested by automation (Playwright can't hide a tab), so that part is unverified.
- Look (stage 3): rebuilt in the Ascend style. Plus Jakarta Sans and JetBrains Mono are bundled with the site (fontsource), so no font requests go to Google. Icons are lucide, drawn by CSS from data-icon so code that changes a button's text keeps its icon. Call controls moved to a bottom dock (mic, camera, screen, pop out, hand, reactions, leave). Undo: git revert the stage 3 commit.
- No backdrop blur on panels: with blur under them, Chrome let the movie bar show through the open Settings menu, and blur over a drifting background costs GPU time during movies. Panels keep the glass gradient, border and highlights; menus and toasts are solid.
- Calm motion: a Settings switch. It starts on only when the computer asks for less motion, and calm still moves slowly (nothing is frozen). The switch wins once used.
- Small crew tiles (side panel, phones) shrink their buttons and turn "Hide video" into an eye icon, so nothing overlaps.
- Pro (stage 4): unlocked only by codes JasMehr makes on his laptop (tools/pro-codes.mjs or "Make Pro codes.bat"). No payment happens on the site. The site holds slow hashes of the codes (PBKDF2, 100k rounds, public/pro-codes.json), never the codes; the codes stay in private/pro-codes.csv, which git ignores. Undo: delete public/pro-codes.json and the Pro section of src/main.ts.
- Pro is a friendly lock, not DRM: the site is plain JavaScript, so someone who edits it in their own browser can get around it. A code works on any device it is typed into; days count from first use on each device. Taking a code back (revoke) stops it the next time that device opens the site.
- One person's Pro covers the whole room (simplest to explain, and the reason to share codes). When the last Pro person drops out, Pro stays on 30 s so a bad-internet moment does not flip everything.
- Free rooms fit 4, Pro rooms 12. A newcomer waits up to 6 s (25 s if nobody shows up) to see who is there, then takes a seat or is told the room is full. People already seated never lose their seat, even if the Pro person leaves.
- Locked without Pro: links (YouTube, web, local), your sites, screen share, pop out and auto pop-out, ducking, auto leave, 3 layouts (Big screen and Cameras only stay free), 4 of 8 reactions, HD camera. Already running things (a share in progress) are not cut when Pro leaves; Pro layouts fall back to Big screen.
- Tests get the reserved test code (note "test" in private/pro-codes.csv) unless they ask for pro: false. No backdoor exists in the site for tests.
- Readable sizes: no text under 11px anywhere (labels, badges, tile buttons). Pro marks are a small cyan sparkle disc instead of tiny "PRO" text on buttons and people. Small crew tiles show icons for captain, muted, can control and the captain's buttons; the words stay in the page for screen readers and in the hover title.
- Decorative cyan glows (logo, primary hover, progress bar, toast dot, Pro button) became plain dark shadows or none. The ring around whoever is talking stays, as an outline, because it carries meaning.
- Phone top bar: all buttons on the first row (the layout menu takes the leftover width), the logo and room status on the second. Fits at 360 px wide.

## Stage 5: sleep timer and privacy guard
- Face model: Google MediaPipe face landmarker (@mediapipe/tasks-vision 1.4.0, Apache-2.0), run in the browser. Its wasm ships with the site from the npm package; the model file loads from Google's public model storage the first time someone turns a feature on. Undo: npm uninstall @mediapipe/tasks-vision and drop src/facewatch.ts.
- It only looks while the camera is on, 4 times a second, GPU first with a CPU fallback. Nothing is recorded or sent, and the call never carries the readings.
- Eyes closed = the average of the two eye blink scores above 0.5 on the biggest face. No face in view holds the count (you may have turned your head), 2 seconds of open eyes resets it, and a gap over 2 seconds between looks counts as 2 seconds.
- A person = a face at least 8% of the picture tall, so far-off faces (posters, a TV) do not count. Two people for 0.8 seconds raises the guard.
- Guard: camera and mic off (same as pressing the buttons), call and movie sound off, pop-out closed, the page blurred under a card, notes hidden. Show the screen brings it back; camera and mic stay off on purpose.
- Sleep: the limit picks from 2, 3, 5, 10, 15 or 30 minutes; at the limit the same 60 second countdown as auto leave, with "I'm awake". Opening your eyes cancels it.
- Tests cannot show a camera a face, so a device with localStorage opi-test = faces gets window.opiFaceReading to hand in readings. It only changes that one device, which can already leave or turn its own camera off, so it unlocks nothing.

## Stage 6: captain layout lock, layout when the movie starts, mute for me, mute everyone
- Layout lock: shared room state "layout-lock" written by the captain; it follows the captain's own layout. It applies only while Pro is on and the captain is in the room, so nobody stays stuck if the captain leaves. Same honest-client model as the rest.
- "When the movie starts" is your own setting, not the captain's: once per movie, the first time it plays on your device. With the lock on, the captain's own switch moves everyone. Cameras only is not offered as a target.
- Mute for me: only on your device, for this visit, and it also silences their screen share sound. They are not told.
- Mute everyone reuses the captain's mute command for everyone with a mic on; each person can turn their mic back on. The captain's per-person button now says "Mute mic" so it reads differently from "Mute for me".
- Pro: layout lock and the movie start switch. Free: mute for me, mute everyone.

## Stage 7: shortcuts, push to talk, QR invite, recent rooms (all free)
- Shortcuts are ignored while typing, while a sheet is open, while the privacy guard is up, and Space is left to a focused button. The settings link to the list hides on touch-only devices.
- Push to talk: holding T turns the mic on for everyone (their tiles show it); letting go or leaving the window turns it off.
- QR codes come from uqr 0.1.3 (MIT), made in the browser. Undo: npm uninstall uqr and restore the old copy-only invite.
- Recent rooms live in localStorage opi-recent on this device only: the last 6 within 14 days, names of who was there and the movie. Forget per room. A room you were removed from is dropped.
- The Pro sheet now lists the privacy guard and sleep timer, and the layout lock.
- The voice meter test readout also reports the loudest level lately, so the next time the ducking test misses (2 of the last 4 runs) it shows whether the friend's voice reached the meter at all.

## Stage 8: ready check, moments, reaction timeline
- Ready check (Pro): shared room state "ready-check" {id, go}. Each person's "ready" sits in their own profile, so nobody overwrites anyone. The captain counts as ready by starting it. When all are ready (or Start now), every screen counts 3 2 1 and the captain's device presses play at the end; the normal sync does the rest.
- Moments (free): kept in each person's profile, up to 20 for the movie on now, so late joiners see them too. The chat only announces moments made while you are there. A second mark within 2 seconds of one of yours is refused.
- Clicking a moment jumps 3 seconds before it (only for people who can control play). Clicking the timeline track seeks there, same rule.
- Reaction timeline (Pro): counted on each device from the reactions it saw, so someone who joins late sees only what happened since. 60 bars across the movie.
- Mark moment lives in the reactions menu, not the dock, so the dock still fits on a 360 px phone.

## Stage 9 scope
- Dropped accent themes: the brief asked for the Ascend look, and the cyan accent is that look. More color themes would water it down. Undo: add a theme select that swaps the --brand-* variables.
- Dropped knock to join: in a peer to peer room, anyone with the link already connects to everyone, so a waiting room could only be an honest-client gate (like bans are). The link stays the key; the captain can remove and ban. Undo: hold new people in the lobby until the captain lets them in.

## Stage 9: caption timing, up next, ambient light
- Caption timing is shared: if the file is off, it is off for everyone, so whoever can control moves it for the whole room. Steps from 10 s earlier to 10 s later. A new caption file starts on time again.
- Up next takes YouTube and web video links only. Links on this computer or the home network are refused, because the captain's device would fetch them and send them to everyone; a forged list could otherwise make it fetch something private. They still play with Change movie.
- Only the captain adds, removes or plays items (links already were captain only and Pro). At most 20 items. The next one starts 5 seconds after the end, unless the movie was changed or played again meanwhile.
- Ambient light (Pro) is on by default once the room has Pro, so people see what Pro adds; the switch turns it off. It paints a 32 by 18 copy of the frame 4 times a second and the page blurs it, which costs very little.

## Stage 10: security review
- Checked: no page markup is built from anyone's text (only fixed icons and the QR code, which is numbers only); captain commands (mute, lower hand) are obeyed only from the captain; no Pro codes or secrets are in the repo (the one code in the tests is a deliberately wrong one); shared room state from others is checked before use (layout lock, ready check, Up next, caption timing, moments).
- Fixed: the ready check ignores malformed state; Up next refuses links on this computer or the home network.
- Accepted, same as before this run: Pro is a friendly lock. Someone who edits the site's code in their own browser can get around it, and a modified copy can also write shared room state (start a ready check, change Up next). The captain can remove and ban them.

## Redesign (Cinema glass, picked from 3 previews)
- Orb removed (it belongs to Ascend). Undo: git revert the redesign commit.
- All accent colours (cyan, violet, amber) became white; primary buttons are solid white with dark text. Leave and errors keep red.
- Labels are sentence case with normal letter spacing; uppercase eyebrows removed.
- Big screen on screens wider than 760px is the cinema: the movie fills the window, panels float as glass. Phones keep the movie on top, nothing slides away there (no hover to bring it back reliably). Ambient glow is off in the cinema because there are no edges to glow; it still works in the other layouts.
- Controls slide away after 3 s (setting "Hide controls while playing", default on, localStorage opi-autohide) while a movie plays on Big screen, not while paused, a menu or dialog is open, typing, or hovering a bar. Calm motion turns the slide into an instant change.
- Resize freely defaults on (localStorage opi-resize). Off hides the splitter and grip and fixes the camera box size.
- One code per Google account: Firebase Auth (Google) + Firestore lite on the free Spark plan, loaded only when needed and only once src/firebase-config.ts is filled. Claim document id is SHA-256 of a claim salt plus the code, not the public PBKDF2 hash, so nobody can claim a code from the public list without knowing it. Rules allow create once (uid must be the signer, time must be the server's), get when signed in, no list, no update or delete. A device that already had a code needs sign-in before Pro turns on again. Undo: empty src/firebase-config.ts.
- Accepted: the client still decides Pro (same friendly lock as before). The claim stops casual sharing of a code, not someone who edits the site in their own browser.

## After the redesign (his feedback: auto hide, backdrop, low animation)
- The call bar now slides away after 3 quiet seconds in every layout and on phones (setting renamed "Hide controls when idle"). Undo: turn the setting off.
- Calm motion no longer turns on from the Windows reduced-motion setting; it is off until chosen in Settings. His PC asks for reduced motion, which had switched most animation off.
- Backdrop picker in Settings: Ocean (default), Sunset, Steel, Night (localStorage opi-backdrop). The drifting light runs on the start page and pauses inside a room, because repainting blurred glass every frame starved the call audio in tests.
- More motion: panels rise in on entering, buttons lift on hover and press in on click, sheets scale in.

## One bar, pirate themes, real lens (his feedback round 3)
- The movie bar is gone as a separate bar. Full screen and a Movie button sit on the call bar; the Movie button opens a panel with everything else (title, progress, volume, sync, captions, ready check, Up next, pop out, change movie). An action closes the panel; mute and captions keep it open. The bar does not hide while the panel is open.
- On phones the call bar drops screen share and pop out (phone browsers support neither) so it fits.
- "Cameras below" layout removed (his request). A saved 'row' layout falls back to Big screen.
- Themes replace backdrops: Grand voyage (default), Treasure map, Night at sea. All art is original CSS/SVG (waves, sun, moon, stars, lantern, parchment, inked route, compass rose); no One Piece characters, logo or Jolly Roger because the site is public. Picker on the start page and in Settings (localStorage opi-theme).
- Messages (toasts) moved to the top-left under the top bar, clear of the call bar, its panel and the camera box.
- Liquid glass lens ported from his portfolio (src/glass/liquidLens.ts there) to src/lens.ts: SVG displacement refraction at the rim. Chromium only, computers with a mouse and more than 4 cores, on the start card, theme buttons, top bar and call bar; dropped while those bars are hidden. liquid-glass-react was not added: it needs React and does the same displacement trick.
- Known external flake: the pop-out test's "YouTube plays" step now fails on the live site too (YouTube in the headless test browser), so it is YouTube's side, not this change.

- Auto-hide reveals by edge, not by any mouse move: bottom edge opens the call bar, top edge the top bar, right edge the side panel or the Cameras only chat. Taps (touch), keyboard focus and pausing still open everything. The Cameras only chat floats over the cameras so they never reflow; unread messages show as a count on its edge. Undo: restore the old restState/applyRest block in main.ts (commit 5220fb5).
- Chat opens only from a button in the bottom right corner that rides with the call bar (Cameras only and Big screen). No edge or new-message auto-open. It folds away with the call bar unless the pointer is on it or a message is half typed. Undo: commit c830ab8.
- Liquid glass lens removed from the top bar and call bar: over a playing movie it redrew every frame and stuttered. Kept on lobby cards. Hidden bars now use visibility after the slide so they cost nothing.
- Straw hat theme: anime-bright sky, red buttons, an original straw hat drawing on the waves. No characters, logos or the Jolly Roger from the anime, because the site is public. Undo: remove straw from THEMES in main.ts.
- Pro plans: 1 month 100 rupees, 1 year 500, 7 day money back. Plans open an email to JasMehr; the address is joined at runtime to keep it away from simple scrapers.
- Find a movie panel: free films from the Internet Archive (open API, no key) play for everyone on pick, with autoplay. YouTube cannot be shown inside another site (YouTube forbids framing), so YouTube search runs through api/yt-search.js on Vercel with a free key (YT_API_KEY), blocked on JasMehr. Without it, the panel says so and the clipboard pickup plays a copied link when you come back. Adult titles are filtered from the films list because it shows before anyone types.
- Other sites open in a new tab; a copied video link plays by itself on return (Chrome asks once for clipboard access).
- AI noise removal (Pro, on by default in a Pro room, switch in Settings): RNNoise in an AudioWorklet via @sapphi-red/web-noise-suppressor 0.4.2 (MIT, no dependencies), runs on the device, nothing is sent anywhere. The cleaned track replaces the raw mic in the call; off swaps the raw mic back. Measured with a speech plus fan noise recording: background in quiet moments drops about 10 times (0.0022 to 0.0002). Undo: remove src/denoise.ts and the denoise switch.
- The ducking test turns noise removal off: Chrome's fake test mic plays a beep, which the cleaner rightly removes. tests/denoise.mjs covers the cleaner.
- Pop-out window gets its own buttons (play or pause, mic, camera, back to the tab, leave), shown while the pointer is on the window.
- "Show any site on the screen": sites like YouTube and Netflix forbid being shown inside another site, so the site opens in its own tab and the person shares that tab. With no movie on, a shared tab fills the big screen for everyone. Netflix and similar apps show black when shared (their copy protection); the panel says so.
- Test builds with sign-in off: `npm run build:test` (Vite mode accounts-off, output dist-test). Test browsers cannot sign in to Google, so code checks are tested there. The mode is fixed at build time, so the published site cannot be switched to skip sign-in. Tests also block the Google sign-in code from loading, which the site treats as offline.
- People button next to chat: every per-person option lives there. A camera shows only Pin (local to you: first and bigger), and for the captain Mute and Kick, on hover (always shown on touch screens). Opening People in Cameras only closes the floating chat; the big screen's side panel stays.
- Movie bar on the movie itself (play or pause, time, seek with how much is ready, mute, volume, full screen). It shows when the pointer moves over the movie or while paused, hides after about 2.6 seconds of playing, and goes into the pop-out with the movie. The browser's own video controls are off so there is one set.
- When a movie starts playing, people switch to Big screen by default (free; the setting "When the movie starts" can keep your layout). It now fires when the room starts playing, not only once the movie plays on that device, so someone in Cameras only whose browser blocks autoplay still lands on the movie. A captain's locked layout still wins.
- Movies whose formats browsers can't play get a clear message once per movie: AC3, E-AC3 or DTS sound plays as silence and some HEVC (x265) video shows no picture. Converting is the fix; the site cannot decode those formats itself.
- A pop-out opened during a call turns into the movie when one starts; the pop-out page has no margin, so no scrollbar or white strip, and the movie fits the window.
- Google sign-in sits on the lobby card under "Set sail", and a profile button in the room's top bar shows the account, Pro status, sign in or out, and a way to the Pro sheet. Both hide when sign-in is not set up.
- "Noise removal for everyone" is a captain switch (Pro) stored as room state, so people who join later get it too. Each person's mic is cleaned on their own device; their own switch shows as locked on with a note while it is on.
- A film picked from the free films list starts by itself even when it is slow to get ready: auto-start now waits up to two minutes and follows the newly picked movie. Listed films skip the extra "can this link play" check, since the list already holds only videos. Undo: autoStart and addLink(known) in src/main.ts.
- A shared screen takes the middle for everyone while no movie is playing: people move to Big screen with the screen on the stage and cameras in the camera box, and go back to their own layout when sharing stops. A playing movie keeps the middle; pausing gives it back to the share. Picking a layout during a share keeps that choice until the next share. It overrides the captain's layout lock while the share lasts. Undo: shareTakesStage in src/main.ts.
- Connection fix (src/sdp.ts): every offer uses one fixed id per RTP header extension. Without it, when two browsers offered at once (one adding a screen, the other a camera), Chrome rejected the offer ("RTP extension ID reassignment") and the link dropped, so a person with camera and mic off could not share a screen. Only offers are rewritten; answers copy the offer. Undo: remove rtcPolyfill in src/party.ts.
- Scroll a shared tab from the meeting uses Chrome's Captured Surface Control (Chrome and Edge 136+, tab shares only). The sharer gets "Scroll it from here" and zoom buttons on their own shared screen; Chrome asks once before allowing it. Viewers see "Only <name> can scroll or click it", since no browser lets a viewer control someone else's tab. Other browsers and whole-screen or window shares simply don't show the buttons.
- Anyone can add a movie by default (files, links, free films), with a captain switch "Everyone can add movies" to lock it. Whoever presented the current movie can always play, pause and seek it, even when playback is captain-only. Up next stays captain-only. Undo: everyoneAdds default false in src/party.ts.
- Voice fix: when two people connected with mics on, both browsers sent their camera and mic offers at the same instant; one stepped back, and Chrome then kept that side's incoming sound muted for good (one direction of the call silent, often). Now the person with the lower id sends first and the other waits 1.5 s. The earlier fixed-extension-id rewrite (d9b22a5) made this worse and was removed (cff1bea). Undo: STAGGER_MS = 0 in src/main.ts.
- Tests: the ducking check turns the captain's mic off, because two identical fake beeps on one machine get removed by Chrome's echo cancellation.
- Local links: checked they are still read on the presenter's PC and sent ahead in pieces (movie-start test now checks it). When Chrome blocks the site from reaching apps on the PC (local network access denied), the message now says that and how to allow it, instead of pointing at the link helper.
- Present an app: a button under Find a movie > Any site opens Chrome's picker on the Window choice (Pro, like screen share). Chrome sends sound only from a tab or the whole screen, so when an app window comes without sound the site says to share Entire screen with system audio for sound.
- Preloading you can see: People shows each person's share of the movie (from the piece ranges everyone already shares, so no new messages), and the movie bar has a chip, "45% here" for movies sent ahead or "30% loaded" for YouTube and web links. The chip hides once it's all there.
- YouTube: the bar and chip use YouTube's own loaded fraction, and the movie menu says plainly it loads as you watch and can't be saved ahead (YouTube doesn't allow it).
- Pasted direct video links that the site lets other sites read in pieces are now sent ahead like a file from the person who pasted them; others still stream from the web. Free films from Find a movie keep streaming from the web (archive files are big and slow through one person). Also fixed: the link helper fallback never ran (a return inside try skipped it).
- Tests: features uses a speech clip as the fake mic when present (Chrome's noise suppression fades a steady beep).
- Downloads page (Settings and the lobby): every saved movie with its size and how much is here, the total used and roughly how much more the browser allows; delete one, selected, or all (each asks first).
- "Keep downloaded movies" is off by default (old behaviour: only the latest movie, 6 hours, deleted on leave). On: movies stay until deleted on the Downloads page, and the movie-end auto delete is skipped. Undo: turn it off.
- Choose a folder: movies still download into the browser's own storage (fast writes in place), and each finished one is copied into the picked folder. Writing a half-finished movie straight into a normal folder would mean slow whole-file copies on every save. The folder list shows its videos and can delete several at once (asks first; this deletes from the PC). Other browsers get a note that only the built-in storage is available.
- Custom room names: optional "Room name" on the lobby card (only when creating). The link is the name plus 3 random characters (movie-night-k4x), as the checklist asked. Note: 3 characters is about 30,000 combinations, enough to stop someone stumbling in, not a determined guesser who knows the name. Old random links keep working. The room's name shows in the top bar, the invite title and Jump back in.
- Record button: records this tab (movie, cameras, everyone's voices) plus your mic with the browser's own recorder. It goes straight into the Downloads folder when one is picked, otherwise into the browser's storage (so a long recording isn't held in memory) and is saved as a download when it stops. Everyone sees a Recording badge with who is recording, plus a notice and a chat line when it starts and stops. Hidden on phones and tablets (they can't capture a tab). Free, not Pro.
- Phone pass (390 px): "Big screen" fits in the top bar; the add-a-movie card makes the stage grow instead of scrolling inside it; the small chat over the movie is hidden on phones (the chat button has everything); chat and crew open as a solid sheet above the round buttons; the round buttons hide while the movie menu is open; bigger tap areas for the seek bar, camera close buttons, People actions and tile buttons. tests/phone-audit.mjs takes the screenshots and lists sideways scroll, covered or tiny buttons and tiny text.
- Little nods (all original, nothing from the show): tap the logo five times and the site's own straw hat drawing drops onto your camera (or the stage, or the lobby card) and everyone in the room sees it; type "treasure" outside a text box and gold coins rain down; a captain line in the chat when a movie starts from the top ("Anchors up...") and when it ends ("Land ho!..."), the same line on every screen. Calm motion skips the falling.

## 2026-12-15 Fit the window, people panel, invites
- Computer screens (over 900px): the room never scrolls. In Cameras only the tiles share the space (1 person fills it, 2 to 4 in two columns, 5 to 9 in three, 10 to 16 in four) instead of growing 16:9 past the window. Undo: remove the "Fit the window" and "columns follow how many people" blocks at the end of styles.css.
- Hidden bars give their rows back (call bar in every layout, top bar in Cameras only), so cameras and the movie grow into the space. The tile size jumps once rather than animating, because grid rows with auto sizes cannot animate.
- Drop-down lists use appearance: base-select (Chrome and Edge 135+) so the open list is frosted glass; older browsers get a navy list. The Theme list in settings now uses the same button style as the others.
- Start page on wide screens: the card has two columns (create a room on the left; account, Jump back in, themes on the right) so everything fits without scrolling. Phones keep one column.
- Invite, Mute everyone, "Everyone can play" and Become captain moved from above the cameras into the People panel (bottom right). The Invite button in the top bar stays, because a new captain needs it right away.
- Whoever creates a room is remembered on that device (localStorage wp-made-<room>), so they are captain again when they come back, unless they handed it to someone still in the room. The first person in an empty room with no captain becomes captain after 5 seconds.
- Invite sheet: WhatsApp and Email links, plus "Schedule it on a calendar" (Google Calendar link or an .ics file for Outlook and Apple), 2 hours long, starting at the next whole hour by default.
- Auto hide only counts menus that are actually on screen. Before, an expanded "Why OnePieceIt?" on the hidden start page kept the bars up for the whole call.
- Big screen: People and Chat buttons sit at the call bar's height (65px up) and the People panel opens above them.
- Logo: the site's own straw hat drawing with a play button on its crown, on a sky blue badge (favicon too). Original art; picked by JasMehr from six options.
- Start page: "Join a room" box takes a pasted invite link (or a room code) and joins with the name above. Jump back in rooms can be pinned: pinned rooms sit at the top, never expire and do not count against the 6 recent ones.
- People panel also holds the captain settings (Everyone sees my layout, Everyone can add movies, Noise removal for everyone) and "Cameras beside the movie" (the old Crew button). The Crew button left the top bar.
- Big screen: the call bar sits at the very bottom (was 62px up). The movie's play bar sits just above it and drops to the bottom when the call bar hides. The "Message the crew" box over the picture is gone in every layout; Enter or the chat button opens the full chat.
- Hidden bars now slide their rows shut over 0.36 to 0.42 s (heights measured with a ResizeObserver into --top-h and --dock-h) instead of jumping. Calm motion turns the slide off.
- Tapping or clicking the picture (movie or cameras, not a button or panel) hides the bars at once; tapping again brings them back. Only while "Hide controls when idle" is on.
- Waiting room (JasMehr picked this over a "waiting for friends" screen): a captain switch in People, off by default so links keep working as before. When it is on, anyone already in the room stays; newcomers get a holding screen with their own camera preview and a Leave button, and the captain gets a card ("Late wants to join": Let in, Turn away, Let everyone in when several wait) with a soft two note sound, plus a list in People. Waiting people are left out of everyone's view and count, and while waiting they see and hear nobody (the movie is muted for them). With no captain present nobody waits, so a room can never lock shut. Turn away uses the existing remove list. This is a courtesy gate, not encryption: the room link is still the key.
- Relay for blocked Wi-Fi: api/turn.js on Vercel hands out short-lived Cloudflare Realtime TURN logins (4 hours, cached 10 minutes at the edge), and both homes of the site ask it by default. It stays off (503, direct connections only, exactly as before) until CF_TURN_KEY_ID and CF_TURN_API_TOKEN are set in Vercel. Cloudflare's docs list 1,000 GB a month free, then $0.05 per GB. Undo: delete the two Vercel variables, or api/turn.js.
- Cloudflare asked for a card, so it was not set up (zero spend). api/turn.js now prefers Metered Open Relay when METERED_DOMAIN and METERED_API_KEY are set in Vercel: free, no card, 20 GB a month, and it stops relaying at the cap instead of billing. Cloudflare stays as the second choice in the code.
- Wi-Fi that blocks direct links, without any account: Trystero's scale plugin is on, so chat, the movie and room settings travel through anyone both people reach (end to end encrypted, signed). Cameras and voice need a direct link, so a shared neighbour sends them on (party.forward, at most 3 per browser to spare its upload). Only a camera the helper gets first hand is forwarded, and only one this browser asked that helper for is accepted. A blocked pair alone in a room still needs a relay server (api/turn.js, off until Metered keys are set). Proven by tests/blocked-wifi.mjs, which blocks one pair on purpose. Undo: drop use: [scale()] in party.ts and the Forwarded cameras section in main.ts.
- Camera effects (JasMehr asked for the Vision app's teleport effects, and the crow effect from a reel): drawn from scratch in src/fx.ts, since Vision is GPL C# and its effect names belong to anime and film franchises. Ten original effects; Crows is first. Crows, Smoke puff and Flash are free, the rest are Pro. Google's MediaPipe selfie segmenter (Apache-2.0, 250 KB) cuts you out on your own device. While you are gone the call sees your room, rebuilt from the frames where you were not. The effect is sent with replaceTrack, so the camera itself is never touched, and turning the camera off or changing it drops the effect first. Button with sparkles in the call bar, key G. Tests use opi-test = fx, a stand-in oval, because the test camera has no person. Undo: drop src/fx.ts, the Camera effects section in main.ts and #fx-menu in index.html.
- Crows redone (JasMehr: "isn't good", "remove the shadow"): no dark tint or haze over the person; 110 crows with splayed wingtip feathers, a fanned tail and a real flap cycle burst off the body and cover it as it fades, then scatter outward and toward the camera on curved paths, in slightly different blacks so they stay distinct; feathers drift down. 1.9 seconds instead of 1.4.
- Hand signs: a switch in the effects panel, off by default. Peace sign, open hand or thumbs up held for half a second vanishes or brings you back, then rests 2.5 seconds. Google's MediaPipe gesture recognizer (Apache-2.0, 8 MB) loads only when switched on and looks at the camera on this device. Free, like Crows. Tests feed signs through window.opiFxSign, only with opi-test = fx.
- Smoother effects: finding the person took 19 ms of each 33 ms frame with the real model, so friends got about 23 frames a second. It now runs every other frame during an effect (60 ms) and the mask is reused between, giving a steady 33 ms cadence and about 28 to 30 received. The effect track is marked contentHint motion, and the burst starts 250 ms after the call switches to it, so friends see all of it.
- Ninja hand seals (JasMehr asked for Naruto hand signs): read from the 21 hand points Google's gesture model already gives, no extra download. Tiger seal (both hands, two fingers up together, the default), Cross seal (two fingers of each hand crossed in a plus) and One-hand seal (two fingers up, pressed together). Peace sign, open hand and thumbs up stay. Seals where all fingers interlock are left out: the model cannot see hidden fingers well enough to tell them apart. Named after the zodiac animals, not the show.

## Effects from the VanishCam reel, and an afterimage trail (2026-12-16)
- What: three new effects, Log swap (smoke puff, you vanish, a wooden log drops where you stood and stays while you are gone), Teleport (glow round your outline and vertical speed lines, then you blink out) and Dust (you dissolve along a moving edge that glows, with bits drifting off). Plus "Three signs, three effects", now the default hand sign mode: palms pressed together plays Log swap, two fingers held together at your forehead plays Teleport, a peace sign plays Dust, and any of them brings you back. Plus an Afterimage trail switch: while on, fast moves leave coloured copies of you behind.
- Why: JasMehr shared the reels and VanishCam (github.com/tanmayybuilds/VanishCam, MIT). Its gesture rules (palms joined, the merged-palms tracker, two fingers at the forehead) and its effect timings were ported to TypeScript with credit in src/fx.ts. Its log picture was not copied; the log is drawn in code. Its forehead check uses a face model; here it uses VanishCam's own fallback (fingertips in the top 40% of the picture), to avoid loading a third model.
- Free or Pro: Log swap, Teleport and Dust are free, so the three-sign mode works for everyone. The trail is Pro.
- Not done: AppleVisionMask is a Mac-only TouchDesigner plugin, so it does not apply to a website. The Hand Figure reel has no code anywhere, so it needs a description of what it does.
- Undo: remove logswap, teleport and dust from FxId, EFFECTS, FREE_FX and DRAW in src/fx.ts; drop 'Combo' from HAND_SIGNS; remove #fx-trail-check from index.html and setTrail() from src/main.ts.

## Effects on weaker computers, weaker cameras and Macs (2026-12-16)
- Three levels: best (960 px wide, the cut-out every 60 ms, 110 crows), balanced (640 px, 90 ms, 75 crows), light (480 px, 140 ms, 45 crows, 20 frames a second). Auto starts from the computer's cores and memory, then goes one step lighter if 20 frames in a row cost over 70% of their time or arrive late, and remembers that (localStorage wp-fx-tier-learned). The panel has Auto, Best and Light.
- Weaker cameras: the cut-out blends 35% of the previous frame so a noisy picture does not flicker.
- The effect timer now runs in a small worker, because browsers slow page timers to once a second in a background tab, which froze the camera others saw.
- Mac: Safari before 18 has no canvas blur and older ones no rounded rectangles; both have stand-ins now. The hidden camera video sits on the page (out of sight) because Safari stops decoding videos that are off the page. Real Safari was not tested: Playwright's WebKit for Windows needs system libraries this laptop lacks, and installing them changes Windows. tests/weak-camera.mjs runs Chrome with those two features removed instead.
- AppleVisionMask itself (Apple's Vision framework inside TouchDesigner) cannot run in a web page. Its effect, the Sandevistan trail, is the Afterimage trail.
- Undo: setFxQuality('best') everywhere, or revert the commit.

## OnePieceIt Camera FX browser extension (2026-12-16)
- What: a Chrome/Edge/Brave extension (Manifest V3) that puts the site's camera effects into Meet, Teams, Zoom (browser), Discord, Whereby and Jitsi. It is sold the same way as the site: free effects for all, Pro codes (the same list) unlock the rest and the trail.
- How: page.js runs in the call page before its scripts and wraps getUserMedia. It hands the camera to content.js through a hidden video element. content.js runs in the extension's separate space, so the page's script rules do not block the models. It hands back the effect picture through another hidden video. The call sees it as the camera (same name, settings, stop frees the camera).
- Models and runtime are packed in the extension (10.9 MB zip), never fetched from outside, because call sites block outside connections. MediaPipe's loader would add a script tag to the page, so the extension loads that runtime itself and passes an empty loader path.
- Tested in Chrome 159 on a page with a Meet-like strict CSP: 21/21 (tests/extension.mjs). Not tested on the real Meet, Teams or Zoom pages (they need a signed-in account).
- Why an extension rather than a desktop virtual camera: a virtual camera for the Zoom or Teams desktop apps needs a signed camera driver on Windows and a system extension on Mac. That is a much bigger build and a paid signing certificate. The extension covers the browser versions for free.
- Distribution: a GitHub release (free) and /extension.html with install steps (Load unpacked). A Chrome Web Store listing needs JasMehr's one-time 5 USD developer account.
- Undo: delete extension/, tests/extension.mjs, public/extension.html and public/extension-icon.png, and the link in the effects panel.

## Afterimage rebuilt from the Sandevistan tutorial (2026-12-16)
- What: the trail now follows the TouchDesigner recipe JasMehr shared. Cut the person out, find the edges (Sobel), colour them through a ramp (dark, then the hue, then white), and stamp a copy every 6 frames with the hue turned 10 degrees. The copies feed back over each other and fade 5% a frame. The room behind gets the same in green only, and the live person goes on top. Key 2 switches it on or off and starts the loop over (Alt+Shift+2 in the extension, since a plain 2 would type into the call's chat).
- Name: "Afterimage", not "Sandevistan" (a Cyberpunk 2077 term), to keep franchise names off the public site.
- Edge detail by level: 384 px wide on best, 288 balanced, 192 light. Edges are only worked out on stamp frames, so it costs little.
- Undo: revert this commit; the old version was coloured copies of the cut-out.

## Hand figure (2026-12-16)
- What: a glowing wire shape over the first hand. Fingers up pick it (0 cylinder, 1 line, 2 flat frame, 3 triangle prism, 4 cube, 5 pentagon prism). The second hand grows it when open, shrinks it when closed or pinched, spins it with a fast index flick (the spin keeps going and slows down), and tilts it with a twist. Springy follow. Key 3 or the panel switch; Pro.
- Built from the description of github.com/Ramazanm1nd3R/hands-detect-figer-motion only. That repo has no licence, so no code was copied, and it is not named on the site.
- Drawn with plain canvas lines (no Three.js), so nothing new to download. The hand reader looks every 40 ms while the figure is on (120 to 240 ms otherwise).
- Undo: revert this commit, or tune CFG at the top of src/handfigure.ts.

## Extension zip fix and 1.1.0 (2026-12-16)
- The 1.0.0 zip opened in Chrome tools but Windows Explorer called it invalid: every path started with "./" because tar packed ".". build.mjs now names the top-level files instead. Checked by extracting with the Windows shell's own zip handler (14 files).
- 1.1.0 adds the hand figure (Alt+Shift+3, popup switch, Pro) and Afterimage on Alt+Shift+2. Same release tag and file name, so the install page link stays the same.

## Desktop app held back (2026-12-17)
- Built desktop/ (Electron 45, koffi 2.16.4 for the driver calls, Softcam renamed "OnePieceIt Camera" with its own class ID, built on GitHub's Windows runner since the laptop has no C++ compiler). Not released because Smart App Control, which is on here, blocks unsigned new binaries: both the driver DLL and Electron's helper DLLs. Shipping it unsigned would fail the same way for buyers with Smart App Control on.
- koffi pinned to 2.16.4: 3.5.0 tried to compile itself (no compiler here). Electron's download cache moved from C: to E:/cache/electron.
- Undo: delete desktop/, tsconfig.desktop.json, .github/workflows/softcam.yml and the softcam-v1.8.1-opi1 release.

## Lag fix: models in background threads (2026-12-17)
- Measured in real Chrome on this laptop (Intel UHD, 8 cores): with an effect on, reading the cut-out model's answer back from the graphics chip cost about 21 ms on every frame, on the page's own thread, so the movie and buttons stuttered (stalls up to 450 ms).
- Now both models (cut-out and hands) run in their own thread (src/visionworker.ts); the page sends a frame when the thread is free and uses the newest answer. Result: 0.3 ms per frame on the page, page at full speed, worst stall 16 ms, effect steady at 30 frames a second.
- The extension keeps the old path (call sites' rules block page threads): extension/src/novisionthread.ts stands in for src/visionthread.ts in its build. Any browser that cannot start the thread falls back the same way.
- Undo: revert this commit.

## Two trail looks (2026-12-17)
- JasMehr asked for the old Afterimage back and the new look kept as an option. The Trail switch (key 2, Alt+Shift+2) now has a style list: Afterimage (coloured copies, exactly as before 06dbb2c) and Neon echo (the tutorial look). Default: Afterimage. Remembered per device (wp-fx-trail-style; extension setting trailStyle).
- Neon echo improved: each stamp now fills your shape faintly in its colour as well as drawing the outline, so it reads as coloured copies of you; the room's green lines need a stronger edge, so a busy room stays calm.
- Extension 1.2.0 with the style list.

## Hand figure in gold, with sounds (2026-12-17)
- Matched to the demo reel JasMehr sent (instagram.com/reel/DePaivDIOEi), viewed frame by frame: glowing wire lines, no solid faces, a dense trail of earlier poses that spreads into string art when it spins, a colour per shape, faint lines over the hands, and it grows very big. Ours is gold: a shade of gold per shape (champagne to rose gold), three glow layers drawn adding light, a soft halo, a spark burst on each shape change, max size 4x (was 2.6x).
- The reel's sound is a music track ("Original audio"), and the project has no sounds, so the sounds are our own, made live with Web Audio (no files, no licence): bell chime per shape (pentatonic note per finger count), shimmer on appear, whoosh on flick, a hum while resizing, a soft fall on leave. On by default, switch "Figure sounds". They play on this device only; the call hears the microphone.
- Extension 1.3.0 gets the new look (no sounds in the extension yet).

## Desktop app: correction (2026-12-17)
- Earlier note was wrong about Electron. Smart App Control judges files by reputation: JasMehr's Jarvis runs on Electron 33.4.11 (widely used, trusted), while brand-new Electron 45.7.0 did not start. The "crashes" in the first log were the test's own 14-second timer closing the app. Pinned desktop/ to Electron 33.4.11, the exact same file as Jarvis; the app now opens, runs the camera and effects, and G vanishes and brings you back.
- Still blocked: the camera driver (softcam.dll), a brand-new file with no reputation. Windows' error names it directly.
- Packaging must not change electron.exe (no icon editing) or wrap it in a new installer exe, or the trusted file becomes a new, unknown one. Ship a plain folder or zip with a .vbs starter, like Jarvis.
- Electron 33's own setup step was skipped by npm; unpacked the cached zip with Windows tar into node_modules/electron/dist.

## Figure sound redone as spinning metal (2026-12-17)
- JasMehr: the bell chimes sounded like "we won something". Replaced with spinning metal: a drone made of the out-of-tune overtones of a struck plate, played in beating pairs so it wobbles faster as the figure spins faster; a metallic whirr (noise through a short feedback echo) that rises with spin; struck-metal hits on shape change (same metal every time, no melody); a 4.5 s bright echo tail (the afterglow); spin-down on leave. Checked by rendering a scripted 9 s run offline and reading its spectrogram (I cannot listen). Undo: git revert this commit.
- Desktop app: trail look picker (Afterimage or Neon echo), Figure sounds switch, switch renamed "Trail" to match the site.

## Figure sound: no more ringing, three styles to pick (2026-12-17)
- JasMehr hated the metal drone ("more of the clock", "alarming tone"). Removed every sustained ringing tone. Found why it rang: any short pure tone sent into the echo comes out as a long thin whistle, so pings are now noise ticks.
- Three styles, picked in a new "Figure sound" list (site and desktop app), default Swoosh: Swoosh (air that swirls left and right with the spin, a short blade "shing" on shape change), Hum (low soft energy hum rising with spin, deep "thoom" on change), Sparkle (tiny ticks that come faster as it spins, soft swell on change). Previews rendered offline and checked by spectrogram.

## Pinch Shot game (2026-12-17, D1)
- Inspired by @pirknn's reel, built original: name Pinch Shot, glowing orbs knocking pink cores off towers of wood, glass and stone; no birds, pigs, art or names from any existing game. Level 3 renamed "The Keep" so no reel wording is reused.
- Physics: matter-js 0.20 (MIT), fixed 60 Hz steps. Pinch = thumb tip to index tip under 0.33 hand sizes, let go above 0.5 (gap stops flicker). Pull is relative to where the pinch started, x2.2, so a small hand movement is enough.
- Hand model reuses HandWatch (background thread, 25 looks a second). About a 1 s hitch while the model first loads; steady play 105 to 110 fps, worst frame 24 ms (headless test).
- Mouse and touch also play. Sounds: noise-based only (creak, whoosh, thud, glass, pop), no ringing tones.

## Hand control of the computer (2026-12-17, D2)
- Desktop app only (the browser cannot move the mouse). user32.dll through koffi (SetCursorPos, mouse_event), which Smart App Control already allows; no new native files.
- Cursor follows the midpoint of the first two knuckles (they stay still when you pinch), mapped from the middle 56% x 50% of the camera so you never reach for the edges, mirrored. Main process glides the cursor at 120 Hz toward each 25 Hz hand reading (slow for small moves, fast for big ones).
- Quick pinch = click, pinch held 0.32 s = drag, thumb to middle finger = right click (the closer finger decides), first two fingers up = scroll, fist held 0.9 s = pause/resume, Ctrl+Alt+H anywhere. Starts off every time the app opens (safety). Losing the hand always lets go of a held button.
- Tests run with OPI_POINTER_DRY=1 so clicks and scrolls are recorded, not made; the cursor itself really moves.

## Workspaces (2026-12-17, D3)
- "Save what is open" records every visible app window (program path, title, exact position, maximised) via user32 EnumWindows through koffi, skipping Windows' own shell windows and this app. Opening starts programs not already running, opens links and folders, then puts each window back (by title first, then any window of that program), scaled if the screen size changed; it re-arranges at 0.8, 1.5 and 3 s for slow apps.
- Store apps (WindowsApps folder) cannot be started by path, so they are only arranged when already open. Saved in workspaces.json in the app's data folder.
- Tests use OPI_USER_DATA (own folder), OPI_WORKSPACE_DRY (links recorded, not opened) and a Chrome window with its own profile that the test starts and closes by PID.

## JARVIS link (2026-12-17, D4)
- Each app runs a server on 127.0.0.1 only, random port, random 64-hex secret, written to %APPDATA%\OnePieceIt Bridge\camera.json and jarvis.json (readable by this Windows user only). Secret required (constant-time compare); any request with an Origin header (a web page) is refused; 64 KB body limit; fixed command list, unknown commands refused. File removed on quit.
- JARVIS tools (client-side, the Ascend server already accepts any tool list): open_workspace, save_workspace, hand_control, camera_effect, whats_in_my_hand. JARVIS context gets a "camera" block (status, workspace names) with an 800 ms cap so a closed camera app never slows a reply.
- Camera to JARVIS: thumbs-up held 0.7 s (while hand control is on) opens JARVIS; "say" sends a message as if typed (used by D5).
- JARVIS changes are in E:\imp\projects\jarvis-desktop (main.js, preload.js, renderer/index.html, bridge-link.cjs); they start working after JARVIS is restarted.

## What am I holding (2026-12-17, D5)
- EfficientDet-Lite0 (float16, Google's published MediaPipe model, Apache-2.0) in the existing background-thread worker, every 350 ms, 512 px frames. Knows 80 everyday COCO things only (phone, cup, bottle, book, keyboard, scissors, fruit...); anything else is "nothing I know". Fuller understanding would need sending a camera frame to an AI that sees images (Gemini via Ascend), which needs a server change: not done.
- Held = the surest non-background object with a hand grip point inside its box (grown 15%); a name shows only after 2 of the last 4 looks. People and furniture never count.
- The desktop app fetches the model from storage.googleapis.com the first time it is switched on (CSP connect-src widened to that one host). Off at every start.

## Zoom camera through OBS (2026-12-17)
- Smart App Control blocks the unsigned Softcam driver, so the Zoom route is OBS (signed by OBS Project, LLC; 33.0.3 installer, SHA-256 matched GitHub's published digest). Installed to E:\Apps\obs-studio (no C), portable mode so its settings stay there.
- The desktop app opens a clean "OnePieceIt Camera Output" window (same page draws into it, no copying) and starts OBS with --collection/--profile/--scene OnePieceIt --startvirtualcam --minimize-to-tray. desktop/obs-setup.cjs writes only its own OnePieceIt profile and scene and never overwrites existing OBS settings.
- The output window cannot be minimised because OBS cannot capture minimised windows; it can sit behind Zoom.

## Pinch Shot levels and screen, desktop app on a Mac (2026-12-17)
- 5 new levels (8 in all): The Pyramid, The Bunker, Stilts, The Wall, The Citadel (original names). Order and orb counts tuned so an aiming robot's win rate climbs down steadily (about 97% on level 1 to about 53% on level 8); tests/sling-levels.mjs checks every tower stands on its own and can be cleared.
- Game screen: the boxed top bar became one slim line (level, orbs as dots, score, three icon buttons); the level dropdown became a level grid behind the menu button, with ticks for cleared levels (stored on the device).
- Desktop app on a Mac: effects and the OBS route only. Hand control, workspaces and the camera driver are Windows only and hidden there. Mac OBS needs the window picked once in OBS (window ids are not known ahead). Not run on a real Mac.
- 2026-12-17: Decluttered the site. Start page card is one column; theme picker is 4 icon buttons; Pro code and Downloads are small links in one footer row; the three feature chips and the privacy line merged into the intro. The room creator no longer gets the "captain now" note (only a handover shows it). Phone "Add a movie" card hides option icons and subtexts and scrolls clear of the round buttons. Undo: revert this commit.
- 2026-12-17: Room top bar and call bar decluttered. Layout picker moved into Settings (first item). The profile button shows a person icon when signed out instead of "?". Share screen, pop out, raise hand and record moved under a new More (...) button on the call bar; the More button gets a ring while any of them is on. Tests open a closed menu before clicking inside it (tests/helpers.mjs). Undo: revert this commit.
- 2026-12-17: Room menus (settings, profile, reactions, effects, More) are liquid glass: a light tint over a 28px blur. No solid fallback for Windows "transparency effects off", because JasMehr's laptop has it off and asked for glass. The top bar and call bar now hint only transform (not opacity) so the menus inside them can blur the room. Settings closes after a layout pick; More closes after a pick.
- 2026-12-17: Vanish can be switched off (localStorage opi-vanish=off): hides the vanish choices, ignores G and hand signs, brings you back if gone. The trail and hand figure stay usable.
- 2026-12-17: Found that the build tool dropped the unprefixed backdrop-filter when it came before the -webkit- one, so the shared glass (bars, start card, toasts) never blurred. Fixed by putting -webkit- first. The bars' blur now sits on a ::before layer so menus inside them can still blur the room (a blurred parent is a backdrop root).
- 2026-12-17: Games panel (games-sheet in index.html): games load in an iframe inside the site and unload when you leave them. Eight Ball (pool.html, src/pool-engine.ts, src/pool.ts) is our own code: own physics, simplified standard eight-ball rules (groups set by first ball after the break, fouls give ball in hand anywhere, eight on the break is respotted), computer player that tries pocket shots on a copy of the table. Deep sea-blue cloth, no franchise look. No spin or online play with the crew yet.
- 2026-12-17: Fog Mirror (fog.html, src/fog.ts) is our own code, built from watching the idea in a public reel; no code from the open clones (their licenses were not checked, so nothing taken). Breath is told apart from talking by how peaked the sound is: noise has no frequency far above its neighbours, a voice or beep does (test sounds: hiss and rumble under 3, a hummed note in the hundreds; cutoff 8). The mouth position comes from the face model already used for the sleep timer. The look is monochrome with one red dot and a system monospace font, no downloaded font.
- 2026-12-17: Start card footer links lost their icons at every size, so theme dots and Pro code, Downloads, Games share one line.
