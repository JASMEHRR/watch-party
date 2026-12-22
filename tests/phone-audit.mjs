// Phone audit: screenshots of every screen at 390 px, plus automatic checks for sideways scroll,
// covered or tiny buttons and tiny text. Usage: node tests/phone-audit.mjs [siteUrl]
import { launch, givePro, steadyControls, waitFor, sleep } from './helpers.mjs';
const site = process.argv[2] || 'http://localhost:4173/';
const OUT = 'E:/imp/scratch/watch-party/phone/';
const b = await launch();
const phone = async (pro) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, permissions: ['camera', 'microphone'] });
  if (pro) await givePro(ctx);
  await steadyControls(ctx);
  // The front page and the first-time walkthrough have their own tests
  await ctx.addInitScript(() => { localStorage.setItem('opi-been', '1'); localStorage.setItem('opi-tour-seen', '1'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  return p;
};
const audit = (p, label) =>
  p.evaluate((label) => {
    const out = [];
    const vw = innerWidth, vh = innerHeight;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px)`);
    const top = [...document.querySelectorAll('dialog[open]')].pop() || document;
    const visible = (el) => {
      const shut = el.closest('details:not([open])');
      if (shut && el.parentElement !== shut) return false;
      if (el.closest('[inert]')) return false;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    };
    for (const el of top.querySelectorAll('button, a[href], summary, select, input:not([type=hidden]), [role=tab]')) {
      if (!visible(el) || el.closest('[hidden]') || el.closest('.toast')) continue;
      const r = el.getBoundingClientRect();
      const name = (el.id ? '#' + el.id : '') + ' ' + (el.getAttribute('aria-label') || el.textContent || el.placeholder || el.type || '').trim().slice(0, 30);
      if (r.right > vw + 1 || r.left < -1) out.push(`off screen: ${name} (${Math.round(r.left)}..${Math.round(r.right)})`);
      const small = el.type === 'checkbox' || el.type === 'radio' ? false : Math.min(r.width, r.height) < 30;
      if (small) out.push(`small tap target: ${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      const cx = Math.min(Math.max(r.left + r.width / 2, 1), vw - 1), cy = Math.min(Math.max(r.top + r.height / 2, 1), vh - 1);
      const hit = document.elementFromPoint(cx, cy);
      if (hit && !el.contains(hit) && !hit.contains(el) && !(el.labels && [...el.labels].some((l) => l.contains(hit))) && !hit.closest('.toast')) {
        const by = (hit.id ? '#' + hit.id : hit.className?.toString().split(' ')[0] || hit.tagName).slice(0, 30);
        out.push(`covered: ${name} by ${by}`);
      }
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible' && el.tagName !== 'INPUT') out.push(`text cut off: ${name}`);
    }
    for (const el of top.querySelectorAll('p, span, label, strong, h1, h2, h3, li, small, div')) {
      if (!visible(el) || el.closest('[hidden]') || el.closest('.toast') || !el.childNodes.length) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11) out.push(`tiny text ${fs}px: "${el.textContent.trim().slice(0, 30)}"`);
    }
    return [...new Set(out)].map((x) => `${label}: ${x}`);
  }, label);
const clearToasts = (p) => p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
const shot = async (p, name) => {
  await sleep(500);
  await clearToasts(p);
  for (const line of await audit(p, name)) console.log(line);
  await p.screenshot({ path: OUT + name + '.png' });
};
try {
  const cap = await phone(true);
  await cap.goto(site);
  await cap.waitForSelector('#name-input');
  await shot(cap, '01-lobby');
  await cap.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await shot(cap, '02-lobby-bottom');
  await cap.evaluate(() => scrollTo(0, 0));
  await cap.fill('#name-input', 'Cap');
  await cap.uncheck('#cam-check');
  await cap.uncheck('#mic-check');
  await cap.click('#lobby-btn');
  await cap.waitForSelector('#app:not([hidden])');
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await phone(false);
  await friend.goto(cap.url());
  await friend.waitForSelector('#name-input');
  await shot(friend, '03-invited-lobby');
  await friend.fill('#name-input', 'Sam');
  await friend.click('#lobby-btn');
  await friend.waitForSelector('#app:not([hidden])');
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);
  await sleep(2500);
  await shot(cap, '04-room-empty');
  await shot(friend, '05-room-friend');
  await cap.setInputFiles('#file-input', 'E:/imp/scratch/watch-party/test.mp4');
  await waitFor(() => cap.$eval('#player', (v) => v.readyState >= 2), 30000);
  await sleep(1500);
  await shot(cap, '06-room-movie');
  await waitFor(() => friend.$eval('#player', (v) => v.readyState >= 2), 60000);
  await sleep(1000);
  await shot(friend, '07-room-movie-friend');
  await cap.click('#chat-fab');
  await sleep(600);
  await shot(cap, '08-chat');
  await cap.click('#chat-fab').catch(() => cap.keyboard.press('Escape'));
  await sleep(400);
  await cap.click('#people-fab');
  await sleep(600);
  await shot(cap, '09-people');
  await cap.click('#people-fab').catch(() => undefined);
  await sleep(400);
  await cap.evaluate(() => (document.getElementById('more-menu').open = true));
  await shot(cap, '16-more');
  await cap.click('.more-pop [data-press="movie-menu-btn"]');
  await sleep(500);
  await shot(cap, '10-movie-menu');
  await cap.click('#browse-btn');
  await sleep(1500);
  await shot(cap, '11-find-movie');
  await cap.evaluate(() => document.getElementById('browse-sheet').close());
  await cap.evaluate(() => document.getElementById('pro-btn').click());
  await sleep(600);
  await shot(cap, '12-pro');
  await cap.evaluate(() => document.getElementById('pro-sheet').close());
  await cap.evaluate(() => { document.getElementById('settings').open = true; });
  await sleep(400);
  await shot(cap, '13-settings');
  await cap.evaluate(() => document.getElementById('downloads-btn').click());
  await sleep(900);
  await shot(cap, '14-downloads');
  await cap.evaluate(() => document.getElementById('downloads-sheet').close());
  await cap.evaluate(() => document.getElementById('invite-btn').click());
  await sleep(600);
  await shot(cap, '15-invite');
  await cap.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    document.getElementById('settings').open = false;
    document.getElementById('more-menu').open = true;
  });
  await cap.click('.more-pop [data-press="fx-menu"]');
  await sleep(600);
  await shot(cap, '17-effects');
  await cap.evaluate(() => {
    document.getElementById('fx-menu').open = false;
    document.getElementById('tour-room-btn').click();
  });
  await sleep(700);
  await shot(cap, '18-walkthrough');
  console.log('looked at 18 screens');
} catch (e) {
  console.log('crashed', e.message.split('\n')[0]);
} finally {
  await b.close();
}
