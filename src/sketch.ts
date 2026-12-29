// Sketch It: one person draws a word, everyone else in the room types what it is. Whoever starts the game keeps the
// order and the clock; whoever draws knows the word and says which guesses are right. Alone it is a drawing board.
import { $, bad, clink, good, knock, soundButton } from './gamekit';
import { connect, type GameLink } from './gamelink';
import { backdrop } from './gamescene';
import { near, plain, WORDS } from './sketch-words';
import { record } from './tally';

backdrop('studio');
const ROUNDS = 2;
const PICK_MS = 12000;
const DRAW_MS = 75000;
const REST_MS = 4500;
const MOST = 12;
const COLORS = ['#1f2430', '#e23c3c', '#f28b22', '#f7cd2e', '#35a852', '#2b8be0', '#7a4bd0', '#ef6fae', '#8a5a34', '#ffffff'];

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
}
let link: GameLink | null = null;
let play: Play | null = null;
let word = '';
let invitedBy: string | null = null;
/** I invited: who is in so far. */
let hosting: string[] | null = null;
let joined: string | null = null;
const me = () => link?.self.id ?? '';
const nameOf = (id: string) => (id === me() ? 'You' : (link?.nameOf(id) ?? 'Someone'));
const drawing = () => !play || (play.drawer === me() && play.phase === 'draw');

// ---------- The paper ----------
// A stroke is [colour, width, x, y, x, y, ...], places as 0 to 1000 across and 0 to 700 down.
type Stroke = number[];
const paper = $<HTMLCanvasElement>('paper');
const c = paper.getContext('2d')!;
let strokes: Stroke[] = [];
let color = 0;
let width = 8;
let mine: Stroke | null = null;
let sentTo = 0;
let flushAt = 0;
function fit(): void {
  const r = paper.getBoundingClientRect();
  const k = Math.min(2, devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * k));
  if (paper.width === w) return;
  paper.width = w;
  paper.height = Math.round(w * 0.7);
  redraw();
}
function line(s: Stroke, from = 0): void {
  const k = paper.width / 1000;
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
function redraw(): void {
  c.fillStyle = '#fffdf6';
  c.fillRect(0, 0, paper.width, paper.height);
  for (const s of strokes) line(s);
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
  if (!drawing() || mine || strokes.length > 1500) return;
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
  mine = null;
  redraw();
}
$('undo').addEventListener('click', () => {
  if (!drawing() || mine) return;
  strokes.pop();
  redraw();
  if (play) link?.send({ t: 'undo', n: play.n, i: strokes.length });
});
$('clear').addEventListener('click', () => {
  if (!drawing()) return;
  wipe();
  if (play) link?.send({ t: 'undo', n: play.n, i: 0 });
});
COLORS.forEach((hex, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ink';
  b.style.setProperty('--ink', hex);
  b.setAttribute('aria-label', ['Black', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Brown', 'White, rubs out'][i]);
  b.addEventListener('click', () => {
    color = i;
    tools();
  });
  $('inks').append(b);
});
for (const b of $('sizes').querySelectorAll<HTMLButtonElement>('button'))
  b.addEventListener('click', () => {
    width = Number(b.dataset.w);
    tools();
  });
function tools(): void {
  [...$('inks').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === color)));
  for (const b of $('sizes').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.w) === width));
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
  if (!text || !play || !link || play.phase !== 'draw' || play.drawer === me() || play.got.has(me())) return;
  link.send({ t: 'guess', n: play.n, text }, play.drawer);
  say(`You: ${text}`);
});

