// What a friend may ask of someone else's Spotify, and what comes back. No browser needed.
// Usage: node tests/music-rules.mjs
import { cleanAsk, slim, songIdOf, songLink, Turnstile } from '../src/music.ts';
import { makeChecker } from './helpers.mjs';

const { check, state } = makeChecker();
const id = 'a1B2c3D4e5F6g7H8i9J0kL';
const ok = [
  ['GET', '/me/playlists?limit=50'], ['GET', '/me/tracks?limit=50&offset=50'], ['GET', '/me/player/recently-played?limit=50'], ['GET', '/me/player/queue'],
  ['GET', '/search?type=track,artist&limit=8&q=rain'], ['GET', `/playlists/${id}/items?limit=50`], ['PUT', '/me/player/pause'], ['PUT', '/me/player/play'],
  ['PUT', '/me/player/shuffle?state=true'], ['POST', '/me/player/next'], ['POST', '/me/player/previous'], ['POST', `/me/player/queue?uri=spotify:track:${id}`],
];
check('everything the music menu needs is allowed', ok.every(([m, p]) => cleanAsk({ m, p })), ok.filter(([m, p]) => !cleanAsk({ m, p })).join(' | '));
const bad = [
  ['GET', '/me'], ['GET', '/me/player/devices'], ['GET', '/me/player'], ['GET', '/me/following'], ['GET', `/playlists/${id}`], ['GET', '/me/tracks/contains?ids=1'],
  ['DELETE', '/me/tracks'], ['PUT', '/me/tracks'], ['PUT', '/me/player'], ['PUT', '/me/player/volume?volume_percent=100'], ['POST', '/me/playlists'], ['POST', `/playlists/${id}/items`],
  ['POST', '/me/player/queue?uri=https://evil.example'], ['POST', '/me/player/queue'], ['GET', '//evil.example/me/tracks'], ['GET', '/me/tracks/../../me'], ['GET', 'https://evil.example/'], ['get', '/me/tracks'],
  ['GET', `/me/tracks?q=${'x'.repeat(700)}`], ['GET', '/me/tracks\n/me'], ['GET', '/me/playlists#x/me'],
];
check('nothing else is', bad.every(([m, p]) => !cleanAsk({ m, p })), bad.filter(([m, p]) => cleanAsk({ m, p })).join(' | '));
check('rubbish is refused', [null, undefined, 5, 'x', {}, { m: 'GET' }, { m: 'GET', p: 4 }, []].every((x) => cleanAsk(x) === null));
check('a device or anything unknown in the address is dropped', cleanAsk({ m: 'PUT', p: '/me/player/play?device_id=abc&x=1' })?.p === '/me/player/play');
const song = `spotify:track:${id}`;
const play = cleanAsk({ m: 'PUT', p: '/me/player/play', b: { uris: [song, 'https://evil.example', 4], offset: { uri: song }, position_ms: 9, junk: true } });
check('a pick keeps only real song links', JSON.stringify(play?.b) === JSON.stringify({ uris: [song], offset: { uri: song } }), JSON.stringify(play));
check('a pick with nothing real in it is refused', !cleanAsk({ m: 'PUT', p: '/me/player/play', b: { uris: ['x'] } }) && !cleanAsk({ m: 'PUT', p: '/me/player/play', b: 'x' }));
const lists = { href: 'secret', next: null, items: [{ name: 'Road', public: true, id: 'r', owner: { display_name: 'Sam', id: 'sam-login', external_urls: {} } }, { name: 'Private', public: false, id: 'p' }] };
const friend = JSON.stringify(slim(lists, true));
check('private playlists stay with their owner', friend.includes('Road') && !friend.includes('Private') && JSON.stringify(slim(lists, false)).includes('Private'));
check('nothing extra goes along', !/secret|external|sam-login/.test(friend), friend);
check('pictures: only the largest and smallest', slim({ images: [{ url: 'a' }, { url: 'b' }, { url: 'c' }] }, true).images.length === 2);
const t = new Turnstile(3);
check('one person can only ask so much at once', t.pass('a') && t.pass('a') && t.pass('a') && !t.pass('a') && t.pass('b'));
check('only our own song links count as free songs', songIdOf(songLink('LKKdO')) === 'LKKdO' && !songIdOf('https://api.audius.co.evil.example/v1/tracks/LKKdO/stream?app_name=OnePieceIt') && !songIdOf('https://example.com/a.mp3') && !songIdOf(undefined));
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
