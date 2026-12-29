// Pinch Shot page: the camera fills the background (mirrored, like a mirror), the hand model runs in a background
// thread, and the game is drawn on top. Without a camera, the mouse or a finger pulls the band.
import { HandWatch } from './fx';
import { valley } from './gamescene';
import { GROUND_Y, LEVELS, PinchShot, WORLD_H, WORLD_W, type SlingState } from './sling';
import { connect, type GameLink } from './gamelink';
import { record } from './tally';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

const canvas = $<HTMLCanvasElement>('stage');
const g = canvas.getContext('2d', { alpha: false });
if (!g) throw new Error('Canvas 2D is not available.');
const params = new URLSearchParams(location.search);
const game = new PinchShot(Math.max(0, Math.min(LEVELS.length - 1, Number(params.get('level') ?? 1) - 1 || 0)));

// The race with the room (set up at the end of this file).
type RacerState = 'playing' | 'cleared' | 'out';
interface Racer {
  pts: number;
  total: number;
  state: RacerState;
}
interface Race {
  host: string;
  ids: string[];
  level: number;
  /** A level is being played right now. */
  on: boolean;
  /** Levels started so far (0 while gathering). */
  played: number;
  racers: Map<string, Racer>;
}
let link: GameLink | null = null;
let race: Race | null = null;
let raceInvite: { from: string; level: number } | null = null;
let raceJoining: { from: string; timer: number } | null = null;
let raceCardOn = false;
/** My points on the towers of this race before the one being played. */
let raceBefore = 0;
let sentSig = '';

// ---------- Camera ----------
const video = document.createElement('video');
video.muted = true;
video.playsInline = true;
let stream: MediaStream | null = null;
let watch: HandWatch | null = null;

async function cameraOn(): Promise<void> {
  if (stream) return;
  hint('Starting the camera...');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
  } catch (err) {
    stream = null;
    hint(err instanceof DOMException && err.name === 'NotAllowedError' ? 'Camera blocked. Allow it in the address bar, or play with the mouse.' : 'No camera found. Play with the mouse.');
    return;
  }
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  setCameraButton(true);
  hint('Loading the hand model...');
  try {
    const track = stream.getVideoTracks()[0];
    watch = await HandWatch.create(track, null, () => undefined);
    // The track may have been stopped while the model loaded.
    if (!stream) {
      watch.stop();
      watch = null;
      return;
    }
    watch.onHands = (hands) => game.hands(hands);
    hint('Show your hand. Pinch to grab the band, pull back, let go.', 5000);
  } catch (err) {
    console.error('hand model failed', err);
    hint('The hand model did not load. You can still play with the mouse.');
  }
}

function cameraOff(): void {
  watch?.stop();
  watch = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  game.hands([]);
  setCameraButton(false);
}

function setCameraButton(on: boolean): void {
  $('camera').setAttribute('aria-pressed', String(on));
}

// ---------- Layout: where the world and the camera sit on the screen ----------
let scale = 1;
let ox = 0;
let oy = 0;
let dpr = 1;
function resize(): void {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  scale = Math.min(innerWidth / WORLD_W, innerHeight / WORLD_H);
  ox = (innerWidth - WORLD_W * scale) / 2;
  oy = (innerHeight - WORLD_H * scale) / 2;
  if (innerHeight > innerWidth * 1.1) hint('Turn your phone sideways for a bigger view.', 6000);
}
let hintTimer = 0;
addEventListener('resize', resize);
resize();

