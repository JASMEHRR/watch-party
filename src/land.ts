// The Land Grab page. Alone, the sheet runs here. In a room it runs on the screen of whoever started it: the others
// send where they want to go and get back where every boat is, with the land that changed hands.
import { $, bad, clink, good, knock, load, save, soundButton } from './gamekit';
import { connect, type GameLink } from './gamelink';
import { Chart, COLORS, miniMap, type Shown } from './land-draw';
import { ALL, BACK_IN, eachRun, Land, REACH, runsOf, SIZE, SPEED, STEP, TURN, type Level, type News } from './land-engine';
import { COMPUTER, record } from './tally';

const TITLE = 'Land Grab';
const coarse = matchMedia('(pointer: coarse)').matches;
const HOW = `Go out and come back to your land, and everything inside the loop is yours. Cross someone's line to knock them out and get all their land, and mind your own. ${coarse ? 'Drag a finger to steer.' : 'Steer with the mouse, the arrow keys or W A S D.'}`;
const SECONDS = 180;
const SEATS = 8;
const CREW = ['Rosa', 'Tariq', 'Mina', 'Otto', 'Kei', 'Zara', 'Bruno', 'Lulu'];
const TELL = 50;

/** One boat as this screen shows it. */
interface Side extends Shown {
  id: string | null;
  land: number;
  /** In someone else's sheet: where the last message had it. */
  to: { x: number; y: number; a: number };
}
interface Game {
  id: number;
  mode: 'computer' | 'room';
  host: string;
  me: number;
  sides: Side[];
  /** The rules, on the screen that runs them. */
  land: Land | null;
  grid: Uint8Array;
  left: number;
  over: boolean;
  /** The last message heard, and when. */
  seq: number;
  heard: number;
  /** When the whole sheet was last asked for. */
  quiet: number;
}
let game: Game | null = null;
let level = load<Level>('land-level', 'easy');
if (!['easy', 'normal', 'hard'].includes(level)) level = 'easy';
let best = load<number>('land-best', 0);
const chart = new Chart($<HTMLCanvasElement>('stage'));

let link: GameLink | null = null;
/** I invited: who is in so far. */
let hosting: string[] | null = null;
let joined: string | null = null;
let invitedBy: string | null = null;
const me = () => link?.self.id ?? '';
const nameOf = (id: string) => (id === me() ? 'You' : (link?.nameOf(id) ?? 'Someone'));
const share = (n: number) => `${((n / ALL) * 100).toFixed(n / ALL < 0.0995 ? 1 : 0)}%`;

// ---------- Steering ----------
const down = new Set<string>();
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
let want = 0;
let wantSent = 9;
let wantAt = 0;
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !$('card').hidden || !KEYS[e.code]) return;
  e.preventDefault();
  down.add(e.code);
  keys();
});
addEventListener('keyup', (e) => {
  down.delete(e.code);
  keys();
});
addEventListener('blur', () => down.clear());
function keys(): void {
  let [x, y] = [0, 0];
  for (const k of down) {
    x += KEYS[k][0];
    y += KEYS[k][1];
  }
  if (x || y) want = Math.atan2(y, x);
}
let finger: { id: number; x: number; y: number } | null = null;
const stage = $('stage');
stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || finger) return;
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
  const s = $('stick');
  s.hidden = !game;
  s.style.left = `${e.clientX}px`;
  s.style.top = `${e.clientY}px`;
  (s.firstElementChild as HTMLElement).style.transform = '';
});
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    const mine = game?.sides[game.me];
    if (!mine || !$('card').hidden) return;
    const [x, y] = chart.spot(mine.x, mine.y);
    if (Math.hypot(e.clientX - x, e.clientY - y) > 14) want = Math.atan2(e.clientY - y, e.clientX - x);
  } else if (finger?.id === e.pointerId) {
    const [x, y] = [e.clientX - finger.x, e.clientY - finger.y];
    const far = Math.hypot(x, y);
    if (far < 8) return;
    want = Math.atan2(y, x);
    const r = Math.min(34, far) / far;
    ($('stick').firstElementChild as HTMLElement).style.transform = `translate(${x * r}px, ${y * r}px)`;
  }
});
const lift = (e: PointerEvent) => {
  if (finger?.id !== e.pointerId) return;
  finger = null;
  $('stick').hidden = true;
};
addEventListener('pointerup', lift);
addEventListener('pointercancel', lift);

