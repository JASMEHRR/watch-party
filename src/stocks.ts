// Stock School: how shares work in small lessons, and a practice market with made-up companies.
import { $, knock, good, bad, soundButton, newSeed, load, save } from './gamekit';
import { connect, type GameLink } from './gamelink';
import { Course } from './learn';
import { UNITS } from './stocks-lessons';
import { Market, COMPANIES, FUND, FEE, CASH, isSaved } from './market-engine';
import { backdrop } from './gamescene';

backdrop('city');

const rupee = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });
const part = (v: number) => {
  const r = Math.round(v * 1000) / 10;
  return `${r > 0 ? '+' : ''}${(r || 0).toFixed(1)}%`;
};
const tone = (v: number) => (v >= 0.0005 ? 'up' : v <= -0.0005 ? 'down' : '');

// ---------- Pictures ----------
interface LineOptions {
  /** Lowest value on the side; otherwise it fits the prices. */
  from?: number;
  to?: number;
  w?: number;
  h?: number;
  dots?: boolean;
  /** A dashed line across, with its name. */
  at?: { v: number; name: string };
  plain?: boolean;
}
const COLOR = '#7fc8ff';
function line(sets: number[][], o: LineOptions = {}): string {
  const { w = 460, h = 260 } = o;
  const all = sets.flat().concat(o.at ? [o.at.v] : []);
  const low = o.from ?? Math.min(...all);
  const high = Math.max(o.to ?? Math.max(...all), low + 0.01);
  const pad = { l: 58, r: 12, t: 14, b: 14 };
  const X = (i: number, n: number) => pad.l + (i / Math.max(1, n - 1)) * (w - pad.l - pad.r);
  const Y = (v: number) => h - pad.b - ((v - low) / (high - low)) * (h - pad.t - pad.b);
  const marks = [low, (low + high) / 2, high];
  const name = (v: number) => `₹${v >= 1000 ? Math.round(v).toLocaleString('en-IN') : v >= 100 ? Math.round(v) : Number(v.toFixed(1))}`;
  return (
    `<svg viewBox="0 0 ${w} ${h}" class="plot" role="img" aria-label="Price from ${name(sets[0][0])} to ${name(sets[0][sets[0].length - 1])}">` +
    marks.map((v) => `<path class="grid" d="M${pad.l} ${Y(v)}H${w - pad.r}"/><text x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end">${name(v)}</text>`).join('') +
    (o.at ? `<path class="mine" d="M${pad.l} ${Y(o.at.v)}H${w - pad.r}"/><text class="mine-name" x="${pad.l + 4}" y="${Y(o.at.v) - 6}">${o.at.name}</text>` : '') +
    sets.map((s, k) => `<path class="price" style="stroke:${k ? '#ffb37a' : COLOR}" d="M${s.map((v, i) => `${X(i, s.length).toFixed(1)} ${Y(v).toFixed(1)}`).join('L')}"/>`).join('') +
    (o.dots ? sets[0].map((v, i) => `<circle class="dot" data-i="${i}" cx="${X(i, sets[0].length)}" cy="${Y(v)}" r="6"/>`).join('') : '') +
    '</svg>'
  );
}
const two = (a: string, b: string, names: [string, string]) => `<div class="two"><figure>${a}<figcaption>${names[0]}</figcaption></figure><figure>${b}<figcaption>${names[1]}</figcaption></figure></div>`;
function bars(list: { name: string; v: number }[]): string {
  const top = Math.max(...list.map((x) => x.v));
  const w = 460 / list.length;
  return `<svg viewBox="0 0 460 260" class="plot">${list
    .map((x, i) => {
      const h = (x.v / top) * 190;
      return `<rect x="${i * w + w * 0.18}" y="${230 - h}" width="${w * 0.64}" height="${h}" rx="5" fill="${i === 0 || list.length > 2 ? COLOR : '#ffb37a'}"/><text x="${i * w + w / 2}" y="${222 - h}" text-anchor="middle">${rupee.format(x.v)}</text><text x="${i * w + w / 2}" y="250" text-anchor="middle">${x.name}</text>`;
    })
    .join('')}</svg>`;
}
function picture(name: string, host: HTMLElement): void {
  const [kind, data] = name.split(':');
  const sets = data.split('|').map((s) => s.split(',').map(Number));
  const a = sets[0];
  if (kind === 'line') host.innerHTML = line([a]);
  else if (kind === 'two') {
    const low = Math.min(...sets.flat());
    const to = Math.max(...sets.flat());
    host.innerHTML = two(line([sets[0]], { w: 260, h: 220, from: low, to }), line([sets[1]], { w: 260, h: 220, from: low, to }), ['The first', 'The second']);
  } else if (kind === 'scale') host.innerHTML = two(line([a], { w: 260, h: 220, from: 0, to: 130 }), line([a], { w: 260, h: 220 }), ['The first', 'The second']);
  else if (kind === 'pie') {
    const turn = (a[0] / 100) * Math.PI * 2;
    host.innerHTML = `<svg viewBox="0 0 260 260" class="plot round"><circle cx="130" cy="130" r="112" fill="rgba(255,255,255,.16)"/><path d="M130 130V18A112 112 0 ${turn > Math.PI ? 1 : 0} 1 ${130 + 112 * Math.sin(turn)} ${130 - 112 * Math.cos(turn)}z" fill="${COLOR}"/><text x="130" y="196" text-anchor="middle" class="big">${a[0]}%</text></svg>`;
  } else if (kind === 'candle') {
    const [open, high, low, close] = a;
    const Y = (v: number) => 24 + ((high - v) / (high - low)) * 210;
    const c = close >= open ? '#5fc792' : '#f0806f';
    const tag = (v: number, t: string, right: boolean) => `<text x="${right ? 180 : 80}" y="${Y(v) + 5}" text-anchor="${right ? 'start' : 'end'}">${t} ₹${v}</text>`;
    host.innerHTML = `<svg viewBox="0 0 260 260" class="plot round"><path d="M130 ${Y(high)}V${Y(low)}" stroke="${c}" stroke-width="4"/><rect x="100" y="${Y(Math.max(open, close))}" width="60" height="${Math.abs(Y(open) - Y(close))}" rx="4" fill="${c}"/>${tag(open, 'Open', false)}${tag(close, 'Close', true)}${tag(high, 'High', true)}${tag(low, 'Low', true)}</svg>`;
  } else if (kind === 'grow') host.innerHTML = bars([0, 10, 20, 30].map((y) => ({ name: y ? `${y} years` : 'Start', v: 1000 * (1 + a[0] / 100) ** y })));
  else if (kind === 'fees') {
    const [rate, cheap, dear, years] = a;
    host.innerHTML = bars([cheap, dear].map((f) => ({ name: `${f}% a year`, v: 100000 * (1 + (rate - f) / 100) ** years })));
    host.insertAdjacentHTML('beforeend', `<p class="note">₹1,00,000, if it grew ${rate} percent a year for ${years} years</p>`);
  }
}

