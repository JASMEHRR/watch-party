// Cinema glass: the controls slide away while the movie plays, Resize freely, and no orb.
// Usage: node tests/cinema.mjs [url] [video]
import { launch, person, join, waitFor, makeChecker, sleep, openPeople } from './helpers.mjs';

const [url = 'http://localhost:4173/', videoPath = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const idle = (p) => p.evaluate(() => document.body.classList.contains('idle'));
const browser = await launch();
try {
  const cap = await person(browser, 'cap', { viewport: { width: 1280, height: 800 }, autohide: true });
  await cap.goto(url);
  check('the orb is gone', (await cap.$$('.orb, .orb-wrap')).length === 0);
  check('Calm motion is off unless chosen', !(await cap.evaluate(() => document.body.classList.contains('calm'))));
  check('Grand voyage is the default theme', (await cap.evaluate(() => document.body.dataset.theme)) === 'voyage');
  check('the sign-in box stays hidden until sign-in is set up', await cap.$eval('#pro-account', (e) => e.hidden));
  await join(cap, 'Cap', url, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  await cap.setInputFiles('#file-input', videoPath);
  await waitFor(() => cap.$eval('#player', (v) => v.readyState >= 2), 30000);

  // Paused: the controls stay
  await cap.mouse.move(500, 300);
  await sleep(4000);
  check('paused, the controls stay', !(await idle(cap)));

  // Playing: they go after 3 seconds of no movement, and come back on a move
  await cap.$eval('#player', (v) => {
    v.muted = true;
    return v.play();
  });
  await cap.mouse.move(520, 320);
  check('playing, the controls slide away', !!(await waitFor(() => idle(cap), 7000)));
  check('the top bar cannot be clicked while away', (await cap.$eval('.topbar', (e) => getComputedStyle(e).pointerEvents)) === 'none');
  await cap.mouse.move(600, 400);
  await sleep(800);
  check('moving the mouse over the movie keeps them hidden', await idle(cap));
  const vp = cap.viewportSize();
  await cap.mouse.move(vp.width / 2, vp.height - 30);
  const bodyHas = (k) => cap.evaluate((k) => document.body.classList.contains(k), k);
  check('pointing at the bottom edge brings the call bar back', !!(await waitFor(async () => !(await bodyHas('dock-rest')), 2000)));
  check('but not the top bar', await bodyHas('top-rest'));
  await cap.mouse.move(vp.width / 2, 20);
  check('pointing at the top edge brings the top bar back', !!(await waitFor(async () => !(await bodyHas('top-rest')), 2000)));
  await cap.mouse.move(600, 400);
  await waitFor(() => idle(cap), 7000);
  await cap.$eval('#player', (v) => v.pause());
  check('pausing brings them back', !!(await waitFor(async () => !(await idle(cap)), 2000)));

  // The setting turns it off
  await cap.click('#settings > summary');
  check('Hide controls while playing is on by default', await cap.$eval('#autohide-check', (e) => e.checked));
  await cap.click('#autohide-check');
  await cap.evaluate(() => (document.getElementById('settings').open = false));
  await cap.$eval('#player', (v) => v.play());
  await cap.mouse.move(500, 300);
  await sleep(4500);
  check('turned off, the controls stay while playing', !(await idle(cap)));
  await cap.$eval('#player', (v) => v.pause());
  await cap.click('#settings > summary');
  await cap.click('#autohide-check');
  await cap.evaluate(() => (document.getElementById('settings').open = false));

  // Cameras only: with the mouse resting on the cameras, the call bar and the chat column fold away
  await cap.selectOption('#layout-select', 'meet');
  await cap.mouse.move(400, 400);
  const restMeet = await waitFor(() => cap.evaluate(() => document.body.classList.contains('dock-rest')), 7000);
  check('Cameras only: the call bar hides with the mouse over the cameras', !!restMeet);
  const chatShown = () => cap.$eval('.chat-panel', (e) => getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).opacity === '1');
  check('Cameras only: the chat stays closed', !(await chatShown()));
  check('Cameras only: the top bar hides too', await cap.evaluate(() => document.body.classList.contains('top-rest')));
  check('Cameras only: the cursor stays visible', await cap.evaluate(() => !document.body.classList.contains('idle')));
  check('Cameras only: the chat button hides with the call bar', !!(await waitFor(() => cap.$eval('#chat-fab', (e) => getComputedStyle(e).visibility === 'hidden'), 2000)));
  const vpm = cap.viewportSize();
  await cap.mouse.move(vpm.width - 20, 420);
  await sleep(800);
  check('Cameras only: the right edge opens nothing', !(await chatShown()));
  await cap.mouse.move(vpm.width / 2, vpm.height - 30);
  check('Cameras only: the bottom edge brings the call bar and the chat button', !!(await waitFor(() => cap.$eval('#chat-fab', (e) => getComputedStyle(e).visibility === 'visible'), 2000)));
  const tileW = await cap.$eval('.tiles', (e) => e.getBoundingClientRect().width);
  await cap.click('#chat-fab');
  check('Cameras only: the button opens the chat', !!(await waitFor(chatShown, 2000)));
  await sleep(600);
  check('Cameras only: the cameras do not move when the chat opens', Math.abs((await cap.$eval('.tiles', (e) => e.getBoundingClientRect().width)) - tileW) < 2);
  await cap.fill('#chat-input', 'hello crew');
  await cap.press('#chat-input', 'Enter');
  await cap.mouse.move(400, 400);
  check('Cameras only: after sending, the chat folds away with the call bar', !!(await waitFor(async () => !(await chatShown()), 7000)));
  await cap.mouse.move(vpm.width / 2, vpm.height - 30);
  await waitFor(() => cap.$eval('#chat-fab', (e) => getComputedStyle(e).visibility === 'visible'), 2000);
  await cap.click('#chat-fab');
  await waitFor(chatShown, 2000);
  await cap.mouse.click(300, 300);
  check('Cameras only: clicking outside closes the chat', !!(await waitFor(async () => !(await chatShown()), 2000)));
  await cap.selectOption('#layout-select', 'big');

  // Another layout: never hides
  await cap.selectOption('#layout-select', 'classic');
  await cap.$eval('#player', (v) => v.play());
  await cap.mouse.move(500, 300);
  await sleep(4500);
  check('in other layouts the controls stay', !(await idle(cap)));
  const dockAway = () => cap.evaluate(() => document.body.classList.contains('dock-rest'));
  check('but the call bar slides away in any layout', await dockAway());
  check('the call bar cannot be clicked while away', (await cap.$eval('.dock', (e) => getComputedStyle(e).pointerEvents)) === 'none');
  check('the chat box on the movie hides with it', (await cap.$eval('.mini-chat-form', (e) => getComputedStyle(e).pointerEvents)) === 'none');
  await cap.mouse.move(560, cap.viewportSize().height - 30);
  check('and the bottom edge brings the call bar back', !!(await waitFor(async () => !(await dockAway()), 2000)));
  await cap.$eval('#player', (v) => v.pause());
  await cap.selectOption('#layout-select', 'big');

  // Resize freely: drag the side panel's edge
  await openPeople(cap);
  await cap.click('#crew-btn');
  const grip = await cap.waitForSelector('#side-grip', { state: 'visible' });
  // The panel slides in: take hold of its edge once it has stopped
  let box = await grip.boundingBox();
  await waitFor(async () => {
    await sleep(120);
    const now = await grip.boundingBox();
    const still = Math.abs(now.x - box.x) < 0.5;
    box = now;
    return still;
  }, 3000);
  const before = await cap.$eval('.side', (e) => e.getBoundingClientRect().width);
  await cap.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await cap.mouse.down();
  await cap.mouse.move(box.x - 120, box.y + box.height / 2, { steps: 6 });
  await cap.mouse.up();
  const after = await cap.$eval('.side', (e) => e.getBoundingClientRect().width);
  check('dragging the edge makes the side panel wider', after > before + 60);
  check('the width is remembered', (await cap.evaluate(() => localStorage.getItem('wp-side-w'))) !== null);
  check('the camera box can be resized', (await cap.$eval('.cam-float', (e) => getComputedStyle(e).resize)) === 'both');

  // Turning Resize freely off hides the handles
  await cap.click('#settings > summary');
  await cap.click('#resize-check');
  check('Resize freely off hides the edge handle', !(await cap.$eval('#side-grip', (e) => e.offsetParent !== null)));
  check('and fixes the camera box size', (await cap.$eval('.cam-float', (e) => getComputedStyle(e).resize)) === 'none');
  check('the choice is remembered', (await cap.evaluate(() => localStorage.getItem('opi-resize'))) === 'off');
  await cap.click('#resize-check');
  check('turning it back on shows the handle', await cap.$eval('#side-grip', (e) => e.offsetParent !== null));

  // Phone: the movie stays on top, nothing hides
  const phone = await person(browser, 'phone', { viewport: { width: 390, height: 844 } });
  await join(phone, 'Phone', cap.url(), { cam: false, mic: false });
  check('on a phone the movie is not fixed behind everything', (await phone.$eval('.stage', (e) => getComputedStyle(e).position)) !== 'fixed');
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