// ---------- A game ----------
const side = (i: number, id: string | null): Side => ({ id, name: id ? nameOf(id) : CREW[i], color: COLORS[i], x: SIZE / 2, y: SIZE / 2, a: 0, alive: false, out: false, trail: [], glow: 0, land: 0, to: { x: 0, y: 0, a: 0 } });
function begin(mode: Game['mode'], host: string, seats: (string | null)[], id: number, land: Land | null): Game {
  hosting = joined = null;
  const mine = mode === 'computer' ? 0 : seats.indexOf(me());
  const g: Game = { id, mode, host, me: mine, sides: seats.map((s, i) => side(i, s)), land, grid: land?.grid ?? new Uint8Array(SIZE * SIZE), left: SECONDS, over: false, seq: -1, heard: performance.now(), quiet: 0 };
  if (mode === 'computer') g.sides[0].name = 'You';
  game = g;
  behind = null;
  chart.fresh();
  down.clear();
  wantSent = 9;
  $('card').hidden = true;
  $('leaders').replaceChildren();
  if (land) {
    apply(g, land.news);
    land.news = [];
    want = land.boats[mine].a;
    sync(g);
  }
  const s = g.sides[mine];
  Object.assign(chart.cam, { x: s.x, y: s.y });
  big('Go', 800);
  knock(0.7, 1100, 0.12);
  render();
  return g;
}
function alone(): void {
  quit();
  begin('computer', me(), Array.from({ length: SEATS }, () => null), 0, new Land([null, ...Array.from({ length: SEATS - 1 }, () => level)], SECONDS));
}
/** What the rules say happened, on every screen the same. */
function apply(g: Game, news: News[]): void {
  for (const n of news) {
    const s = g.sides[n.who];
    if (!s) continue;
    if (n.t === 'out') {
      eachRun(n.runs, (c) => {
        if (!g.land) g.grid[c] = n.to + 1;
        chart.touch(c);
      });
      const size = n.runs.reduce((sum, v, i) => sum + (i % 2 ? v : 0), 0);
      if (n.to >= 0) {
        chart.flash(n.runs);
        g.sides[n.to].glow = 1;
      }
      chart.burst(s.x, s.y, s.color);
      s.alive = s.out = false;
      s.trail = [];
      const by = g.sides[n.by];
      if (n.who === g.me) {
        big(n.by === n.who ? 'You crossed your own line' : `${by?.name ?? 'Someone'} got you${n.to >= 0 ? ' and your land' : ''}`, BACK_IN * 1000);
        bad();
      } else if (n.by === g.me) {
        if (n.to >= 0 && size > 40) big(`All of ${s.name}'s land is yours: +${share(size)}`, 1500);
        else chart.word(s.x, s.y, `${s.name} is out`, '#ffe2a0');
        [0, 1, 2].forEach((i) => window.setTimeout(() => clink(0.4, 1 + i * 0.12), i * 90));
      }
      continue;
    }
    eachRun(n.runs, (c) => {
      if (!g.land) g.grid[c] = n.who + 1;
      chart.touch(c);
    });
    s.trail = [];
    s.out = false;
    if (n.t === 'in') {
      if (n.who === g.me && g.left < SECONDS - 1) good();
      continue;
    }
    chart.flash(n.runs);
    s.glow = 1;
    if (n.who === g.me) {
      if (n.got > 40) chart.word(s.x, s.y, `+${share(n.got)}`, '#fff');
      knock(0.35 + Math.min(0.35, n.got / 2000), n.got > 400 ? 700 : 1300, 0.09);
    }
  }
}
/** From the rules to what is shown, on the screen that runs them. */
function sync(g: Game): void {
  g.left = g.land!.left;
  g.land!.boats.forEach((b, i) => Object.assign(g.sides[i], { x: b.x, y: b.y, a: b.a, alive: b.alive, out: b.out, trail: b.trail, land: b.land }));
}
let spare = 0;
let tell: News[] = [];
let toldAt = 0;
function run(g: Game, dt: number): void {
  const l = g.land!;
  l.boats[g.me].want = want;
  spare = Math.min(1.5, spare + dt);
  while (spare >= STEP && !l.over) {
    spare -= STEP;
    l.step();
    if (!l.news.length) continue;
    sync(g);
    apply(g, l.news);
    if (g.mode === 'room') tell.push(...l.news);
    l.news = [];
  }
  sync(g);
  // The rules go in steps of a sixtieth; the picture shows the bit in between too
  if (!l.over) for (const s of g.sides) if (s.alive) forward(s, spare);
  const now = performance.now();
  if (g.mode === 'room' && (now - toldAt >= TELL || l.over)) {
    toldAt = now;
    link?.send({ t: 'at', n: g.id, s: ++g.seq, l: Math.ceil(l.left * 10), p: places(g), news: tell });
    tell = [];
  }
  if (l.over) finish(g);
}
/** Straight on for a moment, but never off the sheet. */
function forward(s: { x: number; y: number; a: number }, dt: number): void {
  s.x += Math.cos(s.a) * SPEED * dt;
  s.y += Math.sin(s.a) * SPEED * dt;
  const r = Math.hypot(s.x - SIZE / 2, s.y - SIZE / 2);
  if (r <= REACH) return;
  s.x = SIZE / 2 + ((s.x - SIZE / 2) * REACH) / r;
  s.y = SIZE / 2 + ((s.y - SIZE / 2) * REACH) / r;
}
/** Someone else's sheet: between messages every boat sails on by itself and is drawn softly to where the rules have it,
 *  so a slow or uneven connection does not make them stutter. Your own turns the moment you steer. */
