// Words for the made-up song in the pictures and the film, so no real song's lyrics end up in them.
const LINES = ['Lights on the harbour, one by one', 'We are leaving with the sun', 'Hold the line and pull it tight', 'We will cross the sea tonight', 'Every star is on our side', 'Every wave a slower ride', 'Leave the kettle, bring the crew', 'There is room on deck for you'];
const stamp = (s) => `[${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.00]`;
export async function ourWords(page) {
  const syncedLyrics = Array.from({ length: 60 }, (_, i) => `${stamp(i * 3)} ${LINES[i % LINES.length]}`).join('\n');
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route('https://lrclib.net/**', (r) => r.fulfill({ json: r.request().url().includes('/search') ? [{ syncedLyrics, duration: 180 }] : { syncedLyrics }, headers }));
}
