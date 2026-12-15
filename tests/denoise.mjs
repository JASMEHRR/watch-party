// AI noise removal (Pro): the cleaned mic goes into the call, mute and the switch work, leaving frees the mic.
//   node tests/denoise.mjs http://localhost:4173/
import { launch, person, join, sleep, waitFor } from './helpers.mjs';
const URL_ = process.argv[2] || 'http://localhost:4173/';
let passed = 0, total = 0;
const b = await launch();
const ok = (n, v) => { total++; if (v) passed++; console.log(v ? 'ok  ' : 'FAIL', n); };
try {
  const a = await person(b, 'a');
  await join(a, 'Cap', URL_, { cam: false, mic: true });
  await waitFor(() => a.$eval('#status', (e) => e.textContent.includes('captain')));
  const mic = () => a.evaluate(() => window.opiMic());
  ok('Pro mic is cleaned by default', !!(await waitFor(async () => (await mic()).denoised, 15000)));
  // Mute and unmute act on the cleaned mic
  await a.click('#mic-btn'); await sleep(400);
  ok('mute turns the cleaned mic off', (await mic()).tracks[0]?.includes(':off:clean'));
  await a.click('#mic-btn'); await sleep(400);
  ok('unmute turns it back on', (await mic()).tracks[0]?.includes(':on:clean'));
  // Switch off: the raw mic goes back into the call
  await a.$eval('#denoise-check', (e) => e.click());
  ok('switching it off sends the raw mic again', !!(await waitFor(async () => { const m = await mic(); return !m.denoised && m.tracks[0]?.startsWith('live:on:raw'); }, 5000)));
  await a.$eval('#denoise-check', (e) => e.click());
  ok('and back on', !!(await waitFor(async () => (await mic()).denoised, 10000)));
  // The captain turns it on for everyone: a friend who switched theirs off gets a cleaned mic
  const fr = await person(b, 'friend');
  await fr.context().addInitScript(() => localStorage.setItem('opi-denoise', 'off'));
  await join(fr, 'Friend', a.url(), { cam: false, mic: true });
  await waitFor(() => a.$eval('.tile', (x) => x.length === 2), 30000);
  ok("the friend's own switch is off", !(await fr.evaluate(() => window.opiMic())).denoised);
  await a.$eval('#denoise-all-check', (e) => e.click());
  ok("the captain's switch cleans the friend's mic", !!(await waitFor(async () => (await fr.evaluate(() => window.opiMic())).denoised, 15000)));
  ok('and the friend sees why, with their switch locked on', await fr.evaluate(() => !document.getElementById('denoise-all-note').hidden && document.getElementById('denoise-check').disabled));
  await a.$eval('#denoise-all-check', (e) => e.click());
  ok('turning it off gives the friend their own choice back', !!(await waitFor(async () => !(await fr.evaluate(() => window.opiMic())).denoised, 10000)));
  await fr.context().close();
  // Leaving closes the raw mic too (mic light off)
  await a.click('#leave-btn');
  await sleep(1500);
  const after = await a.evaluate(() => window.opiMic());
  ok('leaving releases the mic', after.denoised === false || after.raw === 'ended');
} finally { await b.close(); }
console.log(`${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
