// The Glow Worms page. Alone, the pond runs here. In a room it runs on the screen of whoever started it: the others
// send where they want to go and get back where every head is, and which dots were eaten or dropped.
import { $, bad, clink, good, knock, load, save, soundButton } from './gamekit';
import { connect, type GameLink } from './gamelink';
import { COLORS, miniMap, Pond, type Shown } from './worms-draw';
import { BACK_IN, crawl, FAST, Field, R, SPACE, SPEED, START, STEP, thick, turnTo, type Dot, type Level, type News, type Pellet } from './worms-engine';
import { COMPUTER, record } from './tally';

const TITLE = 'Glow Worms';
const coarse = matchMedia('(pointer: coarse)').matches;
const HOW = `Eat the glowing dots to grow. If your head touches another worm you are out, so curl round the others and make them run into you. ${coarse ? 'Drag a finger to steer and hold Fast to speed up.' : 'Steer with the mouse or the arrow keys. Hold the mouse button or Space to go fast; it costs a little length.'} The longest worm when the time is up wins.`;
const SECONDS = 180;
const SEATS = 10;
const CREW = ['Rosa', 'Tariq', 'Mina', 'Otto', 'Kei', 'Zara', 'Bruno', 'Lulu', 'Ivo', 'Noor'];
const TELL = 50;
const TURN = 4.4;

/** One worm as this screen shows it. */
interface Side extends Shown {
  id: string | null;
  best: number;
  /** In someone else's pond: where the last message had it. */
  to: { x: number; y: number; a: number; len: number };
}
interface Game {
  id: number;
  mode: 'computer' | 'room';
  host: string;
  me: number;
  sides: Side[];
  /** The rules, on the screen that runs them. */
  field: Field | null;
  food: Map<number, Pellet>;
  left: number;
  over: boolean;
  seq: number;
  heard: number;
  quiet: number;
}
let game: Game | null = null;
let level = load<Level>('worms-level', 'easy');
if (!['easy', 'normal', 'hard'].includes(level)) level = 'easy';
let best = load<number>('worms-best', 0);
const pond = new Pond($<HTMLCanvasElement>('stage'));

let link: GameLink | null = null;
let hosting: string[] | null = null;
let joined: string | null = null;
let invitedBy: string | null = null;
const me = () => link?.self.id ?? '';
const nameOf = (id: string) => (id === me() ? 'You' : (link?.nameOf(id) ?? 'Someone'));
const size = (len: number) => String(Math.round(len * 10));