// ---------- Things to do in a lesson ----------
function task(s: Record<string, unknown>, host: HTMLElement, done: (right: boolean) => void): void {
  const note = document.createElement('p');
  note.className = 'note';
  note.setAttribute('role', 'status');
  let slips = 0;
  const miss = (text: string) => {
    slips++;
    note.textContent = text;
    bad();
  };
  if (s.task === 'tap') {
    const data = String(s.data).split(',').map(Number);
    const ok = [s.answer].flat() as number[];
    host.innerHTML = line([data], { dots: true });
    const svg = host.querySelector('svg')!;
    svg.classList.add('tappable');
    const dots = [...svg.querySelectorAll<SVGCircleElement>('.dot')];
    dots.forEach((d, i) => {
      d.setAttribute('tabindex', '0');
      d.setAttribute('role', 'button');
      d.setAttribute('aria-label', `Day ${i + 1}, ₹${data[i]}`);
    });
    let over = false;
    const choose = (i: number) => {
      if (over) return;
      if (!ok.includes(i)) {
        dots[i].classList.add('wrong');
        if (slips >= 1) for (const k of ok) dots[k].classList.add('hint-dot');
        return miss('Not that one. Look again.');
      }
      over = true;
      dots[i].classList.add('right');
      note.textContent = '';
      done(slips === 0);
    };
    // The nearest point counts, so a finger does not have to be exact
    svg.addEventListener('click', (e) => {
      const near = dots.map((d, i) => ({ i, x: Math.abs(d.getBoundingClientRect().x + 6 - e.clientX) })).sort((a, b) => a.x - b.x)[0];
      choose(near.i);
    });
    svg.addEventListener('keydown', (e) => {
      const i = dots.indexOf(e.target as SVGCircleElement);
      if (i >= 0 && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopPropagation();
        choose(i);
      }
    });
    host.append(note);
  } else if (s.task === 'split') {
    const names = ['Marigold Foods', 'Banyan Bank', 'Saffron Software', 'Neem Medicines', 'Peacock Motors'];
    const box = document.createElement('div');
    box.className = 'sliders';
    const vals = [10000, 0, 0, 0, 0];
    const outs: HTMLElement[] = [];
    names.forEach((n, i) => {
      const l = document.createElement('label');
      const r = document.createElement('input');
      r.type = 'range';
      r.min = '0';
      r.max = '10000';
      r.step = '500';
      r.value = String(vals[i]);
      const out = document.createElement('b');
      outs.push(out);
      l.append(n, r, out);
      box.append(l);
      r.addEventListener('input', () => {
        vals[i] = Number(r.value);
        show();
      });
    });
    const ready = document.createElement('button');
    ready.type = 'button';
    ready.className = 'go';
    ready.textContent = 'Check';
    const show = () => {
      vals.forEach((v, i) => (outs[i].textContent = rupee.format(v)));
      const sum = vals.reduce((a, b) => a + b, 0);
      note.textContent = sum === 10000 ? 'All ₹10,000 is placed.' : sum < 10000 ? `${rupee.format(10000 - sum)} left to place` : `${rupee.format(sum - 10000)} too much`;
      ready.disabled = sum !== 10000;
    };
    ready.addEventListener('click', () => {
      const most = Math.max(...vals);
      if (most > Number(s.most)) return miss(`If ${names[vals.indexOf(most)]} fails, ${rupee.format(most)} is gone. Spread it more.`);
      ready.remove();
      box.querySelectorAll('input').forEach((x) => (x.disabled = true));
      done(slips === 0);
    });
    host.append(box, note, ready);
    show();
  } else {
    const rate = Number(s.rate);
    const goal = Number(s.times) * 10000;
    const pic = document.createElement('div');
    pic.className = 'pic-in';
    const l = document.createElement('label');
    l.className = 'years';
    const r = document.createElement('input');
    r.type = 'range';
    r.min = '1';
    r.max = '20';
    r.value = '3';
    const out = document.createElement('b');
    l.append('Years', r, out);
    const ready = document.createElement('button');
    ready.type = 'button';
    ready.className = 'go';
    ready.textContent = 'This many';
    const grown = (y: number) => 10000 * (1 + rate / 100) ** y;
    const show = () => {
      const y = Number(r.value);
      out.textContent = r.value;
      pic.innerHTML = bars([
        { name: 'Start', v: 10000 },
        { name: `After ${y} ${y === 1 ? 'year' : 'years'}`, v: grown(y) },
      ]);
    };
    r.addEventListener('input', show);
    const right = Array.from({ length: 20 }, (_, i) => i + 1).reduce((a, b) => (Math.abs(grown(b) - goal) < Math.abs(grown(a) - goal) ? b : a));
    ready.addEventListener('click', () => {
      const y = Number(r.value);
      if (y !== right) return miss(y < right ? 'Not doubled yet. Longer.' : 'That is more than double. Shorter.');
      ready.remove();
      r.disabled = true;
      note.textContent = '';
      done(slips === 0);
    });
    host.append(pic, l, note, ready);
    show();
  }
}
const course = new Course({ key: 'stocks-course', units: UNITS, pic: picture, task, foot: 'This teaches how it works, not what to buy. For real money, ask a registered adviser.', after: { label: 'Practice market', go: () => view('play') } });