// ---------- The game ----------
const score = (id: string, by: number) => play!.points.set(id, (play!.points.get(id) ?? 0) + by);
/** Whoever drew comes round again until everyone has had their turns. The host only. */
function next(): void {
  if (!play || !link || play.host !== me()) return;
  const p = play;
  if (p.ids.length < 2 || p.n >= p.ids.length * ROUNDS) return finish();
  const n = p.n + 1;
  const drawer = p.ids[(n - 1) % p.ids.length];
  const m = { t: 'turn', n, drawer, ids: p.ids, points: [...p.points] };
  link.send(m);
  turn(n, drawer);
}
function turn(n: number, drawer: string): void {
  if (!play) return;
  Object.assign(play, { n, drawer, phase: 'pick', until: performance.now() + PICK_MS, shown: '', got: new Set<string>() });
  word = '';
  wipe();
  $('card').hidden = true;
  if (drawer === me()) {
    const picks = [...WORDS].sort(() => Math.random() - 0.5).slice(0, 3);
    $('picks').replaceChildren(
      ...picks.map((w) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = w;
        b.addEventListener('click', () => choose(w));
        return b;
      }),
    );
    good();
  } else {
    say(`${nameOf(drawer)} ${drawer === me() ? 'draw' : 'draws'} now.`, 'news');
    knock(0.4, 900, 0.06);
  }
  render();
}
function choose(w: string): void {
  if (!play || play.drawer !== me() || play.phase !== 'pick') return;
  word = w;
  const blanks = w.replace(/[a-z]/g, '_');
  link?.send({ t: 'word', n: play.n, blanks });
  begin(blanks);
  play.shown = w;
  render();
}
function begin(blanks: string): void {
  if (!play) return;
  play.phase = 'draw';
  play.until = performance.now() + DRAW_MS;
  play.shown = blanks;
  render();
  if (play.drawer !== me()) $('guess').focus({ preventScroll: true });
}
/** The drawer's side: a guess came in. The quicker, the more points; the drawer gets some for each. */
function judge(from: string, text: string): void {
  if (!play || !link || play.phase !== 'draw' || play.drawer !== me() || !play.ids.includes(from) || play.got.has(from)) return;
  if (plain(text) === plain(word)) {
    const by = 50 + Math.round(Math.max(0, play.until - performance.now()) / (DRAW_MS / 50)) - Math.min(30, play.got.size * 10);
    const m = { t: 'right', n: play.n, id: from, by, draw: 25 };
    link.send(m);
    right(from, by, 25);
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
  // Everyone in it counts in the running score, with each person: who had more points
  if (p.ids.includes(me()) && p.n >= p.ids.length) for (const id of p.ids) if (id !== me()) record('sketch.html', id, link!.nameOf(id), Math.sign(pts(me()) - pts(id)) as 1 | -1 | 0);
  const tie = rank.length > 1 && pts(rank[0]) === pts(rank[1]);
  card(tie ? 'A tie' : rank[0] === me() ? 'You won' : `${nameOf(rank[0])} won`, rank.map((id, i) => `${i + 1}. ${nameOf(id)} ${pts(id)}`).join('\n'));
  play = null;
  render();
}
/** The clock, on every screen. The host moves things on; the drawer ends a turn when its time is up. */
window.setInterval(() => {
  if (!play) return;
  const left = play.until - performance.now();
  $('clock').style.setProperty('--left', String(Math.max(0, left / (play.phase === 'draw' ? DRAW_MS : play.phase === 'pick' ? PICK_MS : REST_MS))));
  $('clock-num').textContent = String(Math.max(0, Math.ceil(left / 1000)));
  if (left > 0) return;
  if (play.drawer === me()) {
    if (play.phase === 'pick') choose(($('picks').firstElementChild as HTMLElement | null)?.textContent ?? WORDS[0]);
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
const HOW = 'One of you draws, everyone else types what it is. Quick guesses earn more.';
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
  play = { host: me(), ids, points: new Map(ids.map((id) => [id, 0])), n: 0, drawer: '', phase: 'rest', until: 0, shown: '', got: new Set() };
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
  if (m.t === 'invite') {
    if (play) return;
    if (hosting) {
      // Both invited at once: the same one gives way on both sides
      if (hosting.length > 1 || me() < from) return link.send({ t: 'invite' }, from);
      return join(from);
    }
    if (joined) return;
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
      link.send({ t: 'late', n: play.n, drawer: play.drawer, phase: play.phase, left: Math.max(0, play.until - performance.now()), shown: play.drawer === me() && play.phase === 'draw' ? word.replace(/[a-z]/g, '_') : play.shown, ids: play.ids, points: [...play.points] });
      say(`${nameOf(from)} joined.`, 'news');
      render();
    }
  } else if (m.t === 'late') {
    if (!isIds(m.ids) || !isPoints(m.points) || !whole(m.n, 999)) return;
    if (play?.host === from) {
      play.ids = m.ids;
      return render();
    }
    if (play || !m.ids.includes(me()) || joined !== from || typeof m.drawer !== 'string') return;
    const phase = m.phase === 'draw' || m.phase === 'pick' ? m.phase : 'rest';
    play = { host: from, ids: m.ids, points: new Map(m.points), n: m.n, drawer: m.drawer, phase, until: performance.now() + (whole(Math.round(Number(m.left)), DRAW_MS) ? Number(m.left) : 0), shown: words(m.shown), got: new Set() };
    joined = null;
    wipe();
    link.send({ t: 'paper', n: play.n }, play.drawer);
    $('card').hidden = true;
    render();
  } else if (m.t === 'turn') {
    if (!isIds(m.ids) || !isPoints(m.points) || !whole(m.n, 999) || typeof m.drawer !== 'string' || !m.ids.includes(m.drawer) || !m.ids.includes(me())) return;
    if (play ? play.host !== from : joined !== from) return;
    play ??= { host: from, ids: m.ids, points: new Map(), n: 0, drawer: '', phase: 'rest', until: 0, shown: '', got: new Set() };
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
  if (m.t === 'paper' && play.drawer === me()) {
    // Someone came late: they get what is drawn so far
    strokes.forEach((s, i) => link!.send({ t: 'ink', n: play!.n, i, c: s[0], w: s[1], at: 0, p: s.slice(2) }, from));
    return;
  }
  if (m.t === 'was' && (from === play.drawer || from === play.host)) return rest(words(m.word));
  if (from !== play.drawer) return;
  if (m.t === 'word' && play.phase === 'pick') begin(words(m.blanks));
  else if (m.t === 'right' && typeof m.id === 'string' && play.ids.includes(m.id) && whole(m.by, 100) && whole(m.draw, 100)) right(m.id, m.by, m.draw);
  else if (m.t === 'said' && typeof m.id === 'string' && play.ids.includes(m.id)) said(m.id, words(m.text), m.close === true);
  else if (m.t === 'undo' && whole(m.i, 1500)) {
    strokes.length = Math.min(strokes.length, m.i);
    redraw();
  } else if (m.t === 'ink') {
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
  $('word').textContent = !p ? '' : p.phase === 'pick' ? (p.drawer === me() ? 'Pick a word' : `${nameOf(p.drawer)} is picking a word`) : p.shown;
  $('word').classList.toggle('blanks', !!p && p.phase === 'draw' && p.drawer !== me());
  const input = $<HTMLInputElement>('guess');
  const mayGuess = !!p && p.drawer !== me() && !p.got.has(me());
  input.disabled = !mayGuess || p!.phase !== 'draw';
  $('guess-form').hidden = !!p && p.drawer === me();
  input.placeholder = p?.got.has(me()) ? 'You got it' : 'What is it?';
  $('people').replaceChildren(
    ...(p ? [...p.ids].sort((a, b) => (p.points.get(b) ?? 0) - (p.points.get(a) ?? 0)) : []).map((id) => {
      const li = document.createElement('li');
      li.append(Object.assign(document.createElement('span'), { textContent: nameOf(id) }), Object.assign(document.createElement('b'), { textContent: String(p!.points.get(id) ?? 0) }));
      li.classList.toggle('draws', id === p!.drawer);
      li.classList.toggle('got', p!.got.has(id));
      return li;
    }),
  );
  fit();
}

soundButton();
tools();
card('Sketch It', HOW);
render();
redraw();
addEventListener('resize', fit);
void connect('sketch.html').then((l) => {
  link = l;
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
