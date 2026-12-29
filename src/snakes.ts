// Snakes and Ladders: the board on the page. The rules are in snakes-engine.ts, everything around it in duel.ts.
import { $, clink, knock } from './gamekit';
import { Duel } from './duel';
import { backdrop } from './gamescene';
import { LADDERS, SNAKES, Snakes, spot, type Roll } from './snakes-engine';

backdrop('jungle');
let game = new Snakes(1);
const board = $('board');
const die = $<HTMLButtonElement>('die');

// ---------- The board, one picture ----------
const TINTS = ['#f6e7c1', '#bfe0b4', '#f3c99a', '#a9d8d6'];
const middle = (n: number): [number, number] => {
  const { x, y } = spot(n);
  return [x * 10 + 5, y * 10 + 5];
};
let art = '';
for (let n = 1; n <= 100; n++) {
  const { x, y } = spot(n);
  art += `<rect x="${x * 10}" y="${y * 10}" width="10" height="10" fill="${n === 100 ? '#ffd15c' : TINTS[(x + y * 3) % 4]}"/><text x="${x * 10 + 0.9}" y="${y * 10 + 2.7}">${n}</text>`;
}
art += '<path d="M0 0h100v100h-100z" fill="none" stroke="#4a2f1b" stroke-width=".7"/>';
for (let i = 1; i < 10; i++) art += `<path d="M${i * 10} 0v100M0 ${i * 10}h100" stroke="#4a2f1b" stroke-opacity=".18" stroke-width=".25"/>`;
for (const [a, b] of Object.entries(LADDERS)) {
  const [x1, y1] = middle(Number(a));
  const [x2, y2] = middle(b);
  const l = Math.hypot(x2 - x1, y2 - y1);
  const nx = (-(y2 - y1) / l) * 1.7;
  const ny = ((x2 - x1) / l) * 1.7;
  let rungs = '';
  const count = Math.round(l / 3.6);
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    rungs += `M${x + nx} ${y + ny}L${x - nx} ${y - ny}`;
  }
  const rails = `M${x1 + nx} ${y1 + ny}L${x2 + nx} ${y2 + ny}M${x1 - nx} ${y1 - ny}L${x2 - nx} ${y2 - ny}`;
  art += `<g fill="none" stroke-linecap="round"><path d="${rails}${rungs}" stroke="#3c2110" stroke-opacity=".35" stroke-width="1.5" transform="translate(.5 .7)"/><path d="${rungs}" stroke="#d99a4e" stroke-width=".9"/><path d="${rails}" stroke="#9a5b26" stroke-width="1.2"/></g>`;
}
const SKINS = [['#d9483b', '#ffb18a'], ['#7b4fc9', '#d9bfff'], ['#1f8f6a', '#b5f0b9'], ['#d17a12', '#ffe08a']];
Object.entries(SNAKES).forEach(([a, b], k) => {
  const [x1, y1] = middle(Number(a));
  const [x2, y2] = middle(b);
  const l = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / l;
  const uy = (y2 - y1) / l;
  // A wavy body from head to tail, thinner towards the tail
  const at = (t: number): [number, number] => {
    const wave = Math.sin(t * Math.PI * (l > 40 ? 5 : 3)) * 2.6 * Math.min(1, t * 5) * (1 - t * 0.35);
    return [x1 + ux * l * t - uy * wave, y1 + uy * l * t + ux * wave];
  };
  const left: string[] = [];
  const right: string[] = [];
  let marks = '';
  const steps = Math.round(l * 1.4);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = at(t);
    const [px, py] = at(Math.min(1, t + 0.01));
    const [qx, qy] = at(Math.max(0, t - 0.01));
    const d = Math.hypot(px - qx, py - qy) || 1;
    const wide = 1.25 * (1 - t) ** 0.55 + 0.08;
    const ox = (-(py - qy) / d) * wide;
    const oy = ((px - qx) / d) * wide;
    left.push(`${(x + ox).toFixed(2)} ${(y + oy).toFixed(2)}`);
    right.unshift(`${(x - ox).toFixed(2)} ${(y - oy).toFixed(2)}`);
    if (i % 5 === 3 && t < 0.86) marks += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(wide * 0.45).toFixed(2)}"/>`;
  }
  const [skin, spots] = SKINS[k % SKINS.length];
  const body = `M${[...left, ...right].join('L')}z`;
  const turn = (Math.atan2(-uy, -ux) * 180) / Math.PI;
  art += `<path d="${body}" fill="#2a1408" fill-opacity=".32" transform="translate(.5 .8)"/><path d="${body}" fill="${skin}" stroke="rgba(30,10,5,.55)" stroke-width=".25"/><g fill="${spots}" fill-opacity=".85">${marks}</g><g transform="translate(${x1} ${y1}) rotate(${turn})"><path d="M2 0h2.1l.8-.6M4.1 0l.8.6" stroke="#c9182b" stroke-width=".3" fill="none"/><ellipse rx="2.5" ry="1.9" fill="${skin}" stroke="rgba(30,10,5,.55)" stroke-width=".25"/><g fill="#fff"><circle cx=".9" cy="-.9" r=".62"/><circle cx=".9" cy=".9" r=".62"/></g><circle cx="1.1" cy="-.9" r=".3"/><circle cx="1.1" cy=".9" r=".3"/></g>`;
});
board.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${art}</svg>`;
const pieces = [0, 1].map((i) => {
  const p = document.createElement('i');
  p.className = `piece coin p${i}`;
  board.append(p);
  return p;
});

// ---------- Moving ----------
/** Where each person's coin is shown. Moves wait for each other, so a quick reply never jumps ahead. */
let shown: [number, number] = [0, 0];
let ready = 0;
let life = 0;
function put(person: 0 | 1, square: number, ms: number): void {
  shown[person] = square;
  const { x, y } = spot(square);
  const both = shown[0] === shown[1] && square > 0;
  for (const i of [0, 1] as const) pieces[i].style.setProperty('--side', both ? (i ? '1' : '-1') : '0');
  const p = pieces[person].style;
  p.setProperty('--ms', `${ms}ms`);
  p.setProperty('--x', String(square ? x : person ? 1.1 : -0.1));
  p.setProperty('--y', String(square ? y : 10.05));
}
function face(n: number): void {
  die.dataset.n = String(n);
}
/** Shows a roll: the die shakes, the coin walks, then a ladder or a snake takes it. */
function walk(r: Roll, person: 0 | 1): number {
  const mine = life;
  const now = performance.now();
  let t = Math.max(0, ready - now);
  const later = (ms: number, fn: () => void) => window.setTimeout(() => mine === life && fn(), ms);
  later(t, () => {
    die.classList.add('shake');
    for (let i = 0; i < 4; i++) later(i * 95, () => (knock(0.3, 700 + i * 160, 0.04), face(1 + ((r.die + i * 2 + 1) % 6))));
  });
  t += 420;
  later(t, () => {
    die.classList.remove('shake');
    face(r.die);
    knock(0.5, 480, 0.08);
  });
  t += 260;
  for (let n = r.from + 1; n <= r.landed; n++) {
    later(t, () => (put(person, n, 140), knock(0.28, 1500, 0.04)));
    t += 165;
  }
  if (r.to !== r.landed) {
    t += 120;
    const up = r.to > r.landed;
    later(t, () => {
      put(person, r.to, 620);
      if (up) for (let i = 0; i < 5; i++) later(i * 100, () => clink(0.28, 1 + i * 0.08));
      else for (let i = 0; i < 6; i++) later(i * 90, () => knock(0.3 - i * 0.03, 900 - i * 110, 0.09));
    });
    t += 660;
  }
  ready = now + t;
  return t + 120;
}
let said = '';
const duel: Duel<number> = new Duel<number>({
  page: 'snakes.html',
  title: 'Snakes and Ladders',
  how: 'Roll the die. Ladders take you up, snakes take you down. A six rolls again. Land on 100 exactly to win.',
  setup(seed) {
    game = new Snakes(seed);
    life++;
    ready = 0;
    said = '';
    shown = [0, 0];
    die.classList.remove('shake');
    put(0, 0, 0);
    put(1, 0, 0);
    face(6);
  },
  turn: () => game.turn,
  over: () => game.over,
  winner: () => game.winner,
  legal: (m): m is number => game.legal(m),
  play(_, quick) {
    const r = game.play();
    const person = duel.person(r.seat);
    said = r.again ? 'A six, so again.' : r.landed === r.from ? 'Too many to land on 100.' : r.to > r.landed ? `Up the ladder to ${r.to}.` : r.to < r.landed ? `Down the snake to ${r.to}.` : '';
    if (!quick) return walk(r, person);
    put(person, r.to, 0);
    face(r.die);
    return 0;
  },
  think: () => 0,
  points: () => game.at,
  news: () => (performance.now() < ready ? '' : said),
  draw() {
    die.disabled = !duel.myTurn();
    die.setAttribute('aria-label', die.disabled ? `The die shows ${die.dataset.n}` : 'Roll the die');
  },
});
die.addEventListener('click', () => duel.mine(0));
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || !$('card').hidden || (e.target as HTMLElement).closest('button')) return;
  e.preventDefault();
  duel.mine(0);
});
duel.open();
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => duel.on && { at: [...game.at], turn: game.turn, over: game.over, rolls: game.rolls, shown: [...shown], mode: duel.mode, seat: duel.table.mySeat, names: duel.names, mine: duel.myTurn() },
  room: () => duel.table.linked,
};
