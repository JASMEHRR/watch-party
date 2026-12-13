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