/** The camera picture covers the screen, mirrored; this is where it lands, in screen pixels. */
function videoRect(): { x: number; y: number; w: number; h: number } {
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const s = Math.max(innerWidth / vw, innerHeight / vh);
  return { x: (innerWidth - vw * s) / 2, y: (innerHeight - vh * s) / 2, w: vw * s, h: vh * s };
}
game.toWorld = (p) => {
  const r = videoRect();
  const sx = r.x + (1 - p.x) * r.w;
  const sy = r.y + p.y * r.h;
  return { x: (sx - ox) / scale, y: (sy - oy) / scale };
};
const screenToWorld = (e: PointerEvent): { x: number; y: number } => ({ x: (e.clientX - ox) / scale, y: (e.clientY - oy) / scale });

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  canvas.style.cursor = 'grabbing';
  game.pointer('down', screenToWorld(e));
});
canvas.addEventListener('pointermove', (e) => game.pointer('move', screenToWorld(e)));
const up = (e: PointerEvent): void => {
  canvas.style.cursor = 'grab';
  game.pointer('up', screenToWorld(e));
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);

// ---------- Drawing ----------
/** The valley behind the tower, painted once for each level and window size. */
const place = document.createElement('canvas');
let placeKey = '';
function scene(): HTMLCanvasElement | null {
  if (localStorage.getItem('opi-plain') === 'on') return null;
  const { level } = game.state();
  const key = [canvas.width, canvas.height, level].join();
  if (key !== placeKey) {
    placeKey = key;
    place.width = canvas.width;
    place.height = canvas.height;
    const c = place.getContext('2d', { alpha: false })!;
    c.scale(dpr, dpr);
    valley(c, innerWidth, innerHeight, oy + GROUND_Y * scale, level);
  }
  return place;
}
function frame(now: number): void {
  game.update(now);
  g!.setTransform(dpr, 0, 0, dpr, 0, 0);
  g!.fillStyle = '#0b0d12';
  g!.fillRect(0, 0, innerWidth, innerHeight);
  const back = scene();
  const ground = Math.round((oy + GROUND_Y * scale - 10) * dpr);
  if (stream && video.readyState >= 2) {
    const r = videoRect();
    g!.save();
    g!.translate(r.x + r.w, r.y);
    g!.scale(-1, 1);
    g!.globalAlpha = 0.55;
    g!.drawImage(video, 0, 0, r.w, r.h);
    g!.restore();
    // The camera is the sky; the ground stays
    if (back && ground < canvas.height) {
      g!.setTransform(1, 0, 0, 1, 0, 0);
      g!.drawImage(back, 0, ground, canvas.width, canvas.height - ground, 0, ground, canvas.width, canvas.height - ground);
    }
  } else if (back) {
    g!.setTransform(1, 0, 0, 1, 0, 0);
    g!.drawImage(back, 0, 0);
  } else {
    const sky = g!.createLinearGradient(0, 0, 0, innerHeight);
    sky.addColorStop(0, '#1a2036');
    sky.addColorStop(1, '#0b0d12');
    g!.fillStyle = sky;
    g!.fillRect(0, 0, innerWidth, innerHeight);
  }
  if (!back) {
    g!.setTransform(dpr, 0, 0, dpr, 0, 0);
    g!.fillStyle = '#232838';
    g!.fillRect(0, oy + GROUND_Y * scale, innerWidth, innerHeight);
  }
  g!.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  game.draw(g!);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- Panel ----------
// Towers cleared on this device, so the level list can tick them.
const CLEARED_KEY = 'pinchshot-cleared';
const cleared = new Set<number>((() => {
  try {
    return (JSON.parse(localStorage.getItem(CLEARED_KEY) || '[]') as number[]).filter((n) => Number.isInteger(n));
  } catch {
    return [];
  }
})());
function markCleared(level: number): void {
  cleared.add(level);
  try {
    localStorage.setItem(CLEARED_KEY, JSON.stringify([...cleared]));
  } catch {
    /* private mode: ticks last this visit only */
  }
}

/** Best points and stars for each tower. */
const BEST_KEY = 'pinchshot-best';
type Best = Record<string, { score: number; stars: number }>;
const best: Best = (() => {
  try {
    const all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}') as Best;
    return Object.fromEntries(Object.entries(all ?? {}).filter(([, b]) => b && Number.isFinite(b.score) && b.stars >= 1 && b.stars <= 3));
  } catch {
    return {};
  }
})();
/** Keeps a cleared tower, and says whether it beat the one before. */
function keep(s: SlingState): boolean {
  markCleared(s.level);
  const was = best[s.level];
  if (was && was.score >= s.score) return false;
  best[s.level] = { score: s.score, stars: s.stars };
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    /* private mode: it lasts this visit only */
  }
  return true;
}
const comma = (n: number): string => n.toLocaleString('en-IN');
function starsEl(n: number, big = false): HTMLElement {
  const e = document.createElement('span');
  e.className = big ? 'stars big' : 'stars';
  e.setAttribute('role', 'img');
  e.setAttribute('aria-label', `${n} of 3 stars`);
  e.innerHTML = [1, 2, 3].map((i) => `<svg viewBox="0 0 24 24" class="${i <= n ? 'lit' : ''}" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>`).join('');
  return e;
}
/** The card after a tower: stars, where the points came from, and the best. */
function tally(s: SlingState, fresh: boolean): void {
  const box = $('tally');
  const rows: [string, number][] = [['Cores', s.parts.cores], ['Blocks', s.parts.blocks], ['Chains', s.parts.chain], ['Orbs left', s.parts.orbs]];
  const list = document.createElement('dl');
  for (const [name, n] of rows) if (n) list.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: comma(n) }));
  list.append(Object.assign(document.createElement('dt'), { textContent: 'Total', className: 'sum' }), Object.assign(document.createElement('dd'), { textContent: comma(s.score), className: 'sum' }));
  const next = LEVELS[s.level].stars[s.stars - 1];
  const note = document.createElement('p');
  note.className = 'small';
  note.textContent = [fresh ? 'Your best yet.' : `Your best: ${comma(best[s.level].score)}.`, s.stars < 3 ? `${s.stars + 1} stars at ${comma(next)}.` : ''].filter(Boolean).join(' ');
  box.replaceChildren(starsEl(s.stars, true), list, note);
  box.hidden = false;
}

