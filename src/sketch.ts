// Sketch It: one person draws a word, everyone else in the room types what it is. Whoever starts the game keeps the
// order and the clock; whoever draws knows the word and says which guesses are right. Alone it is a drawing board.
import { $, bad, clink, good, knock, load, save, soundButton } from './gamekit';
import { connect, type GameLink } from './gamelink';
import { backdrop } from './gamescene';
import { CATEGORIES, letters, masked, near, plain, WORDS, type Category } from './sketch-words';
import { record } from './tally';

backdrop('studio');
const PICK_MS = 14000;
const REST_MS = 6000;
const MOST = 12;
const COLORS = ['#1f2430', '#e23c3c', '#f28b22', '#f7cd2e', '#35a852', '#2b8be0', '#7a4bd0', '#ef6fae', '#8a5a34', '#ffffff', '#8d95a5', '#7a1220', '#ffb08a', '#fff2a6', '#9be08d', '#0d5c38', '#8fdcf2', '#173a8c', '#cdb4f4', '#f7c9a5', '#fffdf6'];
const NAMES = ['Black', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Brown', 'White', 'Grey', 'Dark red', 'Peach', 'Cream', 'Light green', 'Dark green', 'Light blue', 'Dark blue', 'Lilac', 'Skin'];
/** The colour of the paper itself. */
const RUB = 20;

/** What whoever starts the game sets for it. */
interface Rules {
  rounds: number;
  /** Seconds to draw. */
  time: number;
  /** Words to pick from. */
  picks: number;
  /** Letters shown along the way. */
  hints: number;
  /** Not even the number of letters is shown. */
  hidden: number;
}
const CHOICES: Record<keyof Rules, number[]> = { rounds: [1, 2, 3, 4, 5, 6, 8, 10], time: [30, 45, 60, 80, 100, 120, 180, 240], picks: [2, 3, 4, 5], hints: [0, 1, 2, 3, 4, 5], hidden: [0, 1] };
const KINDS = Object.keys(CHOICES) as (keyof Rules)[];
const isRules = (v: unknown): v is Rules => !!v && typeof v === 'object' && KINDS.every((k) => CHOICES[k].includes((v as Rules)[k]));
const savedRules = load<Rules | null>('sketch-rules', null);
let rules: Rules = isRules(savedRules) ? savedRules : { rounds: 3, time: 80, picks: 3, hints: 2, hidden: 0 };

interface Play {
  host: string;
  ids: string[];
  points: Map<string, number>;
  /** Turns begun, from 1. */
  n: number;
  drawer: string;
  phase: 'pick' | 'draw' | 'rest' | 'end';
  /** By this device's clock. */
  until: number;
  /** Letters as blanks for the guessers, the word itself for the drawer, or for all once it is over. */
  shown: string;
  got: Set<string>;
  round: number;
  rules: Rules;
  /** What everyone earned in this turn. */
  gain: Map<string, number>;
}
let link: GameLink | null = null;
let play: Play | null = null;
let word = '';
/** The drawer: letters shown so far, by place. */
let open = new Set<number>();
/** The host: who has had their turn in this round, words already offered, and who was voted out. */
let had = new Set<string>();
let used = new Set<string>();
const banned = new Set<string>();
let votes = new Map<string, Set<string>>();
let invitedBy: string | null = null;
/** I invited: who is in so far. */
let hosting: string[] | null = null;
let joined: string | null = null;
const me = () => link?.self.id ?? '';
const nameOf = (id: string) => (id === me() ? 'You' : (link?.nameOf(id) ?? 'Someone'));
const drawing = () => !play || (play.drawer === me() && play.phase === 'draw');

// ---------- The paper ----------
// A stroke is [colour, width, x, y, x, y, ...], places as 0 to 1000 across and 0 to 700 down. Width 0 is the paint
// bucket. The picture has the same size on every screen, so paint runs the same way on all of them.
type Stroke = number[];
const paper = $<HTMLCanvasElement>('paper');
const c = paper.getContext('2d', { willReadFrequently: true })!;
paper.width = 1200;
paper.height = 840;
let filling = false;
let strokes: Stroke[] = [];
let color = 0;
let width = 8;
let mine: Stroke | null = null;
let sentTo = 0;
let flushAt = 0;
function line(s: Stroke, from = 0): void {
  const k = paper.width / 1000;
  if (!s[1]) return pour(s[2] * k, s[3] * k, COLORS[s[0]]);
  c.strokeStyle = c.fillStyle = COLORS[s[0]];
  c.lineWidth = s[1] * k;
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  const i = Math.max(2, 2 + from);
  if (s.length === 4) {
    c.arc(s[2] * k, s[3] * k, (s[1] * k) / 2, 0, 7);
    c.fill();
    return;
  }
  c.moveTo(s[i] * k, s[i + 1] * k);
  for (let j = i + 2; j < s.length; j += 2) c.lineTo(s[j] * k, s[j + 1] * k);
  c.stroke();
}
/** Paint runs from here over everything of nearly the same colour. */
function pour(x: number, y: number, hex: string): void {
  const [w, h] = [paper.width, paper.height];
  const img = c.getImageData(0, 0, w, h);
  const px = new Uint32Array(img.data.buffer);
  const d = img.data;
  const start = Math.min(h - 1, Math.floor(y)) * w + Math.min(w - 1, Math.floor(x));
  const [r, g, b] = [d[start * 4], d[start * 4 + 1], d[start * 4 + 2]];
  const n = parseInt(hex.slice(1), 16);
  const to = ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
  const done = new Uint8Array(w * h);
  // Soft edges of a line are taken along, so no pale rim is left
  const alike = (i: number) => !done[i] && Math.abs(d[i * 4] - r) + Math.abs(d[i * 4 + 1] - g) + Math.abs(d[i * 4 + 2] - b) < 110;
  const stack = [start];
  const hit: number[] = [];
  while (stack.length) {
    let i = stack.pop()!;
    if (!alike(i)) continue;
    const row = i - (i % w);
    while (i > row && alike(i - 1)) i--;
    let [up, down] = [false, false];
    for (; i < row + w && alike(i); i++) {
      done[i] = 1;
      hit.push(i);
      const above = i >= w && alike(i - w);
      if (above && !up) stack.push(i - w);
      up = above;
      const below = i < w * (h - 1) && alike(i + w);
      if (below && !down) stack.push(i + w);
      down = below;
    }
  }
  for (const i of hit) px[i] = to;
  c.putImageData(img, 0, 0);
}
/** Pictures of the paper along the way, so an undo does not draw everything again. */
let saves: { n: number; img: HTMLCanvasElement }[] = [];
function keep(): void {
  if (strokes.length < (saves[saves.length - 1]?.n ?? 0) + 8) return;
  const img = Object.assign(document.createElement('canvas'), { width: paper.width, height: paper.height });
  img.getContext('2d')!.drawImage(paper, 0, 0);
  saves.push({ n: strokes.length, img });
  if (saves.length > 5) saves.shift();
}
function redraw(): void {
  while (saves.length && saves[saves.length - 1].n > strokes.length) saves.pop();
  const from = saves[saves.length - 1];
  if (from) c.drawImage(from.img, 0, 0);
  else {
    c.fillStyle = '#fffdf6';
    c.fillRect(0, 0, paper.width, paper.height);
  }
  for (const s of strokes.slice(from?.n ?? 0)) line(s);
}
const spotOf = (e: PointerEvent): [number, number] => {
  const r = paper.getBoundingClientRect();
  return [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000), Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 700)];
};
function flush(): void {
  if (!mine || !play || !link || mine.length <= sentTo) return;
  link.send({ t: 'ink', n: play.n, i: strokes.length - 1, c: mine[0], w: mine[1], at: sentTo - 2, p: mine.slice(sentTo) });
  sentTo = mine.length;
  flushAt = performance.now();
}
paper.addEventListener('pointerdown', (e) => {
  if (!drawing() || mine || strokes.length > 1500 || e.button) return;
  if (filling && color !== RUB) {
    const [x, y] = spotOf(e);
    const s = [color, 0, x, y];
    keep();
    strokes.push(s);
    line(s);
    if (play) link?.send({ t: 'ink', n: play.n, i: strokes.length - 1, c: color, w: 0, at: 0, p: [x, y] });
    return;
  }
  keep();
  paper.setPointerCapture(e.pointerId);
  mine = [color, width, ...spotOf(e)];
  sentTo = 2;
  strokes.push(mine);
  line(mine);
  flush();
});
paper.addEventListener('pointermove', (e) => {
  if (!mine || !drawing()) return;
  const [x, y] = spotOf(e);
  const n = mine.length;
  if (Math.hypot(x - mine[n - 2], y - mine[n - 1]) < 3) return;
  mine.push(x, y);
  line(mine, n - 4);
  if (performance.now() - flushAt > 70) flush();
});
const lift = () => {
  flush();
  mine = null;
};
paper.addEventListener('pointerup', lift);
paper.addEventListener('pointercancel', lift);
function wipe(): void {
  strokes = [];
  saves = [];
  mine = null;
  redraw();
}
function undo(): void {
  if (!drawing() || mine || !strokes.length) return;
  strokes.pop();
  redraw();
  if (play) link?.send({ t: 'undo', n: play.n, i: strokes.length });
}
$('undo').addEventListener('click', undo);
$('clear').addEventListener('click', () => {
  if (!drawing()) return;
  wipe();
  if (play) link?.send({ t: 'undo', n: play.n, i: 0 });
});
COLORS.slice(0, RUB).forEach((hex, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ink';
  b.style.setProperty('--ink', hex);
  b.setAttribute('aria-label', NAMES[i]);
  b.addEventListener('click', () => {
    color = i;
    tools();
  });
  $('inks').append(b);
});
let inkWas = 0;
const pen = () => {
  filling = false;
  if (color === RUB) color = inkWas;
  tools();
};
const bucket = () => {
  if (color === RUB) color = inkWas;
  filling = true;
  tools();
};
const rubber = () => {
  if (color !== RUB) inkWas = color;
  color = RUB;
  filling = false;
  tools();
};
$('pen').addEventListener('click', pen);
$('fill').addEventListener('click', bucket);
$('rub').addEventListener('click', rubber);
addEventListener('keydown', (e) => {
  if (!drawing() || !$('card').hidden || (e.target as Element).matches('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') undo();
  else if (e.ctrlKey || e.metaKey || e.altKey) return;
  else if (k === 'b') pen();
  else if (k === 'f') bucket();
  else if (k === 'e') rubber();
  else return;
  e.preventDefault();
});
for (const b of $('sizes').querySelectorAll<HTMLButtonElement>('button'))
  b.addEventListener('click', () => {
    width = Number(b.dataset.w);
    tools();
  });
function tools(): void {
  [...$('inks').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === color)));
  for (const b of $('sizes').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.w) === width));
  $('pen').setAttribute('aria-pressed', String(!filling && color !== RUB));
  $('fill').setAttribute('aria-pressed', String(filling && color !== RUB));
  $('rub').setAttribute('aria-pressed', String(color === RUB));
}

