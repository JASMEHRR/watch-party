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
9. doing Loophole check on Pro, trial, gifts and payments.
   Note: tests/movie-start.mjs has 2 old failures (friend frames stall at 9, bar seek) that also fail on the live site before this change.
   Note: tests/e2e.mjs now crashes the test browser right after "friend presses play" on every version, including the one from before 21 Dec, so it is the test machine, not the site.

## Blocked on JasMehr
- Relay server for calls (fixes "can't join" on strict Wi-Fi and mobile data): free Metered account at metered.ca (no card, 20 GB a month). In Vercel, set METERED_DOMAIN (like yourname.metered.live) and METERED_API_KEY. api/turn.js already uses them.
- Pro gifts: republish firestore.rules in the Firebase console.
- Razorpay: keys and webhook secret in Vercel (see chat).