function showLevels(): void {
  const grid = $('levels');
  grid.replaceChildren(
    ...LEVELS.map((l, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = i === game.state().level ? 'lvl now' : 'lvl';
      b.innerHTML = `<b>${i + 1}</b><span class="lvl-name"></span>`;
      b.querySelector('.lvl-name')!.textContent = l.name + (cleared.has(i) && !best[i] ? ' \u2713' : '');
      if (best[i]) b.append(starsEl(best[i].stars), Object.assign(document.createElement('small'), { textContent: comma(best[i].score) }));
      b.addEventListener('click', () => {
        card.hidden = true;
        game.load(i);
      });
      return b;
    }),
  );
  showCard('Levels', '', 'Close', () => undefined);
  $('card-text').hidden = true;
  grid.hidden = false;
}
$('menu').addEventListener('click', () => {
  if (race?.on) return;
  if (card.hidden || $('levels').hidden) showLevels();
  else card.hidden = true;
});
$('restart').addEventListener('click', () => !race?.on && game.restart());
$('sound').addEventListener('click', () => {
  game.soundOn = !game.soundOn;
  $('sound').setAttribute('aria-pressed', String(game.soundOn));
});
$('camera').addEventListener('click', () => (stream ? cameraOff() : void cameraOn()));

const card = $('card');
let cardAction: (() => void) | null = null;
function showCard(title: string, text: string, go: string, action: () => void, small = ''): void {
  raceCardOn = false;
  $('card-go').hidden = false;
  $('again').hidden = true;
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('card-small').textContent = small;
  $('card-go').textContent = go;
  $('card-mouse').hidden = true;
  $('card-text').hidden = !text;
  $('levels').hidden = true;
  $('tally').hidden = true;
  cardAction = action;
  card.hidden = false;
  renderRaceButtons();
}
$('card-go').addEventListener('click', () => {
  card.hidden = true;
  if (cardAction) {
    cardAction();
    cardAction = null;
  } else void cameraOn();
});
$('card-mouse').addEventListener('click', () => {
  card.hidden = true;
});
$('again').addEventListener('click', () => {
  card.hidden = true;
  cardAction = null;
  game.restart();
});