// ---------- Steering ----------
const down = new Set<string>();
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
let want = 0;
let rush = false;
let wantSent = 9;
let rushSent = false;
let wantAt = 0;
let mouseRush = false;
let keyRush = false;
let buttonRush = false;
const setRush = () => {
  rush = mouseRush || keyRush || buttonRush;
  $('rush').classList.toggle('on', rush);
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !$('card').hidden) return;
  if (e.code === 'Space') {
    e.preventDefault();
    keyRush = true;
    return setRush();
  }
  if (!KEYS[e.code]) return;
  e.preventDefault();
  down.add(e.code);
  keys();
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    keyRush = false;
    setRush();
  }
  down.delete(e.code);
  keys();
});
addEventListener('blur', () => {
  down.clear();
  mouseRush = keyRush = buttonRush = false;
  setRush();
});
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
  if (e.pointerType === 'mouse') {
    if (e.button === 0) mouseRush = true;
    return setRush();
  }
  if (finger) return;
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
    const [x, y] = pond.spot(mine.x, mine.y);
    if (Math.hypot(e.clientX - x, e.clientY - y) > 8) want = Math.atan2(e.clientY - y, e.clientX - x);
  } else if (finger?.id === e.pointerId) {
    const [x, y] = [e.clientX - finger.x, e.clientY - finger.y];
    const far = Math.hypot(x, y);
    if (far < 8) return;
    want = Math.atan2(y, x);
    const r = Math.min(34, far) / far;
    ($('stick').firstElementChild as HTMLElement).style.transform = `translate(${x * r}px, ${y * r}px)`;
  }
});
addEventListener('pointerup', (e) => {
  if (e.pointerType === 'mouse' && e.button === 0) {
    mouseRush = false;
    setRush();
  }
  if (finger?.id !== e.pointerId) return;
  finger = null;
  $('stick').hidden = true;
});
addEventListener('pointercancel', (e) => {
  if (finger?.id !== e.pointerId) return;
  finger = null;
  $('stick').hidden = true;
});
const rushBtn = $('rush');
rushBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  rushBtn.setPointerCapture(e.pointerId);
  buttonRush = true;
  setRush();
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  rushBtn.addEventListener(ev, () => {
    buttonRush = false;
    setRush();
  });
}
rushBtn.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- A game ----------
const side = (i: number, id: string | null): Side => ({ id, name: id ? nameOf(id) : CREW[i], color: COLORS[i], x: 0, y: 0, a: 0, len: START, alive: false, fast: false, path: [], gone: 0, glow: 0, best: START, to: { x: 0, y: 0, a: 0, len: START } });
function begin(mode: Game['mode'], host: string, seats: (string | null)[], id: number, field: Field | null): Game {
  hosting = joined = null;
  const mine = mode === 'computer' ? 0 : seats.indexOf(me());
  const g: Game = { id, mode, host, me: mine, sides: seats.map((s, i) => side(i, s)), field, food: field?.food ?? new Map(), left: SECONDS, over: false, seq: -1, heard: performance.now(), quiet: 0 };
  if (mode === 'computer') g.sides[0].name = 'You';
  game = g;
  behind = null;
  pond.clear();
  down.clear();
  wantSent = 9;
  $('card').hidden = true;
  $('leaders').replaceChildren();
  if (field) {
    want = field.worms[mine].a;
    sync(g);
  }
  const s = g.sides[mine];
  Object.assign(pond.cam, { x: s.x, y: s.y });
  big('Go', 800);
  knock(0.7, 1100, 0.12);
  render();
  return g;
}
function alone(): void {
  quit();
  begin('computer', me(), Array.from({ length: SEATS }, () => null), 0, new Field([null, ...Array.from({ length: SEATS - 1 }, () => level)], SECONDS));
}
/** What the rules say happened, on every screen the same. */
function apply(g: Game, news: News[]): void {
  for (const n of news) {
    if (n.t === 'eat') {
      if (!g.field) for (const id of n.ids) g.food.delete(id);
      continue;
    }
    if (n.t === 'add') {
      if (!g.field) for (let i = 0; i + 4 < n.p.length; i += 5) g.food.set(n.p[i], { id: n.p[i], x: n.p[i + 1] / 10, y: n.p[i + 2] / 10, v: n.p[i + 3], c: n.p[i + 4] });
      continue;
    }
    const s = g.sides[n.who];
    if (!s) continue;
    if (n.t === 'in') {
      if (n.who === g.me && g.left < SECONDS - 1) good();
      continue;
    }
    s.alive = false;
    const by = g.sides[n.by];
    if (by) by.glow = 1;
    if (n.who === g.me) {
      big(n.by < 0 ? 'You hit the edge' : `You ran into ${by?.name ?? 'someone'}`, BACK_IN * 1000);
      bad();
    } else if (n.by === g.me) {
      pond.word(s.x, s.y, `${s.name} ran into you`, '#ffe2a0');
      [0, 1, 2].forEach((i) => window.setTimeout(() => clink(0.4, 1 + i * 0.12), i * 90));
    }
  }
}
/** From the rules to what is shown, on the screen that runs them. */
function sync(g: Game): void {
  g.left = g.field!.left;
  g.field!.worms.forEach((w, i) => Object.assign(g.sides[i], { x: w.x, y: w.y, a: w.a, len: w.len, alive: w.alive, fast: w.fast, path: w.path, gone: w.gone, best: w.best }));
}
let spare = 0;
let tell: News[] = [];
let toldAt = 0;
let ate = 0;
function run(g: Game, dt: number): void {
  const f = g.field!;
  const mine = f.worms[g.me];
  mine.want = want;
  mine.rush = rush;
  spare = Math.min(1.5, spare + dt);
  while (spare >= STEP && !f.over) {
    spare -= STEP;
    const was = mine.len;
    f.step();
    if (mine.alive && mine.len > was + 0.1) ate++;
    if (!f.news.length) continue;
    apply(g, f.news);
    if (g.mode === 'room') tell.push(...f.news);
    f.news = [];
  }
  sync(g);
  const now = performance.now();
  if (g.mode === 'room' && (now - toldAt >= TELL || f.over)) {
    toldAt = now;
    link?.send({ t: 'at', n: g.id, s: ++g.seq, l: Math.ceil(f.left * 10), p: places(g), news: squeeze(tell) });
    tell = [];
  }
  if (f.over) finish(g);
}
/** Many small news in a row become one of each kind. */
function squeeze(news: News[]): News[] {
  const eat: number[] = [];
  const add: number[] = [];
  const rest: News[] = [];
  for (const n of news) {
    if (n.t === 'eat') eat.push(...n.ids);
    else if (n.t === 'add') add.push(...n.p);
    else rest.push(n);
  }
  // Dots first, so the dots of someone who just went out are there when the news says so
  return [...(add.length ? [{ t: 'add' as const, p: add }] : []), ...(eat.length ? [{ t: 'eat' as const, ids: eat }] : []), ...rest];
}
/** Someone else's pond: every head crawls on by itself between messages and is drawn softly to where the rules have
 *  it, so a slow connection does not make them stutter. Your own turns the moment you steer. */