// ---------- The practice market ----------
const old = load<unknown>('stocks-market', null);
let m = isSaved(old) ? new Market(old.seed, old) : new Market(newSeed());
let shown: string = load('stocks-shown', 'MARI');
if (!(shown in m.prices)) shown = 'MARI';
let days = 90;
let kind: 'now' | 'limit' = 'now';
let running = 0;
const nameOf = (id: string) => COMPANIES.find((c) => c.id === id)?.name ?? 'The All Eight Fund';

function item(text: string, extra?: HTMLElement): HTMLLIElement {
  const li = document.createElement('li');
  li.append(text);
  if (extra) li.append(extra);
  return li;
}
const rows = [...COMPANIES.map((c) => c.id), FUND].map((id) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'row';
  b.dataset.id = id;
  b.innerHTML = '<span class="row-name"></span><span class="row-price"></span><span class="row-own"></span><span class="row-change"></span>';
  b.querySelector('.row-name')!.textContent = nameOf(id);
  b.addEventListener('click', () => {
    shown = id;
    save('stocks-shown', id);
    $<HTMLInputElement>('limit').value = '';
    tell('');
    draw();
    if (innerWidth < 760) document.querySelector('.one')!.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('list').append(b);
  return b;
});
function tell(text: string, ok = true): void {
  $('told').textContent = text;
  $('told').classList.toggle('no', !ok);
}
function draw(): void {
  const { me, fund } = m.result();
  $('worth').textContent = rupee.format(m.worth());
  $('cash').textContent = rupee.format(m.cash);
  for (const [id, v] of [['me', me], ['fund', fund]] as const) {
    $(id).textContent = part(v);
    $(id).className = tone(v);
  }
  $('day').textContent = `Day ${m.day}`;
  for (const b of rows) {
    const id = b.dataset.id!;
    const v = m.change(id);
    b.setAttribute('aria-pressed', String(id === shown));
    b.querySelector('.row-price')!.textContent = exact.format(m.price(id));
    const c = b.querySelector('.row-change')!;
    c.textContent = part(v);
    c.className = `row-change ${tone(v)}`;
    b.querySelector('.row-own')!.textContent = m.held[id] ? `You have ${m.held[id].n}` : '';
  }
  const c = COMPANIES.find((x) => x.id === shown);
  $('name').textContent = nameOf(shown);
  $('does').textContent = c ? `${c.does}. ${c.sector}.` : 'A little of all eight companies in one.';
  $('price').textContent = exact.format(m.price(shown));
  const v = m.change(shown);
  $('change').textContent = `${part(v)} today`;
  $('change').className = tone(v);
  const h = m.held[shown];
  const box = $('chart');
  box.innerHTML = line([m.prices[shown].slice(-days - 1)], { w: Math.max(300, Math.round(box.clientWidth || 560)), h: Math.max(170, Math.round(box.clientHeight || 230)), at: h ? { v: h.paid / h.n, name: 'You paid' } : undefined });
  for (const b of $('range').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === days));
  for (const b of $('kind').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
  $('limit-row').hidden = kind !== 'limit';
  $('orders').replaceChildren(
    ...(m.orders.length
      ? m.orders.map((o) => {
          const x = document.createElement('button');
          x.type = 'button';
          x.textContent = 'Cancel';
          x.addEventListener('click', () => {
            m.orders = m.orders.filter((q) => q !== o);
            keep();
            draw();
          });
          return item(`${o.side === 'buy' ? 'Buy' : 'Sell'} ${o.n} ${nameOf(o.id)} at ${exact.format(o.limit)}`, x);
        })
      : [item('None')]),
  );
  const news = m.news.filter((n) => m.day - n.day < 60).slice(0, 5);
  $('news').replaceChildren(...(news.length ? news.map((n) => item(`${n.day === m.day ? 'Today' : `${m.day - n.day} ${m.day - n.day === 1 ? 'day' : 'days'} ago`}: ${n.text}`)) : [item('A quiet time.')]));
  cost();
}
const count = (): number => Math.floor(Number($<HTMLInputElement>('count').value)) || 0;
const limit = (): number => (kind === 'limit' ? Math.round(Number($<HTMLInputElement>('limit').value) * 100) / 100 || 0 : m.price(shown));
function cost(): void {
  const sum = count() * limit();
  $('cost').textContent = sum ? `${exact.format(sum)}, and ${exact.format(sum * FEE)} in costs` : '';
}
const keep = () => save('stocks-market', m.save());
function day(): void {
  const did = m.next();
  for (const o of did) tell(`Your order went through: ${o.side === 'buy' ? 'bought' : 'sold'} ${o.n} ${nameOf(o.id)} at ${exact.format(m.price(o.id))}.`);
  if (did.length) good();
  else knock(0.15, 1300, 0.03);
  keep();
  draw();
  share();
}
function run(on: boolean): void {
  window.clearInterval(running);
  running = on ? window.setInterval(day, 700) : 0;
  $('run').textContent = on ? 'Pause' : 'Run';
  $('run').setAttribute('aria-pressed', String(on));
}
$('next').addEventListener('click', () => {
  tell('');
  day();
});
$('run').addEventListener('click', () => run(!running));
document.addEventListener('visibilitychange', () => document.hidden && run(false));
$('range').addEventListener('click', (e) => {
  const n = (e.target as HTMLElement).closest('button')?.dataset.n;
  if (n) days = Number(n);
  draw();
});
$('kind').addEventListener('click', (e) => {
  const k = (e.target as HTMLElement).closest('button')?.dataset.kind;
  if (!k) return;
  kind = k as typeof kind;
  if (kind === 'limit' && !$<HTMLInputElement>('limit').value) $<HTMLInputElement>('limit').value = m.price(shown).toFixed(2);
  draw();
});
for (const id of ['count', 'limit']) $(id).addEventListener('input', cost);
$('max').addEventListener('click', () => {
  $<HTMLInputElement>('count').value = String(kind === 'now' ? m.most(shown) : Math.floor(m.cash / ((limit() || m.price(shown)) * (1 + FEE))));
  cost();
});
$<HTMLFormElement>('ticket').noValidate = true;
$('ticket').addEventListener('submit', (e) => {
  e.preventDefault();
  const side = ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'sell' ? 'sell' : 'buy';
  const n = count();
  const wrong = kind === 'now' ? m.trade(shown, side, n) : m.wait({ id: shown, side, n, limit: limit() });
  if (wrong) {
    bad();
    return tell(wrong, false);
  }
  knock(0.5, 900, 0.06);
  tell(kind === 'now' ? `${side === 'buy' ? 'Bought' : 'Sold'} ${n} ${nameOf(shown)}.` : 'Your order waits. It is checked at the end of every day.');
  keep();
  draw();
  share();
});
let sure = 0;
$('again').addEventListener('click', () => {
  const b = $('again');
  if (!sure) {
    b.textContent = 'Press again to start over';
    sure = window.setTimeout(() => {
      sure = 0;
      b.textContent = 'Start over';
    }, 3000);
    return;
  }
  window.clearTimeout(sure);
  sure = 0;
  b.textContent = 'Start over';
  run(false);
  m = new Market(newSeed());
  tell(`A new market. You have ${rupee.format(CASH)} again.`);
  keep();
  draw();
  share();
});

// ---------- How the others in the room are doing ----------
let link: GameLink | null = null;
const theirs = new Map<string, { me: number; day: number }>();
function share(to?: string): void {
  link?.send({ t: 'how', me: m.result().me, day: m.day }, to);
}
function others(): void {
  const list = (link?.mates ?? []).filter((x) => theirs.has(x.id)).map((x) => ({ name: x.name, ...theirs.get(x.id)! }));
  $('others').hidden = !list.length;
  $('others-list').replaceChildren(...list.sort((a, b) => b.me - a.me).map((x) => item(`${x.name}: ${part(x.me)} on day ${x.day}`)));
}
void connect('stocks.html').then((l) => {
  link = l;
  if (!l) return;
  l.onMessage((d, from) => {
    const x = d as { t?: unknown; me?: unknown; day?: unknown } | null;
    if (x?.t === 'hi') return share(from);
    if (x?.t !== 'how' || typeof x.me !== 'number' || !Number.isFinite(x.me) || !Number.isInteger(x.day)) return;
    theirs.set(from, { me: x.me, day: x.day as number });
    others();
  });
  l.onMates(others);
  l.send({ t: 'hi' });
  share();
});

function view(v: string): void {
  document.body.dataset.view = v;
  for (const b of document.querySelectorAll<HTMLElement>('.tabs button')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
  if (v === 'learn') {
    run(false);
    course.show();
  } else draw();
}
for (const b of document.querySelectorAll<HTMLElement>('.tabs button')) b.addEventListener('click', () => view(b.dataset.view!));
addEventListener('resize', () => document.body.dataset.view === 'play' && draw());
soundButton();
view('learn');
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => ({ day: m.day, cash: m.cash, held: m.held, orders: m.orders.length, worth: m.worth(), price: m.price(shown) }),
  room: () => link && { mates: link.mates.length },
  course: () => course.progress(),
  open: (id: string) => {
    const l = UNITS.flatMap((u) => u.lessons).find((x) => x.id === id);
    if (l) course.open(l);
  },
};
