// AI for the notes: connect one with a key (Muse, Gemini, Claude, ChatGPT) and it writes notes from what was typed.
//   node tests/ai-notes.mjs [siteUrl]
import { launch, person, join, makeChecker } from './helpers.mjs';
import { shots, speech, asked, answer, fakeAis, list, until, text, connect, KEY } from './ai-stand-ins.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browsers = [await launch()];

try {
  const mei = await person(browsers[0], 'mei', { viewport: { width: 1366, height: 768 }, init: speech, pro: false });
  await fakeAis(mei);
  await join(mei, 'Mei', siteUrl);
  await mei.click('#more-menu > summary');
  await mei.click('#notes-btn');

  // Connecting
  check('it starts with the free writer, ready to use', (await text(mei, '#notes-ai')).trim() === 'Free notes' && (await mei.isVisible('#notes-write')));
  await mei.click('#notes-ai');
  check('the free one is picked first and asks for no key', (await mei.getAttribute('#ai-pick [data-ai="free"]', 'aria-pressed')) === 'true' && !(await mei.isVisible('#ai-key')));
  await mei.screenshot({ path: `${shots}/ai-sheet.png` });
  await connect(mei, 'muse', 'short');
  check('half a key is refused without asking anyone', /whole key/.test(await text(mei, '#ai-says')) && asked.length === 0);
  await connect(mei, 'muse', 'wrong-key-0123456789');
  check('a wrong key is said plainly', await until(async () => /does not know this key/.test(await text(mei, '#ai-says'))));
  await connect(mei, 'muse', KEY);
  check('a good key connects', await until(async () => !(await mei.isVisible('#ai-sheet')) && (await text(mei, '#notes-ai')).trim() === 'Muse'));
  check('it takes the newest Muse Spark, not the one that trains on you', await mei.evaluate(() => { const a = JSON.parse(localStorage.getItem('opi-ai')); return a.model === 'muse-spark-1.3' && !a.models.some((m) => /contributor|image/.test(m)); }));

  // Typed notes
  await mei.click('#notes-write');
  check('with nothing written it says so and asks no one', !asked.some((a) => a.path.includes('chat')));
  await mei.fill('#notes-input', 'my secret plan');
  await mei.press('#notes-input', 'Enter');
  await mei.click('#notes-panel [data-side="all"]');
  await mei.fill('#notes-input', 'film night friday');
  await mei.press('#notes-input', 'Enter');

  await mei.click('#notes-write');
  check('Muse writes the notes', await until(async () => (await list(mei)).some((t) => t.includes('Kai brings popcorn'))));

  // Only what is new
  await mei.fill('#notes-input', 'moved to saturday');
  await mei.press('#notes-input', 'Enter');
  answer.reply = 'It moved to Saturday.';
  let n = asked.length;
  await mei.click('#notes-write');
  await until(async () => (await list(mei)).includes('It moved to Saturday.'));
  check('the second time it gets only what is new', /moved to saturday/.test(asked[n].body) && !/film night friday|popcorn/.test(asked[n].body.split('----------')[1]));

  // The other three, and trouble
  await mei.click('#notes-panel [data-side="mine"]');
  for (const [id, name, host, model] of [['gemini', 'Gemini', 'generativelanguage.googleapis.com', 'gemini-3.8-flash'], ['claude', 'Claude', 'api.anthropic.com', 'claude-opus-5-6'], ['chatgpt', 'ChatGPT', 'api.openai.com', 'gpt-5.4-mini'], ['groq', 'Groq', 'api.groq.com', 'openai/gpt-oss-120b'], ['openrouter', 'OpenRouter', 'openrouter.ai', 'google/gemma-4-31b-it:free']]) {
    await connect(mei, id, KEY);
    await until(async () => !(await mei.isVisible('#ai-sheet')));
    answer.reply = `Notes by ${name}.`;
    n = asked.length;
    await mei.click('#notes-write');
    const ok = await until(async () => (await list(mei)).includes(`Notes by ${name}.`));
    const a = asked[n];
    check(`${name} works too`, ok && a.host === host && (a.body + a.path).includes(model), a && `${a.host}${a.path}`);
    if (id === 'gemini') check('no key in the address', asked.every((x) => !x.path.includes(KEY)));
  }
  answer.status = 429;
  await mei.click('#notes-write');
  check('out of credit is said plainly', await until(() => mei.$$eval('.toast', (t) => t.some((x) => /out of credit/.test(x.textContent)))));
  answer.status = 200;

  // After a reload, without a key, and disconnecting
  await mei.click('#notes-ai');
  await mei.context().grantPermissions(['clipboard-read', 'clipboard-write', 'camera', 'microphone']);
  await mei.click('#ai-pick [data-ai="muse"]');
  await mei.click('#ai-paste');
  check('without a key: copied, and Muse opens', await until(async () => /my secret plan/.test(await mei.evaluate(() => navigator.clipboard.readText())) && (await mei.evaluate(() => window.opened[0])) === 'https://www.meta.ai/'));
  await mei.click('#ai-pick [data-ai="openrouter"]');
  await mei.screenshot({ path: `${shots}/ai-linked.png` });
  await mei.click('#ai-off');
  check('Disconnect removes the key', !(await mei.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes(KEY) && (await text(mei, '#notes-ai')).trim() === 'Free notes');
  await mei.click('#ai-pick [data-ai="muse"]').catch(() => mei.click('#notes-ai').then(() => mei.click('#ai-pick [data-ai="muse"]')));
  await mei.uncheck('#ai-keep');
  await connect(mei, 'muse', KEY);
  await until(async () => !(await mei.isVisible('#ai-sheet')));
  check('not remembered: kept for this tab only', await mei.evaluate(() => !localStorage.getItem('opi-ai') && !!sessionStorage.getItem('opi-ai')));

} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  console.log(`\n${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