function glide(g: Game, dt: number): void {
  const now = performance.now();
  const late = Math.min(0.3, (now - g.heard) / 1000);
  g.sides.forEach((s, i) => {
    if (!s.alive) return;
    const d = (i === g.me ? want : s.to.a) - s.a;
    const big = 1 + s.len / 260;
    s.a = turnTo(s.a + Math.max(-(TURN / big) * dt, Math.min((TURN / big) * dt, turnTo(d))));
    s.len += (s.to.len - s.len) * (1 - Math.exp(-dt * 6));
    const speed = s.fast ? FAST : SPEED;
    const real = { x: s.to.x + Math.cos(s.to.a) * speed * late, y: s.to.y + Math.sin(s.to.a) * speed * late };
    if (late < 0.3) crawl(s, speed * dt);
    const off = Math.hypot(real.x - s.x, real.y - s.y);
    if (off > 8) {
      s.x = real.x;
      s.y = real.y;
      return;
    }
    const pull = 1 - Math.exp(-dt * (i === g.me ? 3 : 5));
    s.x += (real.x - s.x) * pull;
    s.y += (real.y - s.y) * pull;
  });
  g.left = Math.max(0, g.left - dt);
  const turned = Math.abs(want - wantSent) > 0.03 || rush !== rushSent;
  if ((turned && now - wantAt > 30) || now - wantAt > 700) {
    wantAt = now;
    wantSent = want;
    rushSent = rush;
    link?.send({ t: 'want', n: g.id, a: Math.round(want * 100) / 100, f: rush ? 1 : 0 }, g.host);
  }
  if (now - g.heard > 12000) stop('The game went quiet. Its starter may have lost the connection.');
}

let last = performance.now();
let lastDraw = 0;
let gaugesAt = 0;
function pass(now = performance.now()): void {
  const dt = Math.max(0, Math.min(1.2, (now - last) / 1000));
  last = Math.max(last, now);
  const g = game;
  if (g && !g.over) {
    if (g.field) run(g, dt);
    else glide(g, dt);
  }
}
let chewAt = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  pass(now);
  const dt = Math.min(0.1, (now - lastDraw) / 1000);
  lastDraw = now;
  const g = game;
  if (!g) return drift(dt, now);
  for (const s of g.sides) s.glow = Math.max(0, s.glow - dt * 2);
  const mine = g.sides[g.me];
  pond.draw(g.sides, g.food.values(), mine, dt, now);
  // A soft tick for eating, not more than a few a second
  if (ate && now - chewAt > 110) {
    chewAt = now;
    ate = 0;
    clink(0.12, 1.6);
  }
  if (now - gaugesAt > 180) {
    gaugesAt = now;
    gauges(g);
  }
}
window.setInterval(() => performance.now() - last > 220 && pass(), 100);

