# OnePieceIt sweep, 2 January 2027

Branch `sweep/bugs-security`. Nothing here is live until it is merged and deployed.

## Decisions for JasMehr
1. Merge and deploy? Recommended today: payments are live, and fix 1 is a free Pro for good loophole.
2. Paid days now count from the moment of payment, not from when the site confirms it. Normally that is seconds apart. OK?
3. Anyone can call the YouTube search address and use up the free daily searches (about 100 new searches a day). Limit it, or leave it?

## Fixed, each proved first
| # | Problem | Proof |
|---|---|---|
| 1 | One paid order, sent in again without its receipt, gave a fresh 30 days every time. Part refunded orders worked again too. | `tests/pay-api.mjs`: 4 checks failed before, 29 of 29 now |
| 2 | A web page sent as a "movie" ran as part of the site if someone in the room opened its stream address. It could act as that person, including their sign-in. | `tests/stream-safe.mjs`: 3 failed before, 4 of 4 now |
| 3 | While the link helper runs, another website could use it to read addresses on this PC and the home network. | `tests/helper-safe.mjs`: read a stand-in router page before, 5 of 5 now |
| 4 | A payment that came in late (slow UPI), or was checked from the wrong Google account or after the sign-in ran out, was forgotten: paid, but no Pro. It is now asked about for 3 days. | `tests/pay-recover.mjs`: 3 failed before, 6 of 6 now |
| 5 | People still in the waiting room received the room's chat, and the room received theirs. | `tests/waiting-chat.mjs`: 2 failed before, 6 of 6 now |
| 6 | If every piece of a movie failed at once (a network blip), the download could stop until something else changed in the room. | `tests/download-retry.mjs`: 0 of 6 pieces came before, all 6 now |

## Found, not fixed
- Someone with an edited copy of the site can still get cameras and the movie from the waiting room. `DECISIONS.md` already accepts this: the waiting room relies on honest browsers.
- Receipts already stretched with loophole 1 keep their end date until that person's next purchase or refund.
- If the person who last pressed play has a very slow connection, others may drift for up to 20 seconds (`refreshClock` in `src/main.ts`). Seen by reading, not proved.
- `tests/pro.mjs` stops at 10 of 11 with a timeout. It does the same on the version before this sweep.
- `npm audit` lists 4 high warnings, all from a server part inside Firebase that the browser build does not use as far as I can tell.

## Checked and fine
Sign-in checks, signed receipts, database rules, Pro gifts, text shown from other people, game messages, the desktop app's settings and its JARVIS link. No leaked private keys matched in the git history (the Firebase web key is public by design).
Speed: front page main script 141 KB compressed; watching a movie keeps the page about 8 percent busy. No change needed.

## Not checked
A real Razorpay payment, a real Google sign-in, phones and TVs, and the games' own rules.
