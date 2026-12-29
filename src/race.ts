// The racing page: my car, the computer's cars or everyone in the room, and the card in between.
// In a room each screen drives its own car and sends where it is twelve times a second.
import { $, knock, good, soundButton, load, save } from './gamekit';
import { COMPUTER, record } from './tally';
import { connect, type GameLink } from './gamelink';
import { TRACKS, Track, Car, Driver, places, clock, turn, LAPS, STEP, type Level, type Pedals } from './race-engine';
import { COLORS, Scene, drawMap, outline, type Shown } from './race-draw';

const TITLE = 'Lap Dash';
const HOW = matchMedia('(pointer: coarse)').matches ? 'Three laps. Steer on the left, gas and brake on the right.' : 'Three laps. Arrow keys or W A S D, and R puts you back on the road.';
const LEAD = 3.2;
interface At {
  x: number;
  y: number;
  a: number;
  v: number;
  way: number;
  done: number;
}
interface Other {
  id: string;
  name: string;
  color: string;
  /** A computer car, driven here. */
  car?: Car;
  driver?: Driver;
  /** Someone in the room: the last places heard, and what is shown now. */
  from?: At;
  to?: At;
  heard: number;
  gap: number;
  now: At;
  gone: boolean;
}
type Mode = 'computer' | 'clock' | 'room';
interface Race {
  mode: Mode;
  id: number;
  track: Track;
  me: Car;
  color: string;
  others: Other[];
  /** Seconds until the start, then below zero. */
  wait: number;
  auto: Driver;
  shownEnd: boolean;
  /** When the first one got home. */
  first: number;
  over: boolean;
}
let race: Race | null = null;
let trackId = load('race-track', 'bay');
let level = load<Level>('race-level', 'easy');
const best = load<Record<string, number>>('race-best', {});
const scene = new Scene($<HTMLCanvasElement>('stage'));
const lookOf = (id: unknown) => TRACKS.find((t) => t.id === id);
if (!lookOf(trackId)) trackId = 'bay';

// ---------- Driving ----------
const down = new Set<string>();
const KEYS: Record<string, string> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake' };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !$('card').hidden) return;
  if (e.code === 'KeyR' && !e.repeat) return rescue();
  const k = KEYS[e.code];
  if (!k) return;
  e.preventDefault();
  down.add(k);
});
addEventListener('keyup', (e) => down.delete(KEYS[e.code]));
addEventListener('blur', () => down.clear());
for (const b of document.querySelectorAll<HTMLElement>('[data-pad]')) {
  const k = b.dataset.pad!;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    down.add(k);
    b.classList.add('on');
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(end, () => (down.delete(k), b.classList.remove('on')));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
let touch = matchMedia('(pointer: coarse)').matches;
addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || touch) return;
  touch = true;
  show();
});
const pedals = (): Pedals => ({
  steer: (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0),
  gas: down.has('brake') ? -1 : down.has('gas') ? 1 : 0,
});
function rescue(): void {
  if (race && race.wait <= 0 && !race.me.done) race.me.rescue();
}
$('reset').addEventListener('click', rescue);