function glide(g: Game, dt: number): void {
  const now = performance.now();
  const late = Math.min(0.3, (now - g.heard) / 1000);
  g.sides.forEach((s, i) => {
    if (!s.alive) return;
    const d = (i === g.me ? want : s.to.a) - s.a;
    s.a += Math.max(-TURN * dt, Math.min(TURN * dt, Math.atan2(Math.sin(d), Math.cos(d))));
    const real = { ...s.to };
    forward(real, late);
    if (late < 0.3) forward(s, dt);
    const off = Math.hypot(real.x - s.x, real.y - s.y);
    const pull = 1 - Math.exp(-dt * (off > 6 ? 14 : i === g.me ? 3 : 5));
    s.x += (real.x - s.x) * pull;
    s.y += (real.y - s.y) * pull;
  });
  g.left = Math.max(0, g.left - dt);
  const turned = Math.abs(want - wantSent) > 0.03;
  if ((turned && now - wantAt > 30) || now - wantAt > 700) {
    wantAt = now;
    wantSent = want;
    link?.send({ t: 'want', n: g.id, a: Math.round(want * 100) / 100 }, g.host);
  }
  if (now - g.heard > 12000) stop('The game went quiet. Its starter may have lost the connection.');
}

let last = performance.now();
let lastDraw = 0;
let gaugesAt = 0;
/** now: the time of the picture being drawn, which goes on more evenly than the clock. */
function pass(now = performance.now()): void {
  const dt = Math.max(0, Math.min(1.2, (now - last) / 1000));
  last = Math.max(last, now);
  const g = game;
  if (g && !g.over) {
    if (g.land) run(g, dt);
    else glide(g, dt);
  }
}
function frame(now: number): void {
  requestAnimationFrame(frame);
  pass(now);
  const dt = Math.min(0.1, (now - lastDraw) / 1000);
  lastDraw = now;
  const g = game;
  if (!g) return drift(dt);
  for (const s of g.sides) s.glow = Math.max(0, s.glow - dt * 3);
  const mine = g.sides[g.me];
  chart.draw(g.grid, g.sides, mine, mine.land / ALL, dt);
  if (now - gaugesAt > 180) {
    gaugesAt = now;
    gauges(g);
  }
}
// With the page behind another one no pictures are drawn, but the others still need the sheet to run
window.setInterval(() => performance.now() - last > 220 && pass(), 100);

