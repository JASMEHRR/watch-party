// Settings menu: tabs show one section at a time, and the AI features switch turns every AI feature off and back.
// node tests/settings-menu.mjs [site]
import { launch, person, join, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const a = await person(browser, 'A', { realTabs: true });
  await join(a, 'A', siteUrl, { cam: false, mic: false });
  await a.click('#settings > summary');
  await sleep(300);
  const visible = () => a.$$eval('.settings-sec', (els) => els.filter((e) => !e.hidden).map((e) => e.dataset.sec));
  check('opens on Layout only', JSON.stringify(await visible()) === '["layout"]');
  await a.click('.settings-tab[data-sec="ai"]');
  check('AI features tab shows only that section', JSON.stringify(await visible()) === '["ai"]');
  await a.screenshot({ path: 'E:/imp/scratch/watch-party/shots/settings-ai.png' });
  await a.check('#guard-check').catch(() => undefined);
  await a.selectOption('#sleep-select', '5').catch(() => undefined);
  const before = await a.evaluate(() => [document.getElementById('guard-check').checked, document.getElementById('sleep-select').value]);
  await a.click('#ai-check');
  await sleep(400);
  const off = await a.evaluate(() => [document.getElementById('guard-check').checked, document.getElementById('sleep-select').value, document.getElementById('denoise-check').checked, document.getElementById('fx-vanish-check').checked]);
  check('AI off turns guard, sleep, noise removal and vanish off', JSON.stringify(off) === '[false,"off",false,false]', JSON.stringify(off));
  check('AI off is remembered', (await a.evaluate(() => localStorage.getItem('opi-ai'))) === 'off');
  await a.click('#ai-check');
  await sleep(400);
  const back = await a.evaluate(() => [document.getElementById('guard-check').checked, document.getElementById('sleep-select').value]);
  check('AI on brings back what was set', JSON.stringify(back) === JSON.stringify(before), `${JSON.stringify(before)} vs ${JSON.stringify(back)}`);
  await a.click('.settings-tab[data-sec="look"]');
  check('Look tab has the theme picker', await a.isVisible('#theme-select'));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