function hint(text: string, ms = 0): void {
  const el = $('hint');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(hintTimer);
  if (ms) hintTimer = window.setTimeout(() => (el.hidden = true), ms);
}

let lastPhase: SlingState['phase'] = 'aim';
game.onChange = (s) => {
  $('level-name').textContent = s.levelName;
  $('score').textContent = comma(s.score);
  $('best').textContent = !race && best[s.level] ? `Best ${comma(best[s.level].score)}` : '';
  $('level-num').textContent = `${s.level + 1}/${LEVELS.length}`;
  const total = Math.max(LEVELS[s.level].shots, s.shotsLeft);
  const orbs = $('orbs');
  if (orbs.childElementCount !== total || orbs.dataset.left !== String(s.shotsLeft)) {
    orbs.replaceChildren(...Array.from({ length: total }, (_, i) => Object.assign(document.createElement('i'), { className: i < s.shotsLeft ? 'full' : '' })));
    orbs.dataset.left = String(s.shotsLeft);
    orbs.setAttribute('aria-label', `${s.shotsLeft} orbs left`);
  }
  if (race) return raceChange(s);
  if (s.phase !== lastPhase) {
    if (s.phase === 'won' || s.phase === 'done') {
      const fresh = keep(s);
      if (s.phase === 'won') showCard('Tower down', '', 'Next level', () => game.next());
      else {
        const all = Object.values(best).reduce((n, b) => n + b.stars, 0);
        showCard('The last tower is down', `${all} of ${LEVELS.length * 3} stars in all.`, 'Back to the first', () => game.load(0));
      }
      tally(s, fresh);
      $('again').hidden = false;
    }
    else if (s.phase === 'lost') showCard('Out of orbs', `${s.coresLeft} ${s.coresLeft === 1 ? 'core is' : 'cores are'} still standing.`, 'Try again', () => game.restart());
    else if (s.phase === 'aim' && (lastPhase === 'won' || lastPhase === 'lost' || lastPhase === 'done')) card.hidden = true;
    lastPhase = s.phase;
  }
};
game.onChange(game.state());

addEventListener('keydown', (e) => {
  if (race?.on) return;
  if (e.key === 'r' || e.key === 'R') game.restart();
  if (e.key === 'n' || e.key === 'N') game.next();
});

// Tests drive the game with made-up hands instead of a camera.
if (localStorage.getItem('opi-test')) {
  Object.assign(window, {
    opiSling: {
      hands: (h: Array<Array<{ x: number; y: number }>>, t?: number) => game.hands(h, t),
      state: () => game.state(),
      load: (n: number) => game.load(n),
      race: () =>
        race && { host: race.host, ids: race.ids, level: race.level, on: race.on, played: race.played, me: link?.self.id, board: [...$('race-board').children].map((li) => li.textContent) },
      linked: () => !!link,
      pointer: (kind: 'down' | 'move' | 'up', x: number, y: number) => game.pointer(kind, { x, y }),
    },
  });
}

// ---------- Racing the room ----------
// One person starts a race on a level, the others join, and everyone plays that tower at the same moment. Scores
// show live on a board. When all are done (cleared or out of orbs) the standings show and the starter takes everyone
// on to the next level together.
function nameOf(id: string): string {
  return link && id === link.self.id ? 'You' : (link?.nameOf(id) ?? 'Someone');
}
const isRaceHost = (): boolean => !!race && !!link && race.host === link.self.id;
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= 40 && v.every((x) => typeof x === 'string');
const isLevel = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < LEVELS.length;

function raceCard(title: string, text: string): void {
  showCard(title, text, '', () => undefined);
  raceCardOn = true;
  renderRaceButtons();
}