const ranks = (g: Game) => [...g.sides].sort((a, b) => b.land - a.land);
let ticked = 0;
function gauges(g: Game): void {
  if (!g.land) {
    const n = new Array<number>(g.sides.length + 1).fill(0);
    for (const v of g.grid) n[v]++;
    g.sides.forEach((s, i) => (s.land = n[i + 1]));
  }
  $('share').textContent = share(g.sides[g.me].land);
  const s = Math.ceil(g.left);
  $('left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('left').classList.toggle('soon', s <= 10);
  if (s <= 5 && s > 0 && s !== ticked && !g.over) knock(0.4, 1000, 0.05);
  ticked = s;
  const rank = ranks(g);
  const top = rank.slice(0, 5);
  if (!top.includes(g.sides[g.me])) top[4] = g.sides[g.me];
  rows($('leaders'), g, top, rank);
  miniMap($<HTMLCanvasElement>('map'), g.grid, g.sides, g.me);
}
function rows(box: HTMLElement, g: Game, list: Side[], rank: Side[]): void {
  while (box.childElementCount > list.length) box.lastElementChild!.remove();
  while (box.childElementCount < list.length) {
    const li = document.createElement('li');
    li.append(document.createElement('i'), document.createElement('b'), document.createElement('span'));
    box.append(li);
  }
  list.forEach((s, i) => {
    const li = box.children[i] as HTMLElement;
    const [dot, name, n] = li.children as unknown as HTMLElement[];
    dot.style.background = s.color;
    name.textContent = `${rank.indexOf(s) + 1}. ${s.name}`;
    n.textContent = share(s.land);
    li.classList.toggle('me', s === g.sides[g.me]);
  });
}
let bigTimer = 0;
function big(text: string, ms: number): void {
  $('big').textContent = text;
  $('big').hidden = false;
  window.clearTimeout(bigTimer);
  bigTimer = window.setTimeout(() => ($('big').hidden = true), ms);
}
function finish(g: Game): void {
  if (g.over) return;
  g.over = true;
  gauges(g);
  const mine = g.sides[g.me];
  const rank = ranks(g);
  const at = rank.indexOf(mine) + 1;
  const pct = Math.round((mine.land / ALL) * 1000) / 10;
  const top = pct > best;
  if (top) save('land-best', (best = pct));
  if (g.mode === 'computer') record('land.html', COMPUTER, 'Computer', at === 1 ? 1 : -1);
  else for (const s of g.sides) if (s.id && s !== mine) record('land.html', s.id, link?.nameOf(s.id) ?? s.name, Math.sign(mine.land - s.land) as 1 | -1 | 0);
  $('big').hidden = $('stick').hidden = true;
  finger = null;
  card(at === 1 ? 'You won' : `${rank[0].name} won`, `You ended with ${share(mine.land)} of the sheet.${top && pct > 0 ? ' Your best so far.' : ` Your best is ${best}%.`}`);
  $('results').hidden = false;
  rows($('results'), g, rank, rank);
  if (at === 1) good();
  else knock(0.5, 500, 0.12);
  render();
}

// ---------- Behind the card: a quiet game the computer plays with itself ----------
let behind: { land: Land; sides: Side[]; spare: number } | null = null;
const still = localStorage.getItem('opi-plain') === 'on';
function drift(dt: number): void {
  if (!behind) {
    const land = new Land(Array.from({ length: SEATS }, () => 'normal' as const), 1e9);
    if (!still) for (let i = 0; i < 1000; i++) land.step();
    behind = { land, sides: land.boats.map((_, i) => ({ ...side(i, null), name: '' })), spare: 0 };
    land.news = [];
    chart.fresh();
  }
  const b = behind;
  if (!still) b.spare += dt;
  while (b.spare >= STEP) {
    b.spare -= STEP;
    b.land.step();
  }
  for (const n of b.land.news) {
    eachRun(n.runs, (c) => chart.touch(c));
  }
  b.land.news = [];
  b.land.boats.forEach((x, i) => Object.assign(b.sides[i], { x: x.x, y: x.y, a: x.a, alive: x.alive, out: x.out, trail: x.trail }));
  Object.assign(chart.cam, { x: SIZE / 2, y: SIZE / 2 });
  chart.draw(b.land.grid, b.sides, null, 1.6, dt);
}

// ---------- The card ----------
function card(title: string, text: string): void {
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('results').hidden = true;
  $('card').hidden = false;
}
function render(): void {
  const waiting = !!hosting || !!joined;
  const here = !!link && link.mates.length > 0;
  $('vs-room').hidden = !here || waiting || !!invitedBy;
  $('vs-room').textContent = game?.mode === 'room' ? 'Play again' : 'Play with the room';
  $('join-room').hidden = !invitedBy || waiting;
  if (invitedBy) $('join-room').textContent = `Join ${nameOf(invitedBy)}`;
  $('start-room').hidden = !hosting || hosting.length < 2;
  if (hosting) $('start-room').textContent = `Start with ${hosting.length}`;
  $('cancel-room').hidden = !waiting;
  document.body.classList.toggle('room-waiting', waiting);
  document.body.classList.toggle('room-first', here);
  $('gauges').hidden = $('leaders').hidden = $('map').hidden = !game || !$('card').hidden;
  for (const b of $('levels').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.level === level));
}
function stop(why: string): void {
  game = hosting = joined = null;
  $('big').hidden = $('stick').hidden = true;
  finger = null;
  card(TITLE, why);
  render();
}
$('levels').addEventListener('click', (e) => {
  const to = (e.target as HTMLElement).closest('button')?.dataset.level as Level | undefined;
  if (!to) return;
  save('land-level', (level = to));
  render();
});
$('vs-computer').addEventListener('click', alone);
$('restart').addEventListener('click', () => {
  quit();
  stop(HOW);
});
$('cancel-room').addEventListener('click', () => {
  quit();
  stop(HOW);
});

