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