function renderRaceButtons(): void {
  const here = !!link && link.mates.length > 0;
  const free = !race && !raceJoining && $('levels').hidden && !raceCardOn;
  $('race-btn').hidden = !(free && here);
  const join = $('race-join');
  join.hidden = !(free && raceInvite);
  if (raceInvite) join.textContent = `Join ${nameOf(raceInvite.from)}'s race`;
  const start = $<HTMLButtonElement>('race-start');
  start.hidden = !(raceCardOn && isRaceHost() && !race!.on);
  if (race) {
    const last = race.level >= LEVELS.length - 1;
    start.textContent = race.played === 0 ? 'Start the race' : last ? 'Race again' : 'Next level';
    start.disabled = race.played === 0 && race.ids.length < 2;
  }
  const cancel = $('race-cancel');
  cancel.hidden = !(raceCardOn && (!!race || !!raceJoining));
  cancel.textContent = isRaceHost() && race!.played === 0 ? 'Cancel' : 'Leave race';
  $('card-go').hidden = raceCardOn;
  if (raceCardOn) $('card-mouse').hidden = true;
  renderBoard();
}

function renderBoard(): void {
  const board = $('race-board');
  board.hidden = !race;
  if (!race) return;
  const r = race;
  const rows = r.ids
    .map((id) => ({ id, s: r.racers.get(id) ?? { pts: 0, total: 0, state: 'playing' as RacerState } }))
    .sort((a, b) => b.s.total - a.s.total);
  board.replaceChildren(
    ...rows.map(({ id, s }) => {
      const li = document.createElement('li');
      li.className = r.on || r.played ? s.state : '';
      const n = document.createElement('span');
      n.textContent = nameOf(id);
      const b = document.createElement('b');
      b.textContent = comma(s.total);
      li.append(n, b);
      return li;
    }),
  );
}

function gatherCard(): void {
  if (!race) return;
  const r = race;
  const others = r.ids.filter((id) => id !== r.host).map(nameOf);
  const text = isRaceHost()
    ? others.length
      ? `${others.join(', ')} joined.`
      : 'Waiting for someone to join…'
    : `In ${nameOf(r.host)}'s race. Starting soon…`;
  raceCard(`Race: ${LEVELS[r.level].name}`, text);
}

function hostRace(): void {
  if (!link) return;
  const me = link.self.id;
  const level = game.state().level;
  race = { host: me, ids: [me], level, on: false, played: 0, racers: new Map([[me, { pts: 0, total: 0, state: 'playing' }]]) };
  raceInvite = null;
  link.send({ t: 'invite', level });
  gatherCard();
}

function joinRace(from: string): void {
  if (!link) return;
  raceInvite = null;
  link.send({ t: 'join' }, from);
  if (raceJoining) clearTimeout(raceJoining.timer);
  raceJoining = {
    from,
    timer: window.setTimeout(() => {
      raceJoining = null;
      endRaceCard('Pinch Shot', 'No answer. The race may have started without you.');
    }, 8000),
  };
  raceCard('Pinch Shot', `Joining ${nameOf(from)}'s race…`);
}

/** Tells the others I got up, and forgets the race. */
function leaveRace(): void {
  if (link && (race || raceJoining)) link.send({ t: 'leave' });
  if (raceJoining) clearTimeout(raceJoining.timer);
  raceJoining = null;
  race = null;
  renderBoard();
}

/** Back to playing alone, with a word on why. */
function endRaceCard(title: string, text: string): void {
  showCard(title, text, 'Play on', () => undefined);
  renderRaceButtons();
}

function startLevel(level: number, ids: string[], first: boolean): void {
  if (!race || !link) return;
  if (raceJoining) clearTimeout(raceJoining.timer);
  raceJoining = null;
  raceInvite = null;
  race.ids = ids;
  race.level = level;
  race.on = true;
  race.played++;
  for (const id of ids) race.racers.set(id, { pts: 0, total: first ? 0 : (race.racers.get(id)?.total ?? 0), state: 'playing' });
  raceBefore = first ? 0 : (race.racers.get(link.self.id)?.total ?? 0);
  game.load(level);
  sentSig = '';
  lastPhase = 'aim';
  card.hidden = true;
  raceCardOn = false;
  hint(`${LEVELS[level].name}. Go!${stream ? '' : ' Drag the orb, or turn the camera on.'}`, 3000);
  renderRaceButtons();
  sendScore();
}