// ---------- The room ----------
const playing = () => game?.mode === 'room' && !game.over;
/** Out of whatever I was in, and the others hear it. */
function quit(): void {
  if (link && (hosting || joined || playing())) link.send({ t: 'leave' });
  hosting = joined = null;
}
function gather(): void {
  if (!hosting) return;
  const who = hosting.filter((id) => id !== me()).map(nameOf);
  card(TITLE, who.length ? `In: ${who.join(', ')}. The computer sails the other boats.` : 'Waiting for the others to join…');
  render();
}
$('vs-room').addEventListener('click', () => {
  if (!link) return;
  game = null;
  hosting = [me()];
  joined = null;
  link.send({ t: 'invite' });
  gather();
});
function join(from: string): void {
  if (!link) return;
  quit();
  game = null;
  invitedBy = null;
  joined = from;
  link.send({ t: 'join' }, from);
  card(TITLE, `You are in. ${nameOf(from)} starts the game.`);
  render();
}
$('join-room').addEventListener('click', () => invitedBy && join(invitedBy));
$('start-room').addEventListener('click', () => {
  if (!link || !hosting || hosting.length < 2) return;
  const seats: (string | null)[] = Array.from({ length: SEATS }, (_, i) => hosting![i] ?? null);
  const g = begin('room', me(), seats, (Math.random() * 2 ** 31) | 0, new Land(seats.map((s) => (s ? null : level)), SECONDS));
  tell = [];
  g.seq = 0;
  for (const id of seats) if (id && id !== me()) whole(g, id);
});
/** The sheet as it is now, for someone who starts, joins late or missed a message. */
function whole(g: Game, to: string): void {
  const cells = g.sides.map((): number[] => []);
  g.grid.forEach((v, c) => v && cells[v - 1].push(c));
  link?.send({ t: 'go', n: g.id, s: g.seq, l: Math.ceil(g.left * 10), seats: g.sides.map((s) => s.id), land: cells.map(runsOf), trails: g.sides.map((s) => s.trail.flatMap((p) => [Math.round(p[0] * 20), Math.round(p[1] * 20)])), p: places(g) }, to);
}
const places = (g: Game) => g.land!.boats.flatMap((b) => [Math.round(b.x * 20), Math.round(b.y * 20), Math.round(b.a * 100), (b.alive ? 1 : 0) + (b.out ? 2 : 0)]);
/** Someone takes a boat over from the computer, or gives it back. The host only. */
function seat(g: Game, i: number, id: string | null): void {
  g.land!.crew(i, id ? null : level);
  link?.send({ t: 'seat', n: g.id, i, id });
  sit(g, i, id);
}
function sit(g: Game, i: number, id: string | null): void {
  const s = g.sides[i];
  s.id = id;
  s.name = id ? nameOf(id) : CREW[i];
}
const nums = (v: unknown, most: number): v is number[] => Array.isArray(v) && v.length <= most && v.every((x) => typeof x === 'number' && Number.isInteger(x));
const runs = (v: unknown): v is number[] => nums(v, SIZE * SIZE) && v.length % 2 === 0 && v.every((x, i) => x >= 0 && (i % 2 === 0 || v[i - 1] + x <= SIZE * SIZE));
const seatNo = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS;
const isNews = (n: News | null): n is News => !!n && seatNo(n.who) && (n.t === 'out' ? Number.isInteger(n.by) && (n.to === -1 || seatNo(n.to)) && runs(n.runs) : (n.t === 'land' ? Number.isInteger(n.got) : n.t === 'in') && runs(n.runs));
function put(g: Game, p: number[], snap: boolean): void {
  g.sides.forEach((s, i) => {
    const to = { x: p[i * 4] / 20, y: p[i * 4 + 1] / 20, a: p[i * 4 + 2] / 100 };
    const [alive, out] = [(p[i * 4 + 3] & 1) > 0, (p[i * 4 + 3] & 2) > 0];
    const jump = snap || !s.alive || Math.hypot(to.x - s.to.x, to.y - s.to.y) > 9;
    if (out && !snap) {
      if (!s.out) s.trail = [];
      s.trail.push([jump ? to.x : s.to.x, jump ? to.y : s.to.y]);
    }
    s.to = to;
    if (jump) Object.assign(s, to);
    s.alive = alive;
    s.out = out;
    if (!out) s.trail = [];
  });
}
function gone(id: string): void {
  if (invitedBy === id) invitedBy = null;
  if (hosting?.includes(id)) {
    hosting = hosting.filter((x) => x !== id);
    gather();
  }
  if (joined === id) return stop(`${nameOf(id)} stopped the game.`);
  if (!playing()) return;
  const g = game!;
  if (g.host === id) return stop('The one who started it left, so the game is over.');
  const i = g.sides.findIndex((s) => s.id === id);
  if (g.land && i >= 0) seat(g, i, null);
}
function hear(raw: unknown, from: string): void {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== 'object' || !link) return;
  if (m.t === 'invite') {
    if (playing() || joined) return;
    if (hosting) {
      // Both invited at once: the same one gives way on both sides
      if (hosting.length > 1 || me() < from) return link.send({ t: 'invite' }, from);
      return join(from);
    }
    invitedBy = from;
  } else if (m.t === 'join') {
    if (hosting && !hosting.includes(from) && hosting.length < SEATS) {
      hosting.push(from);
      knock(0.4, 1400, 0.05);
      gather();
    } else if (playing() && game!.land) {
      // In the middle of a game: they take over the computer's smallest boat
      const g = game!;
      const old = g.sides.findIndex((s) => s.id === from);
      const free = g.sides.map((s, i) => ({ s, i })).filter((x) => !x.s.id).sort((a, b) => a.s.land - b.s.land)[0];
      if (old < 0 && !free) return link.send({ t: 'full' }, from);
      if (old < 0) seat(g, free.i, from);
      whole(g, from);
    }
  } else if (m.t === 'full') {
    if (joined === from) stop('That game is full.');
  } else if (m.t === 'leave') gone(from);
  else if (m.t === 'hi') {
    if (hosting || (playing() && game!.land)) link.send({ t: 'invite' }, from);
  } else if (m.t === 'go') {
    const again = playing() && game!.host === from && game!.id === m.n;
    const seats = m.seats as (string | null)[];
    const land = m.land as number[][];
    const trails = m.trails as number[][];
    if ((!again && joined !== from) || !Number.isInteger(m.n) || !Number.isInteger(m.s) || !Number.isInteger(m.l)) return;
    if (!Array.isArray(seats) || seats.length !== SEATS || !seats.every((s) => s === null || typeof s === 'string') || !seats.includes(me())) return;
    if (!Array.isArray(land) || land.length !== SEATS || !land.every(runs) || !Array.isArray(trails) || trails.length !== SEATS || !trails.every((t) => nums(t, 6000)) || !nums(m.p, SEATS * 4) || m.p.length !== SEATS * 4) return;
    const g = again ? game! : begin('room', from, seats, m.n as number, null);
    if (again) seats.forEach((id, i) => sit(g, i, id));
    g.grid.fill(0);
    land.forEach((r, i) => eachRun(r, (c) => (g.grid[c] = i + 1)));
    chart.all();
    put(g, m.p, true);
    g.sides.forEach((s, i) => {
      s.trail = [];
      for (let k = 0; k + 1 < trails[i].length; k += 2) s.trail.push([trails[i][k] / 20, trails[i][k + 1] / 20]);
    });
    if (!again) {
      const mine = g.sides[g.me];
      want = mine.a;
      Object.assign(chart.cam, { x: mine.x, y: mine.y });
    }
    g.seq = m.s as number;
    g.left = (m.l as number) / 10;
    g.heard = performance.now();
    g.quiet = 0;
  }
  const g = game;
  if (g && !g.over && m.n === g.id) {
    if (m.t === 'want' && g.land) {
      const i = g.sides.findIndex((s) => s.id === from);
      if (i >= 0 && typeof m.a === 'number' && Number.isFinite(m.a)) g.land.boats[i].want = m.a;
    } else if (m.t === 'again' && g.land) {
      if (g.sides.some((s) => s.id === from)) whole(g, from);
    } else if (m.t === 'seat' && from === g.host && seatNo(m.i) && (m.id === null || typeof m.id === 'string')) {
      if (m.id !== me()) sit(g, m.i, m.id);
    } else if (m.t === 'at' && from === g.host && !g.land) {
      if (!Number.isInteger(m.s) || !Number.isInteger(m.l) || !nums(m.p, SEATS * 4) || m.p.length !== SEATS * 4 || !Array.isArray(m.news) || m.news.length > 200 || !(m.news as News[]).every(isNews)) return;
      if ((m.s as number) <= g.seq) return;
      const now = performance.now();
      if (m.s !== g.seq + 1 && now - g.quiet > 1000) {
        // A message went missing: ask for the whole sheet
        g.quiet = now;
        link.send({ t: 'again', n: g.id }, g.host);
      }
      g.seq = m.s as number;
      g.heard = now;
      apply(g, m.news as News[]);
      put(g, m.p, false);
      g.left = (m.l as number) / 10;
      if (!m.l) finish(g);
    }
  }
  render();
}
addEventListener('pagehide', quit);

