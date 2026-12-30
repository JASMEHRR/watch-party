# Build list (round 2, 21 Dec)

1. done  Settings as a real menu with sections + all AI features off switch
2. done  Waiting room (captain lets in, let-in people come back, stays on until turned off)
3. done  Room names by the captain, clearer pinned rooms, see who is inside before joining
4. done  Recording shown to every member
5. done, check signed in Pro on/off per person (owner only)
6. done  Landing page at / (with the walkthrough, the TV home and the live views)
7. done  Animated themes (seven moving scenes, picked by picture)
8. done  Earthrise visualizer (room audio + optional Spotify)
9. done  In-room TV home (Glass Home style, one remote for the room)
10. done  Walkthrough video (67 s mp4 with captions, on the landing page)
11. done  Camera and mic preview before joining
12. done  Sound when someone raises a hand (asked 2026-12-22)
13. done  All games open on the big screen like a screen share, cameras on the side, never as a window (asked 2026-12-23)
14. done  8-ball pool: plays like a proper pool game: aim line, power, spin, ball in hand, turn timer, table feel. Our own look and name, not a copy of an existing app (asked 2026-12-23)

### Asked 2026-12-23, after the walkthrough
15. done Visualizer and TV home look and feel like the real Earthrise and Glass Home, or run the real ones
16. done Phone screen is filling up: make it calmer
17. done Take a screen share out of focus (and put it back)
18. done Side by side: cameras together at the side, one on top of the other, never dropped below
19. done Mute a screen share's sound
20. done Take the screen share out of picture in picture
21. done A walkthrough inside the app
22. done Why only 4 people: raise it as far as it really works
23. done Blur background, volume for each person, brighten me in the dark, and a vote on what to watch
24. done Found on the way: a friend with a slow connection could take the captain's seat just by joining. Fixed.
25. done Found on the way: people who took a few seconds on the invite page never got the film (live since 22 Dec). Fixed.
26. done Found on the way: about 1 join in 7 never connected. Fixed: 35 of 35 connect now.
27. done Found while filming: the first blur hid your face too for about 9 seconds. Now about 2 on a quiet laptop (about 5 the very first time, with the download), and it says "Finding you" meanwhile.
28. done Design check: clearer example text in boxes, a more readable TV pairing page, no wrong poster on the TV home.
29. done Landing page pictures and the walkthrough video show the real TV home, the real Earthrise and the blur
30. done Hide a shared screen completely, in every layout, with a way to bring it back
31. done Pool: the guide lines are too big
32. done Pool: the cue swings when you try to pull it back
33. done Pool: an aim wheel for fine turns
34. done Pool: click to aim
35. done Pool: tick tick tick when your time runs out
36. done Pool: keep score when you play the same person again
37. done Pool: if both ask for a rematch it starts by itself
38. done Pool: play for something: money (pretend coins), a wish or a dare; both agree first, and what is owed stays listed
39. done Found on the way: a game picked in the first moments of a room opened in a window just for you. It now waits for the room and opens on the big screen.
40. done (rules published 24 Dec with JasMehr's yes; he still has to try giving Pro signed in as himself) "Couldn't give Pro: Missing or insufficient permissions" when giving someone Pro
41. done The main screen should be camera on camera: when nothing plays, the other person big and you small on top
42. done "MAKE A NOTE TAKER" "IN THE APP": a notes panel inside the room, for jotting during the call or the movie
43. done "IF I AM SCREENSHARING WHY CANT EVERYONE SEE IT": find who misses a shared screen and why, so everyone gets it
44. done "WHY IT NOT LOCKED TO THE SCREENSHARE": a share takes the main screen for everyone, also over a movie
45. done "Do one thing add a turn off all graphics everything off": one switch in Settings, Look, and a button on the start page. Backdrop, glass, glows, animation, creatures, visualizer, ambient light and fun camera effects all stop, on that device only.
46. done From the netbook chat, passed on for JasMehr: very weak computers start with graphics off, and every panel can be used at 1024x600 (Settings ran under the call bar).
47. done "WHOEVER HAS VISUALLISER ON EVERYOYE CAN CONTROL IT AND GIVE OPTION IF THEY WANNA LET IT BE CONTROLED BY EVERYONE AND HAVE THE MUSIC LIBRARY AND SERCH" (whoever turns it on runs it, everyone controls it unless they switch that off, music menu with search)
48. done "popout without movie should work to" (works alone, with cameras only and with the visualizer)
49. done "big screen cam should pop out always to be on screen they arent oding it" (cameras always show on Big screen, whatever is on)

## Blocked on JasMehr
- Republish firestore.rules in the Firebase console.
- One real test payment (month plan), then refund it.
- Optional: Metered relay keys (METERED_DOMAIN, METERED_API_KEY) in Vercel.

---
# OnePieceIt: what is being built (started 21 Dec 2026)

Status: todo / doing / done (commit) / blocked (what is needed)

1. done  Privacy check: is anyone recorded, where does video go, what the AI watches. Then a privacy page on the site.
2. done  Walk-in guard: explain how it works, make it steadier and less jumpy, clear on/off.
3. done  Big picture mode: no automatic switch, cameras on by default, hidden people stay hidden.
4. done  Wi-Fi strength of each person, visible to everyone.
5. done  Why people drop out and rejoin, and why joining fails sometimes: find out and fix what can be fixed.
6. done  8-ball pool by camera: steadier hand tracking.
7. done  3-day free Pro trial for new people.
8. done  Razorpay payments that turn on Pro.
9. done  Loophole check on Pro, trial, gifts and payments.
   Note: tests/movie-start.mjs has 2 old failures (friend frames stall at 9, bar seek) that also fail on the live site before this change.
   Note: tests/e2e.mjs used to crash or hang after "friend presses play". Cause found 23 Dec: two people shared one test browser and starved each other's video. Each now has their own.

## Blocked on JasMehr
- Relay server for calls (fixes "can't join" on strict Wi-Fi and mobile data): free Metered account at metered.ca (no card, 20 GB a month). In Vercel, set METERED_DOMAIN (like yourname.metered.live) and METERED_API_KEY. api/turn.js already uses them.
- Pro gifts: republish firestore.rules in the Firebase console.
- Razorpay: all keys are in Vercel. Do one real month payment and refund it to test.

## Loophole check (21 Dec)
Fixed:
- Razorpay: an approved but uncollected payment no longer gives Pro. It is collected first.
- Razorpay: a refund takes the bought time back (webhook event payment.refunded).
- Prices are set on the server, and the amount, currency, order and buyer are re-read from Razorpay. The page cannot change the price.
- A free trial no longer switches Pro on for the whole room.
Already safe:
- Codes: the public list holds slow hashes, and claim ids need the code itself, so nobody can claim a code they don't have.
- Gifts: claimed once, by one account. Paid Pro and trial starts: only the server or a write-once rule can set them.
Open, by design (tell me if you want any closed):
- Someone signed out can get a new 3-day trial by clearing site data or using a private window. Closing it means requiring sign-in for the trial.
- OnePieceIt runs in the browser and peer to peer, so a person who knows browser dev tools can switch Pro features on for themselves. Every client-side app has this. Keeping money flowing through Razorpay is what matters, and that part is checked on the server.
50. done (9153932 and the commit after) "I am gonna be making this website public in the next 10 hours for over 100,000 users, and I am gonna be making this as an app. Find all the bugs and fix all of them till then."
51. done "pool shoots are off also add diffrent pop tables and wisehes dont need to be said they are just counted"
52. done "sank white after the eight should have a better name"
53. done "add memeroy game connect 4 add car racing add teaching stocks add chess douoliggi type teaching" (memory game, Connect 4, car racing, stocks lessons with pretend money and no advice, chess taught in small steps)
54. done "add the option to turn on waiting room each time someo joins"

55. done "add theo otipn t oconnect ai for note taking", then "try mus" "emuse" (Muse first)
56. done "keep a tally of the scroe from each game in the gaming section so tat it becomes fun and change up the connect four colors they arent distint enough and better sounds and looking of the coins"
57. done "the scorring in the point shoot is very bad" (Pinch Shot) "the eight ball pool sucks the ball in rather than them falling" "add more games" "add better backdrops in games"
58. done "there is still alot of bugs" (hunt through the games and the room, fix what turns up; ask which ones they hit) Found and fixed: the downloads list showed the old list for a moment, the die moved while waiting to be tapped. The rest of the hunt passed.
59. done "make the coin purple as rupanzel reffren" (the blue Four in a Row coin: purple with a golden flower)
60. done "in fullscreen i cant press buttons"
61. done "learn scribble it and build it then make paper io" (study skribbl.io and bring Sketch It up to it; then a land-grabbing game like Paper.io, own name and look)
62. done "make the guide lines smallrer" (Eight Ball: the aiming lines, shorter and thinner)
63. done "change tablre for everyone" (Eight Ball: picking a table changes it on every screen in the game)
64. done "the game paper io is lagging alot" (Land Grab: find the lag, alone and in a room, and fix it)
65. done "full screen is very difficut" (getting a game into full screen and playing in it has to be one easy press)
66. done "shift the winner to have the other persons totall domain" (Land Grab: knock someone out and all their land becomes yours)
67. done "the game ist oo fast also" (Land Grab: slower boats for everyone)
68. done "i added it to the site" (ExpressTURN relay: used by the site, tests/relay.mjs proves it)
69. done "can u add a way where it onyl uses when it detects that this can cant happen without the relay"
70. done "the logo should takee u to the home the scre"
71. done "ALSO halfo f the things dont auto hide"
72. done "the audio make an otion to make it crisp"
73. done "the option to add free note takers"
74. done "also improve all gaming all visuals and all of it so that pople can use it eari" (easier to use)

75. done "I dont like this that much. Can we revert it back to how it was looking? you can add the buttons, but keep the look the same. Right now it looks very bulky" (the call bar: slim icon buttons again, Share screen and Games stay in it)
76. done "only when movies can pop up or a screen share pops up. When nobody is in the meet except you, the whole screen should be the only person in the meet, not the fact that you can add movies there" (alone: your camera fills the screen, no Add a movie card until asked)
77. done "when someone logs in with an email, the name should automatically come from the email, and then they should be allowed to change their name"
78. done "the host should have an option. If someone has kept special names, the host can just keep their starting from the email, the names saved in the Gmail" (host switch: show account names)
79. done "scheduling a meeting should also be an option"
80. done "this is not how full scren was look at others make it that way" (full screen game: the camera column wastes a strip; the game fills the whole screen edge to edge and the cameras float small on top)
81. done "the game isnt like the old one" (read as: Land Grab should look and feel like the real paper.io kind of game)
82. done "now do slitther .io" (a slither.io kind of game, own name and look)
83. done "in the draw game add custom words categories"
84. done (private item, see the private notes)
85. done "also i need to ajust cam size when i n full screen" (drag handle on the camera strip in full screen games, size remembered)
86. done (private item, see the private notes)
87. done (private item, see the private notes)
88. done (private item, see the private notes)
89. done (private item, see the private notes)
90. done "the full screen setting of cam size should hold"
91. done (private item, see the private notes)
92. done (private item, see the private notes)
93. done (private item, see the private notes)
94. done (private item, see the private notes)
95. todo "also the disconnecting a lot has started for some reason"
96. done (private item, see the private notes)
97. done (private item, see the private notes)
98. todo (private item, see the private notes)
99. done "the person who makes the room has the control; if he is not there the people in the room gain control of the room, but when he rejoins control shifts back to him"
100. todo "the direct serve connections does not get activated when needed" (relay fallback does not switch on when a direct link fails; same as 95)