function goLevel(level: number, first: boolean): void {
  if (!race || !link || !isRaceHost()) return;
  link.send({ t: 'go', level, ids: race.ids, first });
  startLevel(level, race.ids, first);
}

function myRacer(s: SlingState): Racer {
  return {
    pts: s.score,
    total: raceBefore + s.score,
    state: s.phase === 'won' || s.phase === 'done' ? 'cleared' : s.phase === 'lost' ? 'out' : 'playing',
  };
}

function sendScore(): void {
  if (!race?.on || !link) return;
  const r = myRacer(game.state());
  race.racers.set(link.self.id, r);
  const sig = `${race.level},${r.total},${r.state}`;
  if (sig !== sentSig) {
    sentSig = sig;
    link.send({ t: 'score', level: race.level, pts: r.pts, total: r.total, state: r.state });
  }
  renderBoard();
  checkAllDone();
}

function checkAllDone(): void {
  if (!race?.on) return;
  const r = race;
  if (!r.ids.every((id) => (r.racers.get(id)?.state ?? 'playing') !== 'playing')) return;
  r.on = false;
  // Every tower counts, with each person: who took more points on it.
  const mine = link && r.ids.includes(link.self.id) ? r.racers.get(link.self.id) : undefined;
  if (link && mine) for (const id of r.ids) if (id !== link.self.id) record('play.html', id, nameOf(id), Math.sign(mine.pts - (r.racers.get(id)?.pts ?? 0)) as 1 | -1 | 0);
  const ranked = [...r.ids].sort((a, b) => (r.racers.get(b)?.total ?? 0) - (r.racers.get(a)?.total ?? 0));
  const lead = nameOf(ranked[0]);
  const last = r.level >= LEVELS.length - 1;
  const you = lead === 'You';
  const total = (id: string) => r.racers.get(id)?.total ?? 0;
  const tie = ranked.length > 1 && total(ranked[0]) === total(ranked[1]);
  const text = tie
    ? last
      ? 'A tie!'
      : 'All square.'
    : last
      ? you
        ? 'You win the race!'
        : `${lead} wins the race!`
      : you
        ? 'You lead.'
        : `${lead} leads.`;
  raceCard(last ? 'Race over' : `${LEVELS[r.level].name} done`, isRaceHost() ? text : `${text} ${nameOf(r.host)} starts the next one.`);
}

/** The race side of a game change: scores go out, and the card says to wait for the others. */
function raceChange(s: SlingState): void {
  const was = lastPhase;
  lastPhase = s.phase;
  if (!race?.on) return;
  const ended = s.phase !== was && (s.phase === 'won' || s.phase === 'done' || s.phase === 'lost');
  if (ended && s.phase !== 'lost') keep(s);
  sendScore();
  if (ended && race?.on) raceCard(s.phase === 'lost' ? 'Out of orbs' : 'Tower down', `${comma(s.score)} points. Waiting for the others…`);
}

function dropRacer(id: string): void {
  if (!race) return;
  if (id === race.host) {
    race = null;
    renderBoard();
    endRaceCard(`${nameOf(id)} left`, 'The race is over.');
    return;
  }
  race.ids = race.ids.filter((x) => x !== id);
  race.racers.delete(id);
  if (isRaceHost() && link) link.send({ t: 'racers', ids: race.ids, level: race.level });
  if (!race.on && raceCardOn && race.played === 0) gatherCard();
  else renderRaceButtons();
  checkAllDone();
}