// ---------- The talk beside it ----------
function say(text: string, kind = ''): void {
  const li = document.createElement('li');
  li.textContent = text;
  if (kind) li.className = kind;
  const box = $('talk');
  box.append(li);
  while (box.childElementCount > 60) box.firstElementChild!.remove();
  box.scrollTop = box.scrollHeight;
}
$('guess-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('guess');
  const text = input.value.trim().slice(0, 40);
  input.value = '';
  if (!text || !play || !link || play.phase !== 'draw' || play.drawer === me()) return;
  if (play.got.has(me())) {
    // Only for those who know the word already
    for (const id of [play.drawer, ...play.got]) if (id !== me()) link.send({ t: 'chat', n: play.n, text }, id);
    return say(`You: ${text}`, 'aside');
  }
  link.send({ t: 'guess', n: play.n, text }, play.drawer);
  say(`You: ${text}`);
});

// ---------- The game ----------
const score = (id: string, by: number) => {
  play!.points.set(id, (play!.points.get(id) ?? 0) + by);
  play!.gain.set(id, (play!.gain.get(id) ?? 0) + by);
};
/** Everyone draws once a round, in the order they came. The host only. */
function next(): void {
  if (!play || !link || play.host !== me()) return;
  const p = play;
  let drawer = p.ids.find((id) => !had.has(id));
  if (!drawer && p.round < p.rules.rounds) {
    p.round++;
    had = new Set();
    drawer = p.ids[0];
  }
  if (p.ids.length < 2 || !drawer) return finish();
  had.add(drawer);
  const n = p.n + 1;
  link.send({ t: 'turn', n, drawer, ids: p.ids, points: [...p.points], r: p.round, o: p.rules });
  const picks = offer(p.rules.picks);
  if (drawer !== me()) link.send({ t: 'picks', n, words: picks }, drawer);
  turn(n, drawer);
  if (drawer === me()) lay(picks);
}
/** Words nobody has seen in this game yet. */
function offer(n: number): string[] {
  const own = ownWords();
  const from = [...new Set(cats().filter((c) => picked.has(c.id)).flatMap((c) => c.words))];
  const all = own.length >= n && $<HTMLInputElement>('own-only').checked ? own : [...new Set([...(from.length >= n ? from : WORDS), ...own])];
  let left = all.filter((w) => !used.has(w));
  if (left.length < n) {
    used = new Set();
    left = all;
  }
  const picks: string[] = [];
  while (picks.length < n) picks.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  for (const w of picks) used.add(w);
  return picks;
}
function lay(list: string[]): void {
  $('picks').replaceChildren(
    ...list.map((w) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = w;
      b.addEventListener('click', () => choose(w));
      return b;
    }),
  );
}
function turn(n: number, drawer: string): void {
  if (!play) return;
  Object.assign(play, { n, drawer, phase: 'pick', until: performance.now() + PICK_MS, shown: '', got: new Set<string>(), gain: new Map<string, number>() });
  word = '';
  votes = new Map();
  $('picks').replaceChildren();
  wipe();
  $('card').hidden = true;
  $('guess').blur();
  if (drawer === me()) {
    good();
    if (filling || color === RUB) pen();
  } else {
    say(`${nameOf(drawer)} draws now.`, 'news');
    knock(0.4, 900, 0.06);
  }
  render();
}
function choose(w: string): void {
  if (!play || play.drawer !== me() || play.phase !== 'pick') return;
  word = w;
  open = new Set();
  link?.send({ t: 'word', n: play.n, blanks: blanks() });
  begin(w);
}
/** What the guessers see of the word right now. */
const blanks = () => (play?.rules.hidden ? '?' : masked(word, open));
function begin(shown: string): void {
  if (!play) return;
  play.phase = 'draw';
  play.until = performance.now() + play.rules.time * 1000;
  play.shown = shown;
  render();
  if (play.drawer !== me()) $('guess').focus({ preventScroll: true });
}
/** The drawer shows a letter now and then, never more than half of them. */
function hint(): void {
  const p = play!;
  if (p.rules.hidden) return;
  const gone = 1 - (p.until - performance.now()) / (p.rules.time * 1000);
  const all = letters(word);
  const most = Math.min(p.rules.hints, Math.floor(all.length / 2));
  if (open.size >= most || gone < 0.35 + (0.5 * open.size) / most) return;
  const shut = all.filter((i) => !open.has(i));
  open.add(shut[Math.floor(Math.random() * shut.length)]);
  link?.send({ t: 'hint', n: p.n, blanks: blanks() });
}
/** The drawer's side: a guess came in. The quicker, the more points; the drawer earns a share for each. */
function judge(from: string, text: string): void {
  if (!play || !link || play.phase !== 'draw' || play.drawer !== me() || !play.ids.includes(from) || play.got.has(from) || !text) return;
  if (plain(text) === plain(word)) {
    const by = 50 + Math.round((Math.max(0, play.until - performance.now()) / (play.rules.time * 1000)) * 50) - Math.min(30, play.got.size * 10);
    const draw = Math.round(80 / (play.ids.length - 1));
    link.send({ t: 'right', n: play.n, id: from, by, draw });
    right(from, by, draw);
  } else {
    const close = near(plain(text), plain(word));
    link.send({ t: 'said', n: play.n, id: from, text, close });
    said(from, text, close);
  }
}
function said(id: string, text: string, close: boolean): void {
  if (id !== me()) say(`${nameOf(id)}: ${text}`);
  else if (close) say('So close.', 'close');
}
function right(id: string, by: number, draw: number): void {
  if (!play || play.got.has(id)) return;
  play.got.add(id);
  score(id, by);
  score(play.drawer, draw);
  say(`${nameOf(id)} got it! +${by}`, 'right');
  if (id === me() || play.drawer === me()) [0, 1, 2].forEach((i) => window.setTimeout(() => clink(0.4, 1 + i * 0.1), i * 100));
  else knock(0.4, 1500, 0.06);
  render();
  if (play.drawer === me() && play.ids.every((x) => x === me() || play!.got.has(x))) reveal();
}
/** The drawer ends the turn and says what it was. */
function reveal(): void {
  if (!play || !link || play.drawer !== me() || play.phase === 'rest') return;
  link.send({ t: 'was', n: play.n, word });
  rest(word);
}
function rest(was: string): void {
  if (!play || play.phase === 'rest' || play.phase === 'end') return;
  lift();
  play.phase = 'rest';
  play.until = performance.now() + REST_MS;
  play.shown = was;
  $('was').textContent = was || 'Skipped';
  $('was-why').textContent = !was ? 'Nothing was drawn' : play.ids.every((id) => id === play!.drawer || play!.got.has(id)) ? 'Everyone got it' : 'Time is up';
  $('was-round').textContent = `Round ${play.round} of ${play.rules.rounds}`;
  $('gains').replaceChildren(
    ...[...play.ids]
      .sort((a, b) => (play!.gain.get(b) ?? 0) - (play!.gain.get(a) ?? 0))
      .map((id) => {
        const li = document.createElement('li');
        const by = play!.gain.get(id) ?? 0;
        li.append(Object.assign(document.createElement('span'), { textContent: nameOf(id) }), Object.assign(document.createElement('b'), { textContent: `+${by}` }));
        li.classList.toggle('none', !by);
        return li;
      }),
  );
  say(was ? `It was "${was}".` : 'That turn is skipped.', 'news');
  if (was && !play.got.size) bad();
  render();
}
function finish(): void {
  if (!play || play.phase === 'end') return;
  if (play.host === me()) link?.send({ t: 'over', points: [...play.points] });
  play.phase = 'end';
  const p = play;
  const rank = [...p.ids].sort((a, b) => (p.points.get(b) ?? 0) - (p.points.get(a) ?? 0));
  const pts = (id: string) => p.points.get(id) ?? 0;
  $('talk').replaceChildren();
  // Everyone in it counts in the running score, with each person: who had more points
  if (p.ids.includes(me()) && p.n >= p.ids.length) for (const id of p.ids) if (id !== me()) record('sketch.html', id, link!.nameOf(id), Math.sign(pts(me()) - pts(id)) as 1 | -1 | 0);
  const tie = rank.length > 1 && pts(rank[0]) === pts(rank[1]);
  card(tie ? 'A tie' : rank[0] === me() ? 'You won' : `${nameOf(rank[0])} won`, rank.map((id, i) => `${i + 1}. ${nameOf(id)} ${pts(id)}`).join('\n'));
  play = null;
  render();
}
let ticked = 0;
/** The clock, on every screen. The host moves things on; the drawer ends a turn when its time is up. */
window.setInterval(() => {
  if (!play) return;
  const left = play.until - performance.now();
  $('clock').style.setProperty('--left', String(Math.max(0, left / (play.phase === 'draw' ? play.rules.time * 1000 : play.phase === 'pick' ? PICK_MS : REST_MS))));
  $('clock-num').textContent = String(Math.max(0, Math.ceil(left / 1000)));
  if (left > 0) {
    if (play.phase === 'draw') {
      if (play.drawer === me()) hint();
      const s = Math.ceil(left / 1000);
      if (s <= 5 && s !== ticked) knock(0.3, 1000, 0.05);
      ticked = s;
    }
    return;
  }
  if (play.drawer === me()) {
    if (play.phase === 'pick') choose(($('picks').firstElementChild as HTMLElement | null)?.textContent ?? offer(1)[0]);
    else if (play.phase === 'draw') reveal();
  }
  if (play?.host === me()) {
    if (play.phase === 'rest') next();
    // Whoever draws went quiet: go on without them
    else if (left < -5000) {
      link?.send({ t: 'was', n: play.n, word: '' });
      rest('');
    }
  } else if (left < -20000 && play) stop('The game went quiet.');
}, 200);