// ---------- A race ----------
const still = (c: Car): At => ({ x: c.x, y: c.y, a: c.a, v: c.speed, way: c.way, done: c.done });
function begin(mode: Mode, look = lookOf(trackId)!, grid: { id: string; name: string }[] = [], mine = 0, id = 0): void {
  const track = new Track(look);
  const others: Other[] = [];
  const add = (o: Pick<Other, 'id' | 'name'>, place: number, driver?: Driver) => {
    const car = new Car(track, place);
    others.push({ ...o, color: COLORS[place % COLORS.length], ...(driver ? { car, driver } : {}), heard: 0, gap: 0.09, now: still(car), gone: false });
  };
  if (mode === 'computer') ['Rosa', 'Tariq', 'Mina'].forEach((name, i) => add({ id: `c${i}`, name }, i + 1, new Driver(level, i)));
  grid.forEach((g, i) => i !== mine && add(g, i));
  race = { mode, id, track, me: new Car(track, mine), color: COLORS[mine % COLORS.length], others, wait: LEAD, auto: new Driver('normal', 0), shownEnd: false, first: 0, over: false };
  scene.use(track);
  down.clear();
  $('card').hidden = true;
  $<HTMLElement>('card').blur();
  show();
}
let count = 9;
function big(text: string, stay = 0): void {
  const b = $('big');
  b.textContent = text;
  b.hidden = !text;
  if (stay) window.setTimeout(() => b.textContent === text && (b.hidden = true), stay);
}
function step(r: Race, dt: number): void {
  if (r.wait > 0) {
    r.wait -= dt;
    const n = Math.ceil(r.wait);
    if (n !== count) {
      count = n;
      if (n > 0 && n <= 3) {
        big(String(n));
        knock(0.6, 520, 0.09);
      } else if (n <= 0) {
        big('Go', 700);
        knock(0.8, 1100, 0.14);
      }
    }
    return;
  }
  const lap = r.me.step(r.me.done ? r.auto.drive(r.me) : pedals(), dt);
  if (lap && !(r.me.done && r.me.lap > LAPS)) {
    const took = r.me.best;
    if (r.me.lap === LAPS - 1) big('Last lap', 1200);
    if (!best[r.track.look.id] || took < best[r.track.look.id]) {
      best[r.track.look.id] = Math.round(took * 1000) / 1000;
      save('race-best', best);
    }
    if (r.me.done) {
      big('Finish', 1300);
      good();
      sendAt(true);
    } else knock(0.5, 1500, 0.07);
  }
  for (const o of r.others)
    if (o.car && o.driver) {
      o.car.step(o.driver.drive(o.car), dt);
      o.now = still(o.car);
    }
}
/** Cars of others glide between the places heard, and on a little when one is late. */
function glide(o: Other, dt: number): void {
  if (!o.to || !o.from) return;
  o.heard += dt;
  const t = Math.min(1.8, o.heard / o.gap);
  const mix = (a: number, b: number) => a + (b - a) * t;
  o.now = { ...o.to, x: mix(o.from.x, o.to.x), y: mix(o.from.y, o.to.y), a: o.from.a + turn(o.to.a - o.from.a) * Math.min(t, 1.3) };
}
interface Row {
  name: string;
  color: string;
  done: number;
  way: number;
  me: boolean;
  gone: boolean;
}
const table = (r: Race): Row[] =>
  places<Row>([{ name: 'You', color: r.color, done: r.me.done, way: r.me.way, me: true, gone: false }, ...r.others.map((o) => ({ name: o.name, color: o.color, done: o.now.done, way: o.gone && !o.now.done ? -1e6 : o.now.way, me: false, gone: o.gone }))]);