function onRace(raw: unknown, from: string): void {
  const m = raw as { t?: unknown; [k: string]: unknown };
  if (!m || typeof m !== 'object' || !link) return;
  const me = link.self.id;
  if (m.t === 'invite') {
    if (!isLevel(m.level) || race) return;
    raceInvite = { from, level: m.level };
    renderRaceButtons();
  } else if (m.t === 'join') {
    if (!race || !isRaceHost() || race.ids.includes(from)) return;
    race.ids.push(from);
    race.racers.set(from, { pts: 0, total: 0, state: 'playing' });
    link.send({ t: 'racers', ids: race.ids, level: race.level });
    // Joining mid-level: start the same tower now.
    if (race.on) link.send({ t: 'go', level: race.level, ids: race.ids, first: true }, from);
    else if (race.played === 0) gatherCard();
    renderBoard();
  } else if (m.t === 'racers') {
    if (!isIds(m.ids) || !isLevel(m.level)) return;
    if (!race && raceJoining?.from === from && m.ids.includes(me)) {
      clearTimeout(raceJoining.timer);
      raceJoining = null;
      race = { host: from, ids: m.ids, level: m.level, on: false, played: 0, racers: new Map() };
    }
    if (!race || race.host !== from) return;
    race.ids = m.ids;
    for (const id of m.ids) if (!race.racers.has(id)) race.racers.set(id, { pts: 0, total: 0, state: 'playing' });
    if (!race.on && race.played === 0) gatherCard();
    else renderBoard();
  } else if (m.t === 'go') {
    if (!isLevel(m.level) || !isIds(m.ids) || !m.ids.includes(me)) return;
    if (race && race.host !== from) return;
    if (!race) {
      if (raceJoining?.from !== from) return;
      race = { host: from, ids: m.ids, level: m.level, on: false, played: 0, racers: new Map() };
    }
    startLevel(m.level, m.ids, m.first === true);
  } else if (m.t === 'score') {
    if (!race || !race.ids.includes(from) || m.level !== race.level) return;
    const st = m.state;
    if ((st !== 'playing' && st !== 'cleared' && st !== 'out') || !Number.isFinite(m.pts) || !Number.isFinite(m.total)) return;
    race.racers.set(from, { pts: m.pts as number, total: m.total as number, state: st });
    renderBoard();
    checkAllDone();
  } else if (m.t === 'leave') {
    if (raceInvite?.from === from) raceInvite = null;
    if (raceJoining?.from === from) {
      clearTimeout(raceJoining.timer);
      raceJoining = null;
      endRaceCard('Pinch Shot', `${nameOf(from)} stopped the race.`);
    }
    if (race?.ids.includes(from)) dropRacer(from);
    renderRaceButtons();
  } else if (m.t === 'hi') {
    if (race && isRaceHost() && race.played === 0) link.send({ t: 'invite', level: race.level }, from);
  }
}

function onRaceMates(): void {
  if (!link) return;
  const here = new Set(link.mates.map((x) => x.id));
  if (raceInvite && !here.has(raceInvite.from)) raceInvite = null;
  if (race) for (const id of [...race.ids]) if (id !== link.self.id && !here.has(id)) dropRacer(id);
  renderRaceButtons();
}

$('race-btn').addEventListener('click', hostRace);
$('race-join').addEventListener('click', () => raceInvite && joinRace(raceInvite.from));
$('race-start').addEventListener('click', () => {
  if (!race) return;
  if (race.played === 0) goLevel(race.level, true);
  else if (race.level >= LEVELS.length - 1) goLevel(0, true);
  else goLevel(race.level + 1, false);
});
$('race-cancel').addEventListener('click', () => {
  leaveRace();
  endRaceCard('Pinch Shot', 'You left the race.');
});
addEventListener('pagehide', () => leaveRace());

void connect('play.html').then((l) => {
  link = l;
  if (!l) return;
  l.onMessage(onRace);
  l.onMates(onRaceMates);
  l.send({ t: 'hi' });
  const d = l.invite?.d as { t?: unknown } | undefined;
  if (l.invite && d?.t === 'invite') joinRace(l.invite.from);
  renderRaceButtons();
});