// ---------- The card and the room ----------
const HOW = 'One of you picks a word and draws it, everyone else types what it is. Quick guesses earn more, and letters show along the way.';
function card(title: string, text: string): void {
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('card').hidden = false;
}
function stop(why: string): void {
  play = hosting = joined = null;
  wipe();
  card('Sketch It', why);
  render();
}
function gather(): void {
  if (!hosting) return;
  const others = hosting.filter((id) => id !== me()).map(nameOf);
  card('Sketch It', others.length ? `${others.join(', ')} joined.` : 'Waiting for someone to join…');
  render();
}
function hostIt(): void {
  if (!link) return;
  hosting = [me()];
  invitedBy = joined = null;
  link.send({ t: 'invite' });
  gather();
}
function join(from: string): void {
  if (!link) return;
  hosting = invitedBy = null;
  joined = from;
  link.send({ t: 'join' }, from);
  card('Sketch It', `In ${nameOf(from)}'s game. Starting soon…`);
  render();
}
$('vs-room').addEventListener('click', hostIt);
$('join-room').addEventListener('click', () => invitedBy && join(invitedBy));
$('start-room').addEventListener('click', () => {
  if (!link || !hosting || hosting.length < 2) return;
  const ids = hosting;
  hosting = null;
  had = new Set();
  used = new Set();
  banned.clear();
  play = { host: me(), ids, points: new Map(ids.map((id) => [id, 0])), n: 0, drawer: '', phase: 'rest', until: 0, shown: '', got: new Set(), round: 1, rules: { ...rules }, gain: new Map() };
  next();
});
$('cancel-room').addEventListener('click', () => {
  link?.send({ t: 'leave' });
  stop(HOW);
});
$('alone').addEventListener('click', () => {
  wipe();
  $('card').hidden = true;
  render();
});
$('restart').addEventListener('click', () => {
  if (play || hosting || joined) link?.send({ t: 'leave' });
  stop(HOW);
});
addEventListener('pagehide', () => (play || hosting || joined) && link?.send({ t: 'leave' }));

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.length > 1 && v.length <= MOST && v.every((x) => typeof x === 'string') && new Set(v).size === v.length;
const isPoints = (v: unknown): v is [string, number][] => Array.isArray(v) && v.length <= MOST && v.every((x) => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1]));
const whole = (v: unknown, most: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= most;
const words = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 40) : '');
function gone(id: string): void {
  if (invitedBy === id) invitedBy = null;
  if (hosting?.includes(id)) {
    hosting = hosting.filter((x) => x !== id);
    gather();
  }
  if (joined === id && !play) return stop(`${nameOf(id)} stopped the game.`);
  if (!play?.ids.includes(id)) return;
  if (play.host === id) return stop('The one who started it left, so the game is over.');
  play.ids = play.ids.filter((x) => x !== id);
  say(`${nameOf(id)} left.`, 'news');
  if (play.host === me()) {
    if (play.ids.length < 2) return finish();
    if (play.drawer === id && play.phase !== 'rest') {
      link?.send({ t: 'was', n: play.n, word: '' });
      rest('');
    }
  }
  if (play.drawer === me() && play.phase === 'draw' && play.ids.every((x) => x === me() || play!.got.has(x))) reveal();
  render();
}
function hear(raw: unknown, from: string): void {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== 'object' || !link) return;
  if (banned.has(from) && play?.host === me()) return;
  if (m.t === 'invite') {
    if (play) return;
    if (hosting) {
      // Both invited at once: the same one gives way on both sides
      if (hosting.length > 1 || me() < from) return link.send({ t: 'invite' }, from);
      return join(from);
    }
    if (joined || votedOut === from) return;
    invitedBy = from;
    render();
  } else if (m.t === 'join') {
    if (hosting && hosting.length < MOST && !hosting.includes(from)) {
      hosting.push(from);
      knock(0.4, 1400, 0.05);
      gather();
    } else if (play?.host === me() && !play.ids.includes(from) && play.ids.length < MOST) {
      // In the middle of a game: they guess from now on, and draw when it is their turn
      play.ids.push(from);
      play.points.set(from, 0);
      link.send({ t: 'late', n: play.n, drawer: play.drawer, phase: play.phase, left: Math.round(Math.max(0, play.until - performance.now())), shown: play.drawer === me() && play.phase === 'draw' ? blanks() : play.shown, r: play.round, o: play.rules, ids: play.ids, points: [...play.points] });
      say(`${nameOf(from)} joined.`, 'news');
      render();
    }
  } else if (m.t === 'late') {
    if (!isIds(m.ids) || !isPoints(m.points) || !whole(m.n, 999) || !isRules(m.o) || !whole(m.r, 10)) return;
    if (play?.host === from) {
      play.ids = m.ids;
      return render();
    }
    if (play || !m.ids.includes(me()) || joined !== from || typeof m.drawer !== 'string') return;
    const phase = m.phase === 'draw' || m.phase === 'pick' ? m.phase : 'rest';
    play = { host: from, ids: m.ids, points: new Map(m.points), n: m.n, drawer: m.drawer, phase, until: performance.now() + (whole(m.left, 240000) ? m.left : 0), shown: words(m.shown), got: new Set(), round: m.r, rules: m.o, gain: new Map() };
    joined = null;
    wipe();
    link.send({ t: 'paper', n: play.n }, play.drawer);
    $('card').hidden = true;
    render();
  } else if (m.t === 'turn') {
    if (!isIds(m.ids) || !isPoints(m.points) || !whole(m.n, 999) || typeof m.drawer !== 'string' || !m.ids.includes(m.drawer) || !m.ids.includes(me()) || !isRules(m.o) || !whole(m.r, 10)) return;
    if (play ? play.host !== from : joined !== from) return;
    play ??= { host: from, ids: m.ids, points: new Map(), n: 0, drawer: '', phase: 'rest', until: 0, shown: '', got: new Set(), round: 1, rules: m.o, gain: new Map() };
    play.round = m.r;
    play.rules = m.o;
    joined = null;
    play.ids = m.ids;
    play.points = new Map(m.points);
    turn(m.n, m.drawer);
  } else if (m.t === 'leave') {
    gone(from);
    render();
  } else if (m.t === 'hi') {
    if (hosting || play?.host === me()) link.send({ t: 'invite' }, from);
  } else if (m.t === 'over') {
    if (play?.host !== from || !isPoints(m.points)) return;
    play.points = new Map(m.points);
    finish();
  }
  if (!play || m.n !== play.n) return;
  if (m.t === 'guess') return judge(from, words(m.text));
  if (m.t === 'picks' && from === play.host) {
    if (play.drawer === me() && play.phase === 'pick' && Array.isArray(m.words) && m.words.length <= 5) lay(m.words.map(words).filter((w) => plain(w)));
    return;
  }
  if (m.t === 'chat') {
    if (play.got.has(from) && (play.got.has(me()) || play.drawer === me())) say(`${nameOf(from)}: ${words(m.text)}`, 'aside');
    return;
  }
  if (m.t === 'like') return liked(from, m.up === true);
  if (m.t === 'vote') return typeof m.id === 'string' ? vote(from, m.id) : undefined;
  if (m.t === 'kick' && from === play.host && typeof m.id === 'string' && play.ids.includes(m.id)) {
    if (m.id !== me()) return gone(m.id);
    votedOut = from;
    return stop('The others voted you out of this game.');
  }
  if (m.t === 'paper' && play.drawer === me()) {
    // Someone came late: they get what is drawn so far
    strokes.forEach((s, i) => link!.send({ t: 'ink', n: play!.n, i, c: s[0], w: s[1], at: 0, p: s.slice(2) }, from));
    return;
  }
  if (m.t === 'was' && (from === play.drawer || from === play.host)) return rest(words(m.word));
  if (from !== play.drawer) return;
  if (m.t === 'word' && play.phase === 'pick') begin(words(m.blanks));
  else if (m.t === 'hint' && play.phase === 'draw') {
    play.shown = words(m.blanks);
    knock(0.3, 1800, 0.05);
    render();
  } else if (m.t === 'right' && typeof m.id === 'string' && play.ids.includes(m.id) && whole(m.by, 100) && whole(m.draw, 100)) right(m.id, m.by, m.draw);
  else if (m.t === 'said' && typeof m.id === 'string' && play.ids.includes(m.id)) said(m.id, words(m.text), m.close === true);
  else if (m.t === 'undo' && whole(m.i, 1500)) {
    strokes.length = Math.min(strokes.length, m.i);
    redraw();
  } else if (m.t === 'ink') {
    if (whole(m.i, 1500) && m.i === strokes.length) keep();
    const p = m.p;
    if (!whole(m.i, 1500) || !whole(m.c, COLORS.length - 1) || !whole(m.w, 60) || !whole(m.at, 9000) || !Array.isArray(p) || !p.length || p.length % 2 || p.length > 9000 || !p.every((v) => whole(v, 1000))) return;
    if (m.i > strokes.length) return;
    const s = (strokes[m.i] ??= [m.c, m.w]);
    if (m.at !== s.length - 2) return; // a piece went missing, or came twice
    const n = s.length;
    s.push(...(p as number[]));
    if (s.length >= 4) line(s, n > 2 ? n - 4 : 0);
  }
}
// ---------- Likes, and voting someone out ----------
let likedTurn = 0;
/** Whose game I was voted out of. */
let votedOut = '';
function liked(id: string, up: boolean): void {
  if (!play?.ids.includes(id) || id === play.drawer) return;
  say(`${nameOf(id)} ${up ? (id === me() ? 'like' : 'likes') : id === me() ? 'do not like' : 'does not like'} the drawing.`, 'news');
  if (up && play.drawer === me()) good();
}
for (const [id, up] of [['like', true], ['dislike', false]] as const)
  $(id).addEventListener('click', () => {
    if (!play || !link || likedTurn === play.n) return;
    likedTurn = play.n;
    link.send({ t: 'like', n: play.n, up });
    liked(me(), up);
    render();
  });