soundButton();
card(TITLE, HOW);
render();
requestAnimationFrame(frame);
void connect('land.html').then((l) => {
  link = l;
  if (l) {
    l.onMessage(hear);
    l.onMates((mates) => {
      const here = new Set(mates.map((x) => x.id));
      for (const id of new Set([...(hosting ?? []), ...(joined ? [joined] : []), ...(invitedBy ? [invitedBy] : []), ...(playing() ? [game!.host, ...game!.sides.flatMap((s) => s.id ?? [])] : [])])) if (id !== me() && !here.has(id)) gone(id);
      render();
    });
    l.send({ t: 'hi' });
    if (l.invite && (l.invite.d as { t?: unknown } | null)?.t === 'invite') join(l.invite.from);
  }
  render();
});
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => game && { mode: game.mode, runs: !!game.land, me: game.me, left: game.left, over: game.over, seq: game.seq, grid: game.grid.reduce((h, v, i) => (v ? (h * 31 + i * 9 + v) | 0 : h), 7), sides: game.sides.map((s) => ({ id: s.id, name: s.name, x: s.x, y: s.y, a: s.a, alive: s.alive, out: s.out, trail: s.trail.length, land: s.land })) },
  room: () => link && { mates: link.mates.length },
  /** Plays on quickly with the computer at my wheel. Only on the developer's machine, or it would win games. */
  hurry: (seconds: number) => {
    const g = game;
    if (!g?.land || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    g.land.crew(g.me, 'hard');
    for (let i = 0; i < seconds && !g.over; i++) run(g, 1);
    if (!g.over) g.land.crew(g.me, null);
    want = g.land.boats[g.me].a;
  },
};