const nth = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor((n % 100) / 10) === 1 ? 0 : n % 10]}`;

let left = 0;
let last = performance.now();
let tick = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const r = race;
  if (!r) return;
  left += dt;
  while (left >= STEP) {
    left -= STEP;
    step(r, STEP);
  }
  scene.trace(r.me);
  for (const o of r.others) if (!o.car) glide(o, dt);
  const cars: Shown[] = [...r.others.filter((o) => !o.gone).map((o) => ({ x: o.now.x, y: o.now.y, a: o.now.a, color: o.color, name: o.name, ghost: true })), { x: r.me.x, y: r.me.y, a: r.me.a, color: r.color, name: '', ghost: false }];
  scene.draw(r.me, cars, r.me.done ? 0 : pedals().steer, dt);
  if (++tick % 4 === 0) gauges(r, cars);
  sendAt(false);
  finish(r);
}
let astray = 0;
function gauges(r: Race, cars: Shown[]): void {
  drawMap($<HTMLCanvasElement>('map'), r.track, cars);
  const rows = table(r);
  $('place').textContent = r.others.length ? `${nth(rows.findIndex((x) => x.me) + 1)} of ${rows.length}` : '';
  $('lap').textContent = `Lap ${Math.min(LAPS, Math.max(1, r.me.lap + 1))} of ${LAPS}`;
  $('time').textContent = clock(r.me.done || r.me.time);
  const b = best[r.track.look.id];
  $('best').textContent = b ? `Best lap ${clock(b)}` : '';
  // Driving the wrong way for a while
  const back = !r.me.done && r.me.speed > 70 && Math.abs(turn(Math.atan2(r.me.vy, r.me.vx) - r.track.dir[r.me.spot])) > 2;
  astray = back ? astray + 1 : 0;
  if (astray === 14) big('Wrong way', 1400);
}
function finish(r: Race): void {
  const home = (o: Other) => o.gone || o.now.done > 0;
  if (!r.first && (r.me.done || r.others.some((o) => o.now.done))) r.first = performance.now();
  const late = r.first > 0 && performance.now() - r.first > 60000;
  if (!r.over && r.me.done && (r.others.every(home) || r.mode === 'computer' || late)) {
    r.over = true;
    // Against the computer only first place wins. In a room it counts with each person: who was home first.
    if (r.mode === 'computer') record('race.html', COMPUTER, 'Computer', table(r)[0].me ? 1 : -1);
    else if (r.mode === 'room') for (const o of r.others) if (!o.gone || o.now.done) record('race.html', o.id, o.name, o.now.done ? (Math.sign(o.now.done - r.me.done) as 1 | -1 | 0) : 1);
  }
  if (!r.me.done || (r.shownEnd && $('results').dataset.sig === sig(r))) return;
  if (!r.shownEnd) {
    r.shownEnd = true;
    window.setTimeout(() => {
      if (race !== r || hosting || joined) return;
      const rows = table(r);
      const at = rows.findIndex((x) => x.me) + 1;
      say(r.others.length ? (at === 1 ? 'You won' : `You came ${nth(at)}`) : clock(r.me.done), `${r.track.look.name}. Your best lap here: ${clock(best[r.track.look.id])}.`);
      results(r);
    }, 1500);
    return;
  }
  if (!$('card').hidden) results(r);
}
const sig = (r: Race) => table(r).map((x) => `${x.name}${x.done}${x.gone}`).join();
function results(r: Race): void {
  const box = $('results');
  box.hidden = !r.others.length;
  box.dataset.sig = sig(r);
  box.replaceChildren(
    ...table(r).map((x) => {
      const li = document.createElement('li');
      const dot = document.createElement('i');
      dot.style.background = x.color;
      const time = document.createElement('span');
      time.textContent = x.done ? clock(x.done) : x.gone ? 'left' : 'still driving';
      li.append(dot, x.name, time);
      li.classList.toggle('me', x.me);
      return li;
    }),
  );
}

// ---------- The room ----------
let link: GameLink | null = null;
/** I invited: who is in so far. */
let hosting: { id: number; track: string; ids: string[] } | null = null;
/** Someone else's race I am waiting for. */
let joined: { from: string; id: number } | null = null;
let invite: { from: string; id: number; track: string } | null = null;
const MOST = 8;
const nameOf = (id: string) => link?.nameOf(id) ?? 'Someone';
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
let sent = 0;
function sendAt(now: boolean): void {
  const r = race;
  if (!link || !r || r.mode !== 'room' || r.over) return;
  const t = performance.now();
  if (!now && t - sent < (r.me.done ? 500 : 83)) return;
  sent = t;
  const m = r.me;
  link.send({ t: 'at', id: r.id, p: [Math.round(m.x), Math.round(m.y), Math.round(m.a * 1000) / 1000, Math.round(m.speed), m.way, Math.round(m.done * 1000) / 1000] });
}
function hear(raw: unknown, from: string): void {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== 'object' || !link) return;
  if (m.t === 'at') {
    const o = race?.mode === 'room' && m.id === race.id ? race.others.find((x) => x.id === from) : undefined;
    const p = m.p as number[];
    if (!race || !o || !Array.isArray(p) || p.length !== 6 || !p.every((v) => typeof v === 'number' && Number.isFinite(v))) return;
    const at: At = { x: p[0], y: p[1], a: p[2], v: p[3], way: Math.min(p[4], race.track.length * (LAPS + 9)), done: Math.max(0, p[5]) };
    // From where it is shown now, so a late message never makes a car jump back
    o.from = o.to ? { ...o.now } : at;
    if (o.to) o.gap = Math.max(0.05, Math.min(0.6, o.gap * 0.8 + o.heard * 0.2));
    o.to = at;
    o.heard = 0;
    if (!o.now.done && at.done) o.now = { ...o.now, done: at.done, way: at.way };
  } else if (m.t === 'invite') {
    if (!whole(m.id) || !lookOf(m.track)) return;
    invite = { from, id: m.id, track: m.track as string };
    // Both invited at once: the same one of us gives way on both sides
    if (hosting && from < link.self.id && !hosting.ids.length) {
      hosting = null;
      join();
    }
    render();
  } else if (m.t === 'in') {
    if (hosting && m.id === hosting.id && !hosting.ids.includes(from) && hosting.ids.length < MOST - 1) {
      hosting.ids.push(from);
      knock(0.4, 1400, 0.05);
      lobby();
    }
  } else if (m.t === 'out') {
    if (hosting) {
      hosting.ids = hosting.ids.filter((x) => x !== from);
      lobby();
    }
    if (invite?.from === from) invite = null;
    if (joined?.from === from) {
      joined = null;
      say(TITLE, `${nameOf(from)} called it off.`);
    }
    away(from);
    render();
  } else if (m.t === 'go') {
    const grid = m.grid as string[];
    if (!whole(m.id) || !lookOf(m.track) || !Array.isArray(grid) || grid.length > MOST || grid.some((x) => typeof x !== 'string') || new Set(grid).size !== grid.length) return;
    if (invite?.from === from) invite = null;
    const mine = grid.indexOf(link.self.id);
    if (mine > 0 && joined?.from === from && joined.id === m.id) {
      joined = null;
      begin('room', lookOf(m.track), grid.map((id) => ({ id, name: nameOf(id) })), mine, m.id);
    }
    render();
  } else if (m.t === 'hi' && hosting) link.send({ t: 'invite', id: hosting.id, track: hosting.track }, from);
}
function away(id: string): void {
  const o = race?.mode === 'room' ? race.others.find((x) => x.id === id) : undefined;
  if (o) o.gone = true;
}
function host(): void {
  if (!link) return;
  invite = null;
  race = race?.me.done ? race : null;
  hosting = { id: (Math.random() * 2 ** 31) | 0, track: trackId, ids: [] };
  link.send({ t: 'invite', id: hosting.id, track: trackId });
  lobby();
}
function lobby(): void {
  if (!hosting) return;
  const who = hosting.ids.map(nameOf);
  say(lookOf(hosting.track)!.name, who.length ? `In: ${who.join(', ')}` : 'Waiting for the others to join…');
}
function join(): void {
  if (!link || !invite) return;
  quit();
  joined = { from: invite.from, id: invite.id };
  link.send({ t: 'in', id: invite.id }, invite.from);
  say(lookOf(invite.track)!.name, `You are in. ${nameOf(invite.from)} starts the race.`);
  invite = null;
  render();
}
function go(): void {
  if (!link || !hosting?.ids.length) return;
  const grid = [link.self.id, ...hosting.ids];
  link.send({ t: 'go', id: hosting.id, track: hosting.track, grid });
  const { id, track } = hosting;
  hosting = null;
  begin('room', lookOf(track), grid.map((x) => ({ id: x, name: nameOf(x) })), 0, id);
}
/** Out of whatever I was in, and the others hear it. */
function quit(): void {
  if (link && (hosting || joined || (race?.mode === 'room' && !race.over))) link.send({ t: 'out' });
  hosting = joined = null;
}
function mates(): void {
  const here = new Set(link!.mates.map((x) => x.id));
  if (invite && !here.has(invite.from)) invite = null;
  if (hosting) {
    const n = hosting.ids.length;
    hosting.ids = hosting.ids.filter((x) => here.has(x));
    if (hosting.ids.length !== n) lobby();
  }
  if (joined && !here.has(joined.from)) {
    joined = null;
    say(TITLE, 'They left the room.');
  }
  for (const o of race?.mode === 'room' ? race.others : []) if (!here.has(o.id)) o.gone = true;
  render();
}
void connect('race.html').then((l) => {
  link = l;
  if (l) {
    l.onMessage(hear);
    l.onMates(mates);
    l.send({ t: 'hi' });
    const d = l.invite?.d as Record<string, unknown> | null | undefined;
    if (l.invite && d?.t === 'invite' && whole(d.id) && lookOf(d.track)) {
      invite = { from: l.invite.from, id: d.id, track: d.track as string };
      join();
    }
  }
  render();
});
addEventListener('pagehide', quit);

// ---------- The card ----------
function say(title: string, text: string): void {
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('results').hidden = true;
  $('card').hidden = false;
  render();
  show();
}
/** What is on the screen while driving. */
function show(): void {
  const driving = !!race && !!$('card').hidden;
  $('gauges').hidden = $('map').hidden = !race;
  $('reset').hidden = !driving;
  $('pads').hidden = !driving || !touch;
  document.body.classList.toggle('driving', driving);
}
function render(): void {
  const waiting = !!hosting || !!joined;
  const here = !!link && link.mates.length > 0;
  $('vs-room').hidden = !here || waiting || !!invite;
  $('vs-room').textContent = race?.mode === 'room' ? 'Race again' : 'Race the room';
  $('join-room').hidden = !invite || waiting;
  if (invite) $('join-room').textContent = `Join ${nameOf(invite.from)}: ${lookOf(invite.track)!.name}`;
  $('start-room').hidden = !hosting?.ids.length;
  $('start-room').textContent = `Start with ${(hosting?.ids.length ?? 0) + 1}`;
  $('cancel-room').hidden = !waiting;
  document.body.classList.toggle('room-waiting', waiting);
  document.body.classList.toggle('room-first', here);
  for (const b of $('levels').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.level === level));
  for (const b of $('tracks').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.track === trackId));
}
for (const t of TRACKS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.track = t.id;
  b.title = t.about;
  b.innerHTML = outline(t);
  b.append(Object.assign(document.createElement('span'), { textContent: t.name }));
  b.addEventListener('click', () => {
    trackId = t.id;
    save('race-track', trackId);
    if (!race) backdrop();
    render();
  });
  $('tracks').append(b);
}
$('levels').addEventListener('click', (e) => {
  const to = (e.target as HTMLElement).closest('button')?.dataset.level as Level | undefined;
  if (!to) return;
  level = to;
  save('race-level', level);
  render();
});
const solo = (mode: Mode) => () => {
  quit();
  begin(mode);
  render();
};
$('vs-computer').addEventListener('click', solo('computer'));
$('alone').addEventListener('click', solo('clock'));
$('vs-room').addEventListener('click', host);
$('join-room').addEventListener('click', join);
$('start-room').addEventListener('click', () => (go(), render()));
const menu = () => {
  quit();
  race = null;
  big('');
  say(TITLE, HOW);
  backdrop();
};
$('cancel-room').addEventListener('click', menu);
$('restart').addEventListener('click', menu);
/** The chosen track behind the card before anything runs. */
function backdrop(): void {
  const t = new Track(lookOf(trackId)!);
  scene.use(t);
  const c = new Car(t);
  scene.draw(c, [{ x: c.x, y: c.y, a: c.a, color: COLORS[0], name: '', ghost: false }], 0, 1);
}
addEventListener('resize', () => race || backdrop());
soundButton();
$('card-text').textContent = HOW;
render();
show();
backdrop();
requestAnimationFrame(frame);
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () =>
    race && {
      mode: race.mode,
      wait: race.wait,
      track: race.track.look.id,
      lap: race.me.lap,
      way: race.me.way,
      done: race.me.done,
      speed: race.me.speed,
      x: race.me.x,
      y: race.me.y,
      over: race.over,
      others: race.others.map((o) => ({ name: o.name, way: o.now.way, x: o.now.x, y: o.now.y, done: o.now.done, gone: o.gone })),
    },
  room: () => link && { mates: link.mates.length },
  /** Lets the computer drive my car and time run faster. Only on the developer's machine, or it would win races. */
  hurry: (seconds: number) => {
    if (!race || location.hostname !== 'localhost') return;
    const d = new Driver('hard', 0);
    const r = race;
    const mine = r.me.step.bind(r.me);
    r.me.step = (_p, dt) => mine(d.drive(r.me), dt);
    for (let i = 0; i < seconds / STEP && !r.me.done; i++) step(r, STEP);
    delete (r.me as Partial<Car>).step;
  },
};