const needed = () => Math.floor((play!.ids.length - 1) / 2) + 1;
function vote(by: string, id: string): void {
  if (!play || by === id || id === play.host || !play.ids.includes(id) || !play.ids.includes(by) || play.ids.length < 3) return;
  const set = votes.get(id) ?? new Set<string>();
  if (set.has(by)) return;
  votes.set(id, set.add(by));
  say(`${nameOf(by)} ${by === me() ? 'want' : 'wants'} ${id === me() ? 'you' : nameOf(id)} out (${set.size} of ${needed()}).`, 'news');
  if (play.host === me() && set.size >= needed()) {
    link?.send({ t: 'kick', n: play.n, id });
    banned.add(id);
    gone(id);
  }
  render();
}

// ---------- What the one who starts it can set ----------
const LABEL: Record<keyof Rules, (n: number) => string> = {
  rounds: (n) => (n === 1 ? '1 round' : `${n} rounds`),
  time: (n) => `${n} seconds`,
  picks: (n) => `${n} words`,
  hints: (n) => (n ? (n === 1 ? '1 letter' : `${n} letters`) : 'No letters'),
  hidden: (n) => (n ? 'Nothing' : 'Blanks'),
};
for (const k of KINDS) {
  const s = $<HTMLSelectElement>(`set-${k}`);
  s.append(...CHOICES[k].map((n) => new Option(LABEL[k](n), String(n))));
  s.value = String(rules[k]);
  s.addEventListener('change', () => {
    rules = { ...rules, [k]: Number(s.value) };
    save('sketch-rules', rules);
  });
}
const own = $<HTMLTextAreaElement>('own-words');
own.value = load<string>('sketch-own', '');
const ownWords = (): string[] => [...new Set(own.value.split(/[,\n]/).map((w) => words(w).slice(0, 30)))].filter((w) => plain(w)).slice(0, 500);
const ownNote = () => {
  const n = ownWords().length;
  $('own-count').textContent = n ? `${n} ${n === 1 ? 'word' : 'words'}` : '';
};
own.addEventListener('input', () => {
  save('sketch-own', own.value.slice(0, 20000));
  ownNote();
});
ownNote();

