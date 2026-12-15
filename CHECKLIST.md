# OnePieceIt: what's left

JasMehr's open requests, in one place. The watch party session works down this list and ticks each item
when it is live and checked on onepieceit.vercel.app (commit id next to it).
`[ ]` not started, `[~]` in progress, `[x]` live and checked.

## 0. Bugs JasMehr hit (fix first)
- [~] **Local link movie: no picture, no sound** for him and everyone else. Live test with a local app passes (picture moves and sound is on for both, 76d0a4a). Waiting on JasMehr: if it still fails, the message on screen names the cause; tell me the file type (.mkv, .mp4) and link. Tested a local app link: picture and sound work for both people. Likely cause on his side: the file's formats (AC3 or DTS sound, HEVC video) which browsers can't play; the site now says so on screen.
- [x] **Controls on the movie itself**: play or pause, seek with time, volume and mute, full screen; show on hover or tap, hide when idle. (76d0a4a)
- [x] **When a movie starts, everyone switches to it** (Cameras only moves to Big screen), unless the captain locked a layout. (76d0a4a)
- [x] **Viewers see the movie straight away**, no menu hunting. (76d0a4a)
- [x] **Pop out shows the movie** (not a camera), fitted to the window, no scrollbars or white strip, controls visible. (76d0a4a)

## 1. Things JasMehr says he cannot see yet (do first)
- [x] **People button** next to the chat button in the bottom corner, holding every per-person option. (36084bb)
- [x] **Hover a camera: Pin, Mute, Kick only.** Pin is new. Mute and Kick are for the captain. (36084bb)
- [x] **Noise reduction visible and working**, plus a switch that turns it on for everyone's mic. (e8f839a, everyone switch 76d0a4a)
- [x] **Pop out (picture in picture) has the call controls**: play or pause, mic, camera, back to the tab, leave (e8f839a)
- [x] **Sign in with Google on the lobby card** next to "Set sail: create a room". (76d0a4a)
- [x] **Profile button**: Google account, sign in or out, Pro status. (76d0a4a)

## 2. Layout
- [x] **Screen share takes the middle.** When anyone shares, their screen becomes the main stage and the layout rearranges around it (cameras move to the side or a strip). It goes back when sharing stops. (d9b22a5)
- [x] **Scroll a shared tab from inside the meeting** (Chrome 136+ Captured Surface Control, for the person sharing). Viewers cannot control someone else's tab; tell him so in the UI. (f086226)

## 3. Who can play what
- [x] **Anyone can present a movie**, not only the captain: local files, local links and web links. Add a captain switch ("Everyone can add movies"), on by default, so the captain can still lock it. (67ff80c)
- [x] **Local apps play again, sent ahead like before.** Example: his own local video app on this PC (a localhost or 192.168 address). Find why it no longer pre-streams to the others (link helper or LinkSource path) and fix it, so local links are sent ahead in pieces like files. (b302e7d: checked sent ahead live; clear message when Chrome blocks local access)
- [x] **Stream a local app window.** Share an app window (not just a tab) with sound where the browser allows it, as a clear "Present an app" choice. (4a5e729: Present an app under Any site)

## 4. Preloading (the core idea)
- [x] **Preload bar with a percentage** for every movie, visible to each person: how much of the movie is already on this device, and each crew member's progress in the People list. (d1156cb)
- [x] **YouTube: show how far it has buffered** using the YouTube player's own loaded fraction. Be honest in the UI: YouTube cannot be fully downloaded ahead (YouTube does not allow it and the browser cannot reach the video file). Files and direct links can be. (d1156cb)
- [x] **Direct web video links are sent ahead like files**, where the link allows it. (d1156cb)

## 5. Storage
- [x] **Downloads page**: every saved movie, its size, and the total space used. (f26717f)
- [x] **Free up storage**: delete one, several, or all at once. (f26717f)
- [x] **"Keep downloaded movies" setting**, plus a clear list of what is kept. (f26717f)
- [x] **Choose a folder** where movies are saved (File System Access, Chrome and Edge desktop). Show what is in it, and allow bulk removal from it. On other browsers, fall back to the built-in storage and say so. (f26717f)

## 6. Rooms and recording
- [x] **Custom room names**: an optional name on the lobby card; links look like `#room=movie-night-k4x` (3 random characters keep strangers out). Old links keep working. (cc9a1b6)
- [x] **Record button**: records the room to a file on this device. Everyone sees a "Recording" badge and gets a notice when it starts and stops. (cc9a1b6)

## 7. Phone
- [x] **Phone pass**: every screen above works on a phone (390 px wide): lobby, room, chat, People, Find a movie, Pro sheet, Downloads. Fix anything cramped, hidden or unclickable. (c66d437)

## 8. Fun
- [x] **One Piece nods and easter eggs**, original only (public site: no characters, logos, art or quoted lines). Pirate voyage wording, a hidden straw hat moment, a secret key combo, captain lines. (88fb73a)

## Waiting on JasMehr
- [ ] **YouTube search key**: free key in the Vercel env var `YT_API_KEY` (steps in README "Turn on YouTube search"). Until then the YouTube tab of Find a movie falls back to copy a link.

## Done recently
- [x] Chat button in the corner, slides with the call bar (082747a)
- [x] Pro plans: 1 month 100 rupees, 1 year 500, 7 day money back, buy by email (e77485e)
- [x] Straw hat theme (9750f31)
- [x] Find a movie: free films play for everyone on pick (3ef24c3)
- [x] Google sign-in live, one Pro code per Google account (3b71197)