const ranks = (g: Game) => [...g.sides].sort((a, b) => (b.alive ? b.len : 0) - (a.alive ? a.len : 0));
let ticked = 0;
function gauges(g: Game): void {
  const mine = g.sides[g.me];
  $('share').textContent = mine.alive ? size(mine.len) : '...';
  const s = Math.ceil(g.left);
  $('left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('left').classList.toggle('soon', s <= 10);
  if (s <= 5 && s > 0 && s !== ticked && !g.over) knock(0.4, 1000, 0.05);
  ticked = s;
  const rank = ranks(g);
  const top = rank.slice(0, 5);
  if (!top.includes(mine)) top[4] = mine;
  rows($('leaders'), g, top, rank);
  miniMap($<HTMLCanvasElement>('map'), g.sides, g.me);
  $('rush').hidden = !coarse || !$('card').hidden || !mine.alive;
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
    n.textContent = s.alive ? size(s.len) : g.over ? '0' : 'out';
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
  // Where the rules ended, not where the picture had got to
  if (!g.field) for (const s of g.sides) s.len = s.to.len;
  gauges(g);
  const mine = g.sides[g.me];
  const rank = ranks(g);
  const at = rank.indexOf(mine) + 1;
  const most = Math.round(mine.best * 10);
  const top = most > best;
  if (top) save('worms-best', (best = most));
  const mineLen = mine.alive ? mine.len : 0;
  if (g.mode === 'computer') record('worms.html', COMPUTER, 'Computer', at === 1 ? 1 : -1);
  else for (const s of g.sides) if (s.id && s !== mine) record('worms.html', s.id, link?.nameOf(s.id) ?? s.name, Math.sign(mineLen - (s.alive ? s.len : 0)) as 1 | -1 | 0);
  $('big').hidden = $('stick').hidden = $('rush').hidden = true;
  finger = null;
  card(at === 1 ? 'You won' : `${rank[0].name} won`, `You ended ${mine.alive ? `${size(mine.len)} long` : 'out'}, and were ${most} at your longest.${top ? ' Your best so far.' : ` Your best is ${best}.`}`);
  $('results').hidden = false;
  rows($('results'), g, rank, rank);
  if (at === 1) good();
  else knock(0.5, 500, 0.12);
  render();
}

// ---------- Behind the card: a quiet game the computer plays with itself ----------
let behind: { field: Field; sides: Side[]; spare: number } | null = null;
const still = localStorage.getItem('opi-plain') === 'on';
function drift(dt: number, now: number): void {
  if (!behind) {
    const field = new Field(Array.from({ length: SEATS }, () => 'normal' as const), 1e9);
    if (!still) for (let i = 0; i < 600; i++) field.step();
    behind = { field, sides: field.worms.map((_, i) => ({ ...side(i, null), name: '' })), spare: 0 };
    field.news = [];
    pond.clear();
  }
  const b = behind;
  if (!still) b.spare += dt;
  while (b.spare >= STEP) {
    b.spare -= STEP;
    b.field.step();
  }
  b.field.news = [];
  b.field.worms.forEach((w, i) => Object.assign(b.sides[i], { x: w.x, y: w.y, a: w.a, len: w.len, alive: w.alive, fast: w.fast, path: w.path, gone: w.gone }));
  const lead = [...b.sides].filter((s) => s.alive).sort((x, y) => y.len - x.len)[0];
  if (lead) {
    pond.cam.x += (lead.x - pond.cam.x) * Math.min(1, dt * 0.8);
    pond.cam.y += (lead.y - pond.cam.y) * Math.min(1, dt * 0.8);
  }
  pond.draw(b.sides, b.field.food.values(), null, dt, now);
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
  const off = !game || !$('card').hidden;
  $('gauges').hidden = $('leaders').hidden = $('map').hidden = off;
  if (off || !coarse) $('rush').hidden = true;
  else $('rush').hidden = !game!.sides[game!.me].alive;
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
  save('worms-level', (level = to));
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
function quit(): void {
  if (link && (hosting || joined || playing())) link.send({ t: 'leave' });
  hosting = joined = null;
}
function gather(): void {
  if (!hosting) return;
  const who = hosting.filter((id) => id !== me()).map(nameOf);
  card(TITLE, who.length ? `In: ${who.join(', ')}. The computer plays the other worms.` : 'Waiting for the others to join…');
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
  const g = begin('room', me(), seats, (Math.random() * 2 ** 31) | 0, new Field(seats.map((s) => (s ? null : level)), SECONDS));
  tell = [];
  g.seq = 0;
  for (const id of seats) if (id && id !== me()) whole(g, id);
});
/** The whole pond as it is now, for someone who starts, joins late or missed a message. */
function whole(g: Game, to: string): void {
  const food: number[] = [];
  for (const p of g.food.values()) food.push(p.id, Math.round(p.x * 10), Math.round(p.y * 10), p.v, p.c);
  const paths = g.sides.map((s) => {
    const out: number[] = [];
    const from = Math.max(0, s.path.length - Math.ceil(s.len / SPACE) - 4);
    for (let i = from; i < s.path.length; i += 3) out.push(Math.round(s.path[i][0] * 10), Math.round(s.path[i][1] * 10));
    return out;
  });
  link?.send({ t: 'go', n: g.id, s: g.seq, l: Math.ceil(g.left * 10), seats: g.sides.map((s) => s.id), food, paths, p: places(g) }, to);
}
const places = (g: Game) => g.field!.worms.flatMap((w) => [Math.round(w.x * 10), Math.round(w.y * 10), Math.round(w.a * 100), Math.round(w.len * 10), (w.alive ? 1 : 0) + (w.fast ? 2 : 0)]);
function seat(g: Game, i: number, id: string | null): void {
  g.field!.crew(i, id ? null : level);
  link?.send({ t: 'seat', n: g.id, i, id });
  sit(g, i, id);
}
function sit(g: Game, i: number, id: string | null): void {
  const s = g.sides[i];
  s.id = id;
  s.name = id ? nameOf(id) : CREW[i];
}
const nums = (v: unknown, most: number): v is number[] => Array.isArray(v) && v.length <= most && v.every((x) => typeof x === 'number' && Number.isInteger(x));
const seatNo = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS;
const isNews = (n: News | null): n is News =>
  !!n && (n.t === 'eat' ? nums(n.ids, 20000) : n.t === 'add' ? nums(n.p, 20000) && n.p.length % 5 === 0 : n.t === 'in' ? seatNo(n.who) : n.t === 'out' && seatNo(n.who) && Number.isInteger(n.by) && n.by >= -1 && n.by < SEATS);
/** A straight body behind a head, for a worm this screen has not seen move yet. */
function straight(s: Side): void {
  s.path = [];
  for (let d = s.len + 1; d > 0; d -= SPACE) s.path.push([s.x - Math.cos(s.a) * d, s.y - Math.sin(s.a) * d] as Dot);
  s.gone = 0;
}
function put(g: Game, p: number[], snap: boolean): void {
  g.sides.forEach((s, i) => {
    const to = { x: p[i * 5] / 10, y: p[i * 5 + 1] / 10, a: p[i * 5 + 2] / 100, len: p[i * 5 + 3] / 10 };
    const [alive, fast] = [(p[i * 5 + 4] & 1) > 0, (p[i * 5 + 4] & 2) > 0];
    const fresh = alive && !s.alive;
    s.to = to;
    s.fast = fast;
    if (snap || fresh || Math.hypot(to.x - s.x, to.y - s.y) > 12) {
      Object.assign(s, { x: to.x, y: to.y, a: to.a, len: to.len });
      if (fresh || !s.path.length) straight(s);
    }
    s.alive = alive;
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
  if (g.field && i >= 0) seat(g, i, null);
}
function hear(raw: unknown, from: string): void {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== 'object' || !link) return;
  if (m.t === 'invite') {
    if (playing() || joined) return;
    if (hosting) {
      if (hosting.length > 1 || me() < from) return link.send({ t: 'invite' }, from);
      return join(from);
    }
    invitedBy = from;
  } else if (m.t === 'join') {
    if (hosting && !hosting.includes(from) && hosting.length < SEATS) {
      hosting.push(from);
      knock(0.4, 1400, 0.05);
      gather();
    } else if (playing() && game!.field) {
      // In the middle of a game: they take over the computer's shortest worm
      const g = game!;
      const old = g.sides.findIndex((s) => s.id === from);
      const free = g.sides.map((s, i) => ({ s, i })).filter((x) => !x.s.id).sort((a, b) => a.s.len - b.s.len)[0];
      if (old < 0 && !free) return link.send({ t: 'full' }, from);
      if (old < 0) seat(g, free.i, from);
      whole(g, from);
    }
  } else if (m.t === 'full') {
    if (joined === from) stop('That game is full.');
  } else if (m.t === 'leave') gone(from);
  else if (m.t === 'hi') {
    if (hosting || (playing() && game!.field)) link.send({ t: 'invite' }, from);
  } else if (m.t === 'go') {
    const again = playing() && game!.host === from && game!.id === m.n;
    const seats = m.seats as (string | null)[];
    const paths = m.paths as number[][];
    if ((!again && joined !== from) || !Number.isInteger(m.n) || !Number.isInteger(m.s) || !Number.isInteger(m.l)) return;
    if (!Array.isArray(seats) || seats.length !== SEATS || !seats.every((s) => s === null || typeof s === 'string') || !seats.includes(me())) return;
    if (!nums(m.food, 40000) || m.food.length % 5 || !Array.isArray(paths) || paths.length !== SEATS || !paths.every((t) => nums(t, 8000)) || !nums(m.p, SEATS * 5) || m.p.length !== SEATS * 5) return;
    const g = again ? game! : begin('room', from, seats, m.n as number, null);
    if (again) seats.forEach((id, i) => sit(g, i, id));
    g.food.clear();
    const f = m.food;
    for (let i = 0; i + 4 < f.length; i += 5) g.food.set(f[i], { id: f[i], x: f[i + 1] / 10, y: f[i + 2] / 10, v: f[i + 3], c: f[i + 4] });
    put(g, m.p, true);
    g.sides.forEach((s, i) => {
      if (paths[i].length < 4) return straight(s);
      s.path = [];
      for (let k = 0; k + 1 < paths[i].length; k += 2) s.path.push([paths[i][k] / 10, paths[i][k + 1] / 10]);
      s.gone = 0;
    });
    if (!again) {
      const mine = g.sides[g.me];
      want = mine.a;
      Object.assign(pond.cam, { x: mine.x, y: mine.y });
    }
    g.seq = m.s as number;
    g.left = (m.l as number) / 10;
    g.heard = performance.now();
    g.quiet = 0;
  }
  const g = game;
  if (g && !g.over && m.n === g.id) {
    if (m.t === 'want' && g.field) {
      const i = g.sides.findIndex((s) => s.id === from);
      if (i >= 0 && typeof m.a === 'number' && Number.isFinite(m.a)) {
        g.field.worms[i].want = m.a;
        g.field.worms[i].rush = m.f === 1;
      }
    } else if (m.t === 'again' && g.field) {
      if (g.sides.some((s) => s.id === from)) whole(g, from);
    } else if (m.t === 'seat' && from === g.host && seatNo(m.i) && (m.id === null || typeof m.id === 'string')) {
      if (m.id !== me()) sit(g, m.i, m.id);
    } else if (m.t === 'at' && from === g.host && !g.field) {
      if (!Number.isInteger(m.s) || !Number.isInteger(m.l) || !nums(m.p, SEATS * 5) || m.p.length !== SEATS * 5 || !Array.isArray(m.news) || m.news.length > 200 || !(m.news as News[]).every(isNews)) return;
      if ((m.s as number) <= g.seq) return;
      const now = performance.now();
      if (m.s !== g.seq + 1 && now - g.quiet > 1000) {
        // A message went missing: ask for the whole pond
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
void connect('worms.html').then((l) => {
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
  state: () => game && { mode: game.mode, runs: !!game.field, me: game.me, left: game.left, over: game.over, seq: game.seq, food: game.food.size, sides: game.sides.map((s) => ({ id: s.id, name: s.name, x: s.x, y: s.y, a: s.a, len: s.len, alive: s.alive, fast: s.fast, path: s.path.length })) },
  room: () => link && { mates: link.mates.length },
  edge: R,
  thick,
  /** Plays on quickly with the computer at my wheel. Only on the developer's machine, or it would win games. */
  hurry: (seconds: number) => {
    const g = game;
    if (!g?.field || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    g.field.crew(g.me, 'hard');
    for (let i = 0; i < seconds && !g.over; i++) run(g, 1);
    if (!g.over) g.field.crew(g.me, null);
    want = g.field.worms[g.me].a;
  },
};