// ---------- Which words: categories, your own saved ones too ----------
const isList = (v: unknown): v is Category => !!v && typeof (v as Category).id === 'string' && typeof (v as Category).name === 'string' && Array.isArray((v as Category).words) && (v as Category).words.every((w) => typeof w === 'string');
let lists: Category[] = (load<unknown[]>('sketch-lists', []) ?? []).filter(isList).map((l) => ({ id: l.id, name: l.name, words: l.words })).slice(0, 30);
const picked = new Set<string>((load<unknown[]>('sketch-cats', ['everyday']) ?? []).filter((x): x is string => typeof x === 'string'));
/** Extra word lists the room's private deck brings, once the room unlocked it. */
const deckLists = (): Category[] => {
  const s = (link?.deck as { sketch?: unknown } | null | undefined)?.sketch;
  return Array.isArray(s) ? s.filter(isList).map((l) => ({ id: `deck-${l.id}`, name: l.name, words: l.words, deck: true })) : [];
};
/** Every category that can be picked here. */
const cats = (): Category[] => [...CATEGORIES, ...deckLists(), ...lists];
function catButtons(): void {
  const box = $('cats');
  if (!cats().some((x) => picked.has(x.id))) picked.add('everyday');
  box.replaceChildren(
    Object.assign(document.createElement('span'), { textContent: 'Words from' }),
    ...cats().map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.name;
      b.title = `${c.words.length} words`;
      b.setAttribute('aria-pressed', String(picked.has(c.id)));
      b.classList.toggle('adult', !!c.deck);
      b.addEventListener('click', () => {
        if (picked.has(c.id)) picked.delete(c.id);
        else picked.add(c.id);
        save('sketch-cats', [...picked]);
        catButtons();
      });
      if (lists.includes(c)) {
        const x = document.createElement('span');
        x.className = 'drop';
        x.role = 'button';
        x.tabIndex = 0;
        x.textContent = '×';
        x.title = x.ariaLabel = `Delete ${c.name}`;
        const drop = (e: Event) => {
          e.stopPropagation();
          lists = lists.filter((l) => l !== c);
          picked.delete(c.id);
          save('sketch-lists', lists);
          save('sketch-cats', [...picked]);
          catButtons();
        };
        x.addEventListener('click', drop);
        x.addEventListener('keydown', (e) => e.key === 'Enter' && drop(e));
        b.append(x);
      }
      return b;
    }),
  );
}
$('own-keep').addEventListener('click', () => {
  const name = words($<HTMLInputElement>('own-name').value).slice(0, 24);
  const list = ownWords();
  if (!name || list.length < 2) return void $<HTMLInputElement>(name ? 'own-words' : 'own-name').focus();
  const was = lists.find((l) => plain(l.name) === plain(name));
  const id = was?.id ?? `own-${Date.now().toString(36)}`;
  lists = [...lists.filter((l) => l !== was), { id, name, words: list }].slice(-30);
  picked.add(id);
  save('sketch-lists', lists);
  save('sketch-cats', [...picked]);
  $<HTMLInputElement>('own-name').value = '';
  own.value = '';
  save('sketch-own', '');
  ownNote();
  catButtons();
});
catButtons();

