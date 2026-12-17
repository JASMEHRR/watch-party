// Find a movie: free films search, pick, autoplay; YouTube fallback without the server function.
// Needs the internet (archive.org).  node tests/browse.mjs http://localhost:4173/
import { launch, person, join, sleep, waitFor } from './helpers.mjs';
const URL_ = process.argv[2] || 'http://localhost:4173/';
let passed = 0, total = 0;
const b = await launch();
const ok = (name, v) => { total++; if (v) passed++; console.log(v ? 'ok  ' : 'FAIL', name); };
try {
  const p = await person(b, 'p', { viewport: { width: 1440, height: 900 } });
  await join(p, 'JasMehr', 'http://localhost:4173/', { cam: false, mic: false });
  await waitFor(() => p.$eval('#status', (e) => e.textContent.includes('captain')));
  await p.click('.site-btn >> text=Free movies');
  ok('panel opens', await waitFor(() => p.$eval('#browse-sheet', (d) => d.open), 3000));
  ok('free films listed', !!(await waitFor(() => p.$$eval('.browse-item:not(.skeleton)', (l) => l.length >= 6), 20000)));
  await p.fill('#browse-input', 'charlie chaplin');
  await p.press('#browse-input', 'Enter');
  ok('search finds films', !!(await waitFor(() => p.$$eval('.browse-item:not(.skeleton)', (l) => l.length >= 1), 20000)));
  console.log('first:', await p.$eval('.browse-item .browse-title', (e) => e.textContent));
  await p.click('.browse-item:not(.skeleton)');
  ok('panel closes on pick', !!(await waitFor(async () => !(await p.$eval('#browse-sheet', (d) => d.open)), 20000)));
  ok('movie set', !!(await waitFor(() => p.evaluate(() => !!document.getElementById('player').dataset.movie), 30000)));
  ok('plays by itself', !!(await waitFor(() => p.$eval('#player', (v) => !v.paused && v.currentTime > 0.3), 40000)));
  // YouTube tab without the server function: clear fallback
  await p.click('#movie-menu-btn');
  await p.click('#browse-btn');
  ok('Find another movie opens the panel during a movie', !!(await waitFor(() => p.$eval('#browse-sheet', (d) => d.open), 3000)));
  await p.click('.browse-tabs [data-src=youtube]');
  await p.fill('#browse-input', 'lofi');
  await p.press('#browse-input', 'Enter');
  ok('youtube fallback note', !!(await waitFor(() => p.$eval('#browse-note', (e) => !e.hidden && e.textContent.includes('copy a video')), 8000)));
} finally { await b.close(); }
console.log(`${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