function render(): void {
  const here = !!link && link.mates.length > 0;
  const waiting = !!hosting || !!joined;
  $('vs-room').hidden = !here || waiting || !!invitedBy;
  $('vs-room').textContent = 'Play with the room';
  $('join-room').hidden = !invitedBy || waiting;
  if (invitedBy) $('join-room').textContent = `Join ${nameOf(invitedBy)}`;
  $('start-room').hidden = !hosting || hosting.length < 2;
  if (hosting) $('start-room').textContent = `Start with ${hosting.length}`;
  $('cancel-room').hidden = !waiting;
  $('alone').hidden = waiting;
  $('no-room').hidden = here || waiting;
  document.body.classList.toggle('room-first', here);
  document.body.classList.toggle('playing', !!play);
  document.body.classList.toggle('my-draw', drawing());
  $('picks-box').hidden = !(play?.phase === 'pick' && play.drawer === me());
  $('clock').hidden = !play;
  const p = play;
  $('round').textContent = p ? `Round ${p.round} of ${p.rules.rounds}` : '';
  $('rest').hidden = p?.phase !== 'rest' || !p.n || !$('was').textContent;
  $('setup').hidden = !hosting;
  $('likes').hidden = !p || p.phase !== 'draw' || p.drawer === me() || likedTurn === p.n;
  $('word').textContent = !p ? '' : p.phase === 'pick' ? (p.drawer === me() ? 'Pick a word' : `${nameOf(p.drawer)} is picking a word`) : p.shown;
  $('word').classList.toggle('blanks', !!p && p.phase === 'draw' && p.drawer !== me() && !p.rules.hidden);
  $('count').textContent = p && p.phase === 'draw' && p.drawer !== me() && !p.rules.hidden ? p.shown.split(' ').map((w) => [...w].length).join(' + ') : '';
  const input = $<HTMLInputElement>('guess');
  const mayGuess = !!p && p.drawer !== me();
  input.disabled = !mayGuess || p!.phase !== 'draw';
  $('guess-form').hidden = !!p && p.drawer === me();
  input.placeholder = p?.got.has(me()) ? 'Talk to those who got it' : 'What is it?';
  $('people').replaceChildren(
    ...(p ? [...p.ids].sort((a, b) => (p.points.get(b) ?? 0) - (p.points.get(a) ?? 0)) : []).map((id) => {
      const li = document.createElement('li');
      li.append(Object.assign(document.createElement('span'), { textContent: nameOf(id) }), Object.assign(document.createElement('b'), { textContent: String(p!.points.get(id) ?? 0) }));
      li.classList.toggle('me', id === me());
      li.classList.toggle('draws', id === p!.drawer);
      li.classList.toggle('got', p!.got.has(id));
      if (p!.ids.length > 2 && id !== me() && id !== p!.host) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vote';
        const n = votes.get(id)?.size ?? 0;
        b.textContent = n ? `Out ${n}/${needed()}` : 'Out';
        b.title = b.ariaLabel = `Vote to remove ${nameOf(id)}`;
        b.disabled = !!votes.get(id)?.has(me());
        b.addEventListener('click', () => {
          link?.send({ t: 'vote', n: play!.n, id });
          vote(me(), id);
        });
        li.append(b);
      }
      return li;
    }),
  );
}

soundButton();
tools();
card('Sketch It', HOW);
render();
redraw();
void connect('sketch.html').then((l) => {
  link = l;
  catButtons();
  l?.onDeck(() => catButtons());
  if (l) {
    l.onMessage(hear);
    l.onMates((mates) => {
      const here = new Set(mates.map((x) => x.id));
      for (const id of new Set([...(play?.ids ?? []), ...(hosting ?? []), ...(joined ? [joined] : []), ...(invitedBy ? [invitedBy] : [])])) if (id !== me() && !here.has(id)) gone(id);
      render();
    });
    l.send({ t: 'hi' });
    if (l.invite && (l.invite.d as { t?: unknown } | null)?.t === 'invite') join(l.invite.from);
  }
  render();
});
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => ({ play: play && { n: play.n, drawer: play.drawer, phase: play.phase, ids: play.ids, points: Object.fromEntries(play.points), shown: play.shown, got: [...play.got] }, word, strokes: strokes.map((s) => s.length), ink: strokes.map((s) => s.join()).join('|') }),
  room: () => link && { mates: link.mates.length },
  // Only on the developer's machine, or it would end other people's turns
  hurry: () => {
    if (play && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) play.until = performance.now();
  },
};
