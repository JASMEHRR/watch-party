// Pinch Shot: a slingshot game played with your hand on the camera. Pinch your thumb and first finger to grab the
// band, pull back, let go to launch. Knock the glowing cores off their towers. Physics by matter-js (MIT).
// The game knows nothing about cameras: it is handed hand points (0 to 1 across the picture) or a mouse.
import Matter from 'matter-js';
// With its .ts ending so tests/sling-levels.mjs can run this file directly in Node.
import { Glide, OneEuro } from './handfilter.ts';

const { Engine, Bodies, Body, Composite, Events } = Matter;

/** The world is always this size; the canvas scales it to fit. */
export const WORLD_W = 1600;
export const WORLD_H = 900;
export const GROUND_Y = 840;
const ANCHOR = { x: 290, y: 600 };
const MAX_PULL = 170;
/** Launch speed per unit of pull (world units per physics step). */
const POWER = 0.13;
const ORB_R = 22;
const STEP_MS = 1000 / 60;
/** Thumb-to-finger gap (as a share of the hand's size) that counts as a pinch, and the gap that lets go. */
const PINCH_ON = 0.33;
const PINCH_OFF = 0.5;
/** Pull follows the hand this much more than the hand moves, so a small pull is enough. */
const PULL_GAIN = 2.2;

type Kind = 'wood' | 'glass' | 'stone' | 'core';
interface Piece {
  body: Matter.Body;
  kind: Kind;
  hp: number;
  w: number;
  h: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}
interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
  size: number;
}

const HP: Record<Kind, number> = { wood: 60, glass: 22, stone: 150, core: 18 };
const DENSITY: Record<Kind, number> = { wood: 0.0016, glass: 0.0011, stone: 0.004, core: 0.0012 };
const POINTS: Record<Kind, number> = { wood: 100, glass: 50, stone: 200, core: 1000 };
/** Everything one orb breaks is a chain: from the 3rd piece it counts double, from the 6th three times, from the 10th four. */
const chainOf = (n: number): number => (n >= 10 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : 1);
const ORB_LEFT = 2000;
/** After the last core goes, what is still falling may land and count before the tower is done. */
const SETTLE_MS = 1100;
const COLORS: Record<Kind, string> = { wood: '#b8794a', glass: '#8fd8ff', stone: '#8c8f99', core: '#ff5fa8' };

type Block = [Kind, number, number, number, number];
interface Level {
  name: string;
  shots: number;
  /** Points for two and for three stars. Clearing it is always one. */
  stars: [number, number];
  /** [kind, centre x, bottom y measured up from the ground, width, height]; cores use width as the diameter. */
  blocks: Block[];
}

/** Eight towers, each harder than the last. Every one is checked winnable by tests/sling-levels.mjs. */
export const LEVELS: Level[] = [
  {
    name: 'The Stack',
    shots: 4,
    stars: [7500, 11500],
    blocks: [
      ['wood', 1100, 0, 30, 140],
      ['wood', 1220, 0, 30, 140],
      ['wood', 1160, 140, 180, 24],
      ['core', 1160, 0, 44, 44],
      ['glass', 1130, 164, 26, 90],
      ['glass', 1190, 164, 26, 90],
      ['wood', 1160, 254, 120, 22],
      ['core', 1160, 276, 40, 40],
    ],
  },
  {
    name: 'The Bridge',
    shots: 4,
    stars: [12000, 15000],
    blocks: [
      ['stone', 1000, 0, 40, 170],
      ['stone', 1320, 0, 40, 170],
      ['wood', 1160, 170, 400, 26],
      ['core', 1100, 196, 42, 42],
      ['core', 1220, 196, 42, 42],
      ['glass', 1060, 196, 24, 110],
      ['glass', 1260, 196, 24, 110],
      ['wood', 1160, 306, 260, 22],
      ['glass', 1160, 0, 30, 110],
      ['core', 1160, 110, 40, 40],
    ],
  },
  {
    name: 'The Pyramid',
    shots: 4,
    stars: [12000, 16000],
    blocks: [
      ['stone', 1100, 0, 40, 100],
      ['stone', 1340, 0, 40, 100],
      ['core', 1220, 0, 46, 46],
      ['wood', 1220, 100, 300, 24],
      ['wood', 1150, 124, 28, 90],
      ['wood', 1290, 124, 28, 90],
      ['core', 1220, 124, 42, 42],
      ['stone', 1220, 214, 200, 24],
      ['glass', 1180, 238, 22, 70],
      ['glass', 1260, 238, 22, 70],
      ['wood', 1220, 308, 140, 20],
      ['core', 1220, 328, 38, 38],
      ['core', 1010, 0, 40, 40],
    ],
  },
  {
    name: 'The Keep',
    shots: 5,
    stars: [14000, 21000],
    blocks: [
      ['stone', 960, 0, 44, 200],
      ['stone', 1400, 0, 44, 200],
      ['wood', 1080, 0, 28, 120],
      ['wood', 1280, 0, 28, 120],
      ['core', 1180, 0, 46, 46],
      ['wood', 1180, 120, 260, 24],
      ['glass', 1120, 144, 24, 80],
      ['glass', 1240, 144, 24, 80],
      ['core', 1180, 144, 40, 40],
      ['stone', 1180, 224, 520, 28],
      ['wood', 1040, 252, 26, 100],
      ['wood', 1320, 252, 26, 100],
      ['glass', 1180, 252, 30, 100],
      ['wood', 1180, 352, 340, 22],
      ['core', 1100, 374, 40, 40],
      ['core', 1260, 374, 40, 40],
    ],
  },
  {
    name: 'The Bunker',
    shots: 4,
    stars: [10000, 14000],
    blocks: [
      ['stone', 1000, 0, 40, 130],
      ['stone', 1360, 0, 40, 130],
      ['glass', 1180, 0, 24, 130],
      ['core', 1090, 0, 44, 44],
      ['core', 1270, 0, 44, 44],
      ['stone', 1180, 130, 420, 30],
      ['wood', 1060, 160, 26, 90],
      ['wood', 1300, 160, 26, 90],
      ['core', 1180, 160, 42, 42],
      ['wood', 1180, 250, 300, 22],
    ],
  },
  {
    name: 'Stilts',
    shots: 2,
    stars: [9000, 11500],
    blocks: [
      ['wood', 1080, 0, 24, 300],
      ['wood', 1300, 0, 24, 300],
      ['glass', 1190, 0, 22, 300],
      ['stone', 1190, 300, 300, 26],
      ['core', 1120, 326, 42, 42],
      ['core', 1260, 326, 42, 42],
      ['glass', 1190, 326, 24, 70],
      ['wood', 1190, 396, 200, 20],
      ['core', 1190, 416, 40, 40],
    ],
  },
  {
    name: 'The Wall',
    shots: 6,
    stars: [7000, 10000],
    blocks: [
      ['wood', 880, 0, 34, 180],
      ['glass', 925, 0, 26, 120],
      ['wood', 1120, 0, 30, 120],
      ['wood', 1260, 0, 30, 120],
      ['core', 1190, 0, 44, 44],
      ['wood', 1190, 120, 190, 22],
      ['core', 1190, 142, 40, 40],
      ['stone', 1370, 0, 30, 90],
      ['core', 1420, 0, 42, 42],
    ],
  },
  {
    name: 'The Citadel',
    shots: 5,
    stars: [11000, 17000],
    blocks: [
      ['stone', 950, 0, 36, 160],
      ['stone', 1070, 0, 36, 160],
      ['core', 1010, 0, 42, 42],
      ['wood', 1010, 160, 170, 24],
      ['core', 1010, 184, 40, 40],
      ['glass', 1225, 0, 24, 140],
      ['wood', 1225, 140, 90, 20],
      ['core', 1225, 160, 38, 38],
      ['wood', 1380, 0, 30, 220],
      ['wood', 1500, 0, 30, 220],
      ['core', 1440, 0, 44, 44],
      ['stone', 1440, 220, 170, 26],
      ['core', 1440, 246, 40, 40],
    ],
  },
];

export interface Parts {
  cores: number;
  blocks: number;
  /** The extra from chains. */
  chain: number;
  orbs: number;
}
export interface SlingState {
  level: number;
  levelName: string;
  /** This tower's points, from zero. */
  score: number;
  /** Where they came from. */
  parts: Parts;
  /** 0 until it is cleared, then 1 to 3. */
  stars: number;
  shotsLeft: number;
  coresLeft: number;
  phase: 'aim' | 'pulling' | 'flying' | 'won' | 'lost' | 'done';
  pinched: boolean;
  orb: { x: number; y: number } | null;
  launches: number;
}

type Pt = { x: number; y: number };

/** Small made-up sounds (Web Audio): band creak, launch whoosh, hits, glass, core pop. No tones that ring. */
class SlingSound {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  on = true;

  private ready(): AudioContext | null {
    if (!this.on) return null;
    try {
      this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      if (!this.noise) {
        this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return this.ctx;
    } catch {
      this.on = false;
      return null;
    }
  }

  /** A burst of filtered noise: the building block of every sound here. */
  private burst(type: BiquadFilterType, from: number, to: number, dur: number, level: number, q = 1): void {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  creak(pull: number): void {
    this.burst('bandpass', 300 + pull * 4, 500 + pull * 5, 0.06, 0.04, 6);
  }
  launch(power: number): void {
    this.burst('bandpass', 400, 2600, 0.35, 0.12 + power * 0.18, 1.2);
  }
  hit(speed: number): void {
    this.burst('lowpass', 900, 120, 0.18, Math.min(0.5, 0.05 + speed * 0.03), 0.7);
  }
  glass(): void {
    this.burst('highpass', 3000, 7000, 0.25, 0.22, 0.8);
  }
  core(): void {
    this.burst('bandpass', 1800, 200, 0.4, 0.35, 1.5);
    this.burst('lowpass', 300, 60, 0.3, 0.4, 0.7);
  }
  clear(): void {
    this.burst('bandpass', 300, 4000, 0.9, 0.2, 0.8);
  }
}

export class PinchShot {
  private readonly engine = Engine.create({ gravity: { x: 0, y: 1, scale: 0.001 } });
  private pieces: Piece[] = [];
  private orb: Matter.Body | null = null;
  private bits: Bit[] = [];
  private popups: Popup[] = [];
  private level = 0;
  private score = 0;
  private parts: Parts = { cores: 0, blocks: 0, chain: 0, orbs: 0 };
  /** This orb: pieces broken, cores among them, and points. */
  private shot = { pieces: 0, cores: 0, points: 0, shown: 0 };
  private clearedAt = 0;
  private shotsLeft = 0;
  private phase: SlingState['phase'] = 'aim';
  private pull: Pt = { x: 0, y: 0 };
  private grabStart: Pt | null = null;
  private pinched = false;
  private hand: Pt[] | null = null;
  private handPoint: Pt | null = null;
  /** The filtered hand (world units); handPoint glides toward it every drawn frame. */
  private handTarget: Pt | null = null;
  private readonly euro = new OneEuro();
  private readonly glide = new Glide();
  private glideAt = 0;
  /** Where the pinch really was on the last pinched reading (unfiltered), for the shot itself. */
  private rawPinch: Pt | null = null;
  private flyingSince = 0;
  private quietUntil = 0;
  private settleUntil = 0;
  private acc = 0;
  private last = 0;
  private launches = 0;
  private lastCreak = 0;
  private readonly sound = new SlingSound();
  /** The game's clock; the level checker swaps in a fast one. */
  clock: () => number = () => performance.now();
  /** Maps a hand point (0 to 1 across the camera picture) to the world; set by whoever shows the camera. */
  toWorld: (p: Pt) => Pt = (p) => ({ x: (1 - p.x) * WORLD_W, y: p.y * WORLD_H });
  onChange: ((s: SlingState) => void) | null = null;

  constructor(level = 0) {
    Events.on(this.engine, 'collisionStart', (e) => this.collide(e.pairs));
    this.load(level);
  }

  get soundOn(): boolean {
    return this.sound.on;
  }
  set soundOn(v: boolean) {
    this.sound.on = v;
  }

  state(): SlingState {
    return {
      level: this.level,
      levelName: LEVELS[this.level].name,
      score: this.score,
      parts: { ...this.parts },
      stars: this.phase === 'won' || this.phase === 'done' ? 1 + LEVELS[this.level].stars.filter((n) => this.score >= n).length : 0,
      shotsLeft: this.shotsLeft,
      coresLeft: this.pieces.filter((p) => p.kind === 'core').length,
      phase: this.phase,
      pinched: this.pinched,
      orb: this.orb ? { x: this.orb.position.x, y: this.orb.position.y } : null,
      launches: this.launches,
    };
  }

  /** Where every piece is now (for the level checker). */
  layout(): Array<{ kind: Kind; x: number; y: number }> {
    return this.pieces.map((p) => ({ kind: p.kind, x: p.body.position.x, y: p.body.position.y }));
  }

  load(level: number): void {
    this.level = Math.max(0, Math.min(LEVELS.length - 1, level));
    Composite.clear(this.engine.world, false);
    this.pieces = [];
    this.bits = [];
    this.popups = [];
    this.orb = null;
    const ground = Bodies.rectangle(WORLD_W / 2, GROUND_Y + 60, WORLD_W * 3, 120, { isStatic: true, label: 'ground', friction: 0.9 });
    Composite.add(this.engine.world, ground);
    for (const [kind, x, bottom, w, h] of LEVELS[this.level].blocks) {
      const y = GROUND_Y - bottom - h / 2;
      const body =
        kind === 'core'
          ? Bodies.circle(x, y, w / 2, { density: DENSITY.core, friction: 0.6, restitution: 0.2 })
          : Bodies.rectangle(x, y, w, h, { density: DENSITY[kind], friction: 0.8, restitution: 0.05 });
      this.pieces.push({ body, kind, hp: HP[kind], w, h });
      Composite.add(this.engine.world, body);
    }
    this.score = 0;
    this.parts = { cores: 0, blocks: 0, chain: 0, orbs: 0 };
    this.shot = { pieces: 0, cores: 0, points: 0, shown: 0 };
    this.clearedAt = 0;
    this.shotsLeft = LEVELS[this.level].shots;
    this.phase = 'aim';
    this.settleUntil = this.clock() + 1200;
    this.loadOrb();
    this.changed();
  }

  restart(): void {
    this.load(this.level);
  }

  next(): void {
    if (this.level < LEVELS.length - 1) this.load(this.level + 1);
  }

  /** Hand points from the camera (each hand: 21 points, 0 to 1). The first hand drives the band. */
  hands(list: ReadonlyArray<ReadonlyArray<Pt>>, now = performance.now()): void {
    const h = list[0];
    if (!h || h.length < 21) {
      this.hand = null;
      this.handPoint = null;
      this.handTarget = null;
      this.euro.reset();
      this.glide.reset();
      if (this.pinched) this.release(now);
      return;
    }
    this.hand = h.map((p) => this.toWorld(p));
    const size = Math.hypot(h[0].x - h[9].x, h[0].y - h[9].y) || 0.1;
    const gap = Math.hypot(h[4].x - h[8].x, h[4].y - h[8].y) / size;
    // Steadied (handfilter.ts): still while the hand is still, quick when it moves fast.
    const raw = { x: (h[4].x + h[8].x) / 2, y: (h[4].y + h[8].y) / 2 };
    const mid = this.toWorld(this.euro.filter(raw, now));
    this.handTarget = mid;
    this.handPoint ??= mid;
    if (!this.pinched && gap < PINCH_ON) {
      // Grab where the hand is now, so the band does not jump by what the glide had not caught up yet.
      this.glide.reset();
      this.handPoint = this.glide.step(mid, 0);
      this.press(mid, now);
    }
    else if (this.pinched && gap > PINCH_OFF) {
      // The shot goes by where the hand really was, not where the smoothed band had got to.
      if (this.rawPinch) this.drag(this.rawPinch);
      this.release(now);
    } else if (this.pinched) this.drag(this.handPoint);
    this.rawPinch = this.pinched ? this.toWorld(raw) : null;
  }

  /** Mouse or touch: down, move, up, in world units. */
  pointer(kind: 'down' | 'move' | 'up', p: Pt, now = performance.now()): void {
    if (kind === 'down') this.press(p, now);
    else if (kind === 'move' && this.pinched) this.drag(p);
    else if (kind === 'up' && this.pinched) this.release(now);
  }

  private press(p: Pt, now: number): void {
    this.pinched = true;
    if (this.phase !== 'aim' || !this.orb || now < this.quietUntil || this.clearedAt) return;
    this.grabStart = p;
    this.pull = { x: 0, y: 0 };
    this.phase = 'pulling';
    this.changed();
  }

  private drag(p: Pt): void {
    if (this.phase !== 'pulling' || !this.grabStart || !this.orb) return;
    let dx = (p.x - this.grabStart.x) * PULL_GAIN;
    let dy = (p.y - this.grabStart.y) * PULL_GAIN;
    const len = Math.hypot(dx, dy);
    if (len > MAX_PULL) {
      dx *= MAX_PULL / len;
      dy *= MAX_PULL / len;
    }
    const now = this.clock();
    if (Math.abs(len - Math.hypot(this.pull.x, this.pull.y)) > 12 && now - this.lastCreak > 70) {
      this.lastCreak = now;
      this.sound.creak(Math.min(len, MAX_PULL));
    }
    this.pull = { x: dx, y: dy };
    Body.setPosition(this.orb, { x: ANCHOR.x + dx, y: ANCHOR.y + dy });
    Body.setVelocity(this.orb, { x: 0, y: 0 });
  }

  private release(now: number): void {
    this.pinched = false;
    if (this.phase !== 'pulling' || !this.orb) return;
    const len = Math.hypot(this.pull.x, this.pull.y);
    this.grabStart = null;
    if (len < 25) {
      // Too small a pull: put the orb back instead of dribbling it out.
      Body.setPosition(this.orb, ANCHOR);
      this.phase = 'aim';
      this.changed();
      return;
    }
    Body.setStatic(this.orb, false);
    Body.setVelocity(this.orb, { x: -this.pull.x * POWER, y: -this.pull.y * POWER });
    this.sound.launch(len / MAX_PULL);
    this.shotsLeft--;
    this.shot = { pieces: 0, cores: 0, points: 0, shown: 0 };
    this.launches++;
    this.phase = 'flying';
    this.flyingSince = now;
    this.quietUntil = now + 400;
    this.changed();
  }

  private loadOrb(): void {
    if (this.orb) Composite.remove(this.engine.world, this.orb);
    this.orb = null;
    if (this.shotsLeft <= 0) return;
    // Made free first and pinned after: a body created already pinned has no mass to return to when let go.
    this.orb = Bodies.circle(ANCHOR.x, ANCHOR.y, ORB_R, { density: 0.005, restitution: 0.35, friction: 0.5, frictionAir: 0.004, label: 'orb' });
    Body.setStatic(this.orb, true);
    Composite.add(this.engine.world, this.orb);
  }

  private collide(pairs: Matter.Pair[]): void {
    if (this.clock() < this.settleUntil) return;
    for (const pair of pairs) {
      const a = pair.bodyA;
      const b = pair.bodyB;
      const speed = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y);
      if (speed < 2.2) continue;
      const orbHit = a === this.orb || b === this.orb;
      if (orbHit) this.sound.hit(speed);
      for (const body of [a, b]) {
        const piece = this.pieces.find((p) => p.body === body);
        if (!piece) continue;
        const other = body === a ? b : a;
        const weight = other.isStatic ? 1.2 : Math.min(3, other.mass / Math.max(0.5, body.mass) + 0.4);
        piece.hp -= speed * speed * 0.9 * weight * (other === this.orb ? 1.6 : 1);
        if (piece.hp <= 0) this.breakPiece(piece);
      }
    }
  }

  private count(kind: Kind, x: number, y: number): void {
    const s = this.shot;
    const base = POINTS[kind];
    const times = chainOf(++s.pieces);
    let extra = base * (times - 1);
    this.parts[kind === 'core' ? 'cores' : 'blocks'] += base;
    if (kind === 'core' && ++s.cores > 1) {
      // More cores with the same orb
      const bonus = (s.cores - 1) * 500;
      extra += bonus;
      this.popups.push({ x, y: y - 66, text: `${['Two', 'Three', 'Four', 'Five'][s.cores - 2] ?? 'All those'} cores, one orb! +${bonus}`, life: 1.7, color: '#ffd76a', size: 34 });
    }
    this.parts.chain += extra;
    this.score += base + extra;
    s.points += base + extra;
    this.popups.push({ x, y: y - 20, text: `+${base * times}`, life: kind === 'core' ? 1.3 : 0.9, color: kind === 'core' ? '#ff9fcd' : times > 1 ? '#ffd76a' : '#ffffff', size: (kind === 'core' ? 44 : 26) + times * 3 });
  }

  private breakPiece(piece: Piece): void {
    const i = this.pieces.indexOf(piece);
    if (i < 0) return;
    this.pieces.splice(i, 1);
    Composite.remove(this.engine.world, piece.body);
    const { x, y } = piece.body.position;
    // The tower is over once the card shows: what still topples then counts for nothing
    if (['aim', 'pulling', 'flying'].includes(this.phase)) this.count(piece.kind, x, y);
    const n = piece.kind === 'core' ? 34 : 14;
    for (let k = 0; k < n; k++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * (piece.kind === 'core' ? 9 : 5);
      this.bits.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 2, life: 1, color: COLORS[piece.kind], size: piece.kind === 'core' ? 4 : 6 });
    }
    if (piece.kind === 'core') this.sound.core();
    else if (piece.kind === 'glass') this.sound.glass();
    else this.sound.hit(6);
    this.changed();
  }

  /** Advance the world to `now` in fixed steps, then decide what happens next. */
  update(now = performance.now()): void {
    // Between camera readings, glide the hand (and the band it holds) so it moves at the drawing rate.
    if (this.handTarget) {
      this.handPoint = this.glide.step(this.handTarget, this.glideAt ? now - this.glideAt : 16);
      if (this.pinched && this.handPoint) this.drag(this.handPoint);
    }
    this.glideAt = now;
    if (!this.last) this.last = now;
    this.acc += Math.min(100, now - this.last);
    this.last = now;
    while (this.acc >= STEP_MS) {
      Engine.update(this.engine, STEP_MS);
      this.acc -= STEP_MS;
      this.tickBits();
    }
    // Anything knocked off the world or out of sight counts as broken.
    for (const p of [...this.pieces]) if (p.body.position.y > WORLD_H + 200 || p.body.position.x > WORLD_W + 300 || p.body.position.x < -300) this.breakPiece(p);
    if (this.phase === 'flying' && this.orb) {
      const o = this.orb;
      const out = o.position.x > WORLD_W + 100 || o.position.x < -100 || o.position.y > WORLD_H + 100;
      const resting = o.speed < 0.25 && now - this.flyingSince > 1200;
      if (out || resting || now - this.flyingSince > 7000) this.endShot();
    }
    if (this.phase === 'aim' || this.phase === 'pulling' || this.phase === 'flying') {
      if (!this.pieces.some((p) => p.kind === 'core')) {
        this.clearedAt ||= now;
        if (now - this.clearedAt > SETTLE_MS) this.win();
      }
    }
  }

  private endShot(): void {
    if (!this.pieces.some((p) => p.kind === 'core')) return; // done in a moment (update)
    if (this.shotsLeft <= 0) {
      this.phase = 'lost';
      if (this.orb) Composite.remove(this.engine.world, this.orb);
      this.orb = null;
      this.changed();
      return;
    }
    this.loadOrb();
    this.phase = 'aim';
    this.changed();
  }

  private win(): void {
    const bonus = this.shotsLeft * ORB_LEFT;
    if (bonus) {
      this.score += bonus;
      this.parts.orbs = bonus;
    }
    this.shotsLeft = 0;
    this.phase = this.level === LEVELS.length - 1 ? 'done' : 'won';
    this.sound.clear();
    this.changed();
  }

  private tickBits(): void {
    for (const b of this.bits) {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.3;
      b.life -= 0.022;
    }
    this.bits = this.bits.filter((b) => b.life > 0);
    for (const p of this.popups) {
      p.y -= 0.8;
      p.life -= 0.016;
    }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  private changed(): void {
    this.onChange?.(this.state());
  }

  // ---------- Drawing ----------
  /** Draws the world; the caller has already scaled the context so one unit is one world unit. */
  draw(g: CanvasRenderingContext2D): void {
    // Everything stands on the ground with a soft shadow
    g.fillStyle = 'rgba(0,0,0,0.2)';
    for (const p of this.pieces) {
      const up = GROUND_Y - p.body.bounds.max.y;
      if (up > 160) continue;
      const wide = (p.body.bounds.max.x - p.body.bounds.min.x) * 0.62 * (1 + up / 300);
      g.globalAlpha = 1 - up / 170;
      g.beginPath();
      g.ellipse(p.body.position.x + 8, GROUND_Y + 5, wide, 7, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.beginPath();
    g.ellipse(ANCHOR.x + 10, GROUND_Y + 5, 58, 10, 0, 0, Math.PI * 2);
    g.fill();
    // Sling posts, back band, orb, front band.
    const orb = this.orb;
    const back = { x: ANCHOR.x + 16, y: ANCHOR.y - 6 };
    const front = { x: ANCHOR.x - 16, y: ANCHOR.y - 6 };
    g.lineCap = g.lineJoin = 'round';
    // A forked branch: dark edge, bark, a lit side, and rope where it splits
    const fork = (dx: number, color: string, wide: number) => {
      g.strokeStyle = color;
      g.lineWidth = wide;
      g.beginPath();
      g.moveTo(ANCHOR.x + dx, GROUND_Y + 6);
      g.quadraticCurveTo(ANCHOR.x + dx - 5, ANCHOR.y + 140, ANCHOR.x + dx, ANCHOR.y + 60);
      g.quadraticCurveTo(back.x + dx + 6, ANCHOR.y + 34, back.x + dx + 5, back.y);
      g.moveTo(ANCHOR.x + dx, ANCHOR.y + 60);
      g.quadraticCurveTo(front.x + dx - 6, ANCHOR.y + 34, front.x + dx - 5, front.y);
      g.stroke();
    };
    fork(0, '#2e1b0e', 24);
    fork(0, '#7a4f2c', 18);
    fork(-4, 'rgba(255,214,160,0.35)', 4);
    g.strokeStyle = '#d9bf8f';
    g.lineWidth = 5;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      g.moveTo(ANCHOR.x - 11, ANCHOR.y + 62 + i * 7);
      g.lineTo(ANCHOR.x + 11, ANCHOR.y + 59 + i * 7);
    }
    g.stroke();
    const loaded = orb && (this.phase === 'aim' || this.phase === 'pulling');
    if (loaded && orb) this.band(g, back, orb.position);
    if (this.phase === 'pulling') this.aimDots(g);
    for (const p of this.pieces) this.drawPiece(g, p);
    if (orb) {
      const { x, y } = orb.position;
      const glow = g.createRadialGradient(x, y, 2, x, y, ORB_R * 2.2);
      glow.addColorStop(0, 'rgba(255,214,120,0.9)');
      glow.addColorStop(1, 'rgba(255,170,60,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(x, y, ORB_R * 2.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffd27a';
      g.beginPath();
      g.arc(x, y, ORB_R, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.arc(x - 7, y - 7, 6, 0, Math.PI * 2);
      g.fill();
    }
    if (loaded && orb) this.band(g, front, orb.position);
    for (const b of this.bits) {
      g.globalAlpha = Math.max(0, b.life);
      g.fillStyle = b.color;
      g.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
    }
    g.globalAlpha = 1;
    g.textAlign = 'center';
    g.lineJoin = 'round';
    const words = (text: string, x: number, y: number, size: number, color: string) => {
      g.font = `800 ${size}px system-ui, sans-serif`;
      g.strokeStyle = 'rgba(10,14,28,0.75)';
      g.lineWidth = size / 5;
      g.strokeText(text, x, y);
      g.fillStyle = color;
      g.fillText(text, x, y);
    };
    for (const p of this.popups) {
      g.globalAlpha = Math.min(1, p.life * 1.6);
      words(p.text, Math.min(p.x, WORLD_W - 170), p.y, p.size, p.color);
    }
    g.globalAlpha = 1;
    // What this orb has earned so far, counting up, with its chain
    const s = this.shot;
    if (s.points && ['aim', 'pulling', 'flying'].includes(this.phase) && (this.phase === 'flying' || this.clearedAt)) {
      s.shown += Math.max(1, (s.points - s.shown) * 0.16);
      const times = chainOf(s.pieces);
      words(`${Math.round(Math.min(s.points, s.shown)).toLocaleString('en-IN')}${times > 1 ? `  \u00d7${times}` : ''}`, WORLD_W / 2, 190, 56 + times * 4, times > 1 ? '#ffd76a' : '#ffffff');
    }
    this.drawHand(g);
  }

  private band(g: CanvasRenderingContext2D, from: Pt, to: Pt): void {
    const stretch = Math.hypot(this.pull.x, this.pull.y) / MAX_PULL;
    g.strokeStyle = `rgb(${120 + stretch * 100}, 60, 40)`;
    g.lineWidth = 9 - stretch * 4;
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(to.x, to.y);
    g.stroke();
  }

  /** Where the orb will go if let go now: the same gravity and air the engine uses, step by step. */
  private aimDots(g: CanvasRenderingContext2D): void {
    if (!this.orb) return;
    let x = this.orb.position.x;
    let y = this.orb.position.y;
    let vx = -this.pull.x * POWER;
    let vy = -this.pull.y * POWER;
    const grav = 0.001 * STEP_MS * STEP_MS;
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 1; i <= 60; i++) {
      vy += grav;
      vx *= 1 - 0.004;
      vy *= 1 - 0.004;
      x += vx;
      y += vy;
      if (y > GROUND_Y) break;
      if (i % 4 === 0) {
        g.beginPath();
        g.arc(x, y, Math.max(2, 6 - i / 14), 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  private drawPiece(g: CanvasRenderingContext2D, p: Piece): void {
    const { x, y } = p.body.position;
    const hurt = 1 - Math.max(0, p.hp) / HP[p.kind];
    g.save();
    g.translate(x, y);
    g.rotate(p.body.angle);
    if (p.kind === 'core') {
      const r = p.w / 2;
      const pulse = 1 + Math.sin(performance.now() / 260 + x) * 0.08;
      const glow = g.createRadialGradient(0, 0, 2, 0, 0, r * 2.4 * pulse);
      glow.addColorStop(0, 'rgba(255,110,180,0.85)');
      glow.addColorStop(1, 'rgba(255,60,150,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(0, 0, r * 2.4 * pulse, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = COLORS.core;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(0, 0, r * 0.35, 0, Math.PI * 2);
      g.fill();
    } else {
      this.block(g, p);
      if (hurt > 0.35) {
        // Cracks once a piece is badly hit.
        g.strokeStyle = 'rgba(0,0,0,0.5)';
        g.beginPath();
        g.moveTo(-p.w * 0.3, -p.h * 0.4);
        g.lineTo(p.w * 0.1, 0);
        g.lineTo(-p.w * 0.2, p.h * 0.35);
        g.stroke();
      }
    }
    g.restore();
  }

  /** Wood with grain, rough stone, or glass with a shine. */
  private block(g: CanvasRenderingContext2D, p: Piece): void {
    const { w, h, kind } = p;
    const x = -w / 2;
    const y = -h / 2;
    const long = Math.max(w, h);
    const thin = Math.min(w, h);
    const flat = w >= h;
    const dice = (i: number) => {
      const v = Math.sin((p.body.id + 1) * 12.9 + i * 78.2) * 43758.5;
      return v - Math.floor(v);
    };
    const shade = g.createLinearGradient(x, y, flat ? x : x + w, flat ? y + h : y);
    const tones = kind === 'wood' ? ['#dca468', '#b8794a', '#86512c'] : kind === 'stone' ? ['#b4b8c4', '#8c8f99', '#62656f'] : ['rgba(214,244,255,0.72)', 'rgba(143,216,255,0.42)', 'rgba(110,190,240,0.62)'];
    tones.forEach((t, i) => shade.addColorStop(i / 2, t));
    g.fillStyle = shade;
    g.beginPath();
    g.roundRect(x, y, w, h, kind === 'glass' ? 2 : 4);
    g.fill();
    g.strokeStyle = kind === 'glass' ? 'rgba(230,250,255,0.95)' : kind === 'wood' ? '#4f2c14' : '#41444d';
    g.lineWidth = 2;
    g.stroke();
    if (!flat) g.rotate(Math.PI / 2);
    const a = -long / 2;
    if (kind === 'wood') {
      g.strokeStyle = 'rgba(70,34,12,0.42)';
      g.lineWidth = 1.4;
      g.beginPath();
      for (let i = 1; i < 4; i++) {
        const gy = -thin / 2 + (thin * i) / 4;
        g.moveTo(a + 5, gy);
        g.bezierCurveTo(a + long * 0.3, gy + (dice(i) - 0.5) * 7, a + long * 0.65, gy + (dice(i + 4) - 0.5) * 7, -a - 5, gy);
      }
      g.stroke();
      g.fillStyle = 'rgba(60,28,10,0.55)';
      for (const nx of [a + 9, -a - 9]) {
        g.beginPath();
        g.arc(nx, 0, 2.6, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'stone') {
      g.fillStyle = 'rgba(40,42,52,0.28)';
      for (let i = 0; i < long / 11; i++) g.fillRect(a + 5 + dice(i) * (long - 14), -thin / 2 + 4 + dice(i + 50) * (thin - 11), 3 + dice(i + 90) * 5, 2.5);
      g.strokeStyle = 'rgba(40,42,52,0.5)';
      g.lineWidth = 1.6;
      g.beginPath();
      for (let sx = a + 60; sx < -a - 20; sx += 60) {
        g.moveTo(sx, -thin / 2 + 2);
        g.lineTo(sx, thin / 2 - 2);
      }
      g.stroke();
    } else {
      g.fillStyle = 'rgba(255,255,255,0.5)';
      for (const [at, wide] of [[0.2, 9], [0.32, 4]]) {
        g.beginPath();
        g.moveTo(a + long * at, -thin / 2 + 2);
        g.lineTo(a + long * at + wide, -thin / 2 + 2);
        g.lineTo(a + long * at + wide - 8, thin / 2 - 2);
        g.lineTo(a + long * at - 8, thin / 2 - 2);
        g.fill();
      }
    }
    if (!flat) g.rotate(-Math.PI / 2);
  }

  private drawHand(g: CanvasRenderingContext2D): void {
    const h = this.hand;
    if (!h) return;
    const bones = [0, 1, 2, 3, 4, -1, 0, 5, 6, 7, 8, -1, 5, 9, 10, 11, 12, -1, 9, 13, 14, 15, 16, -1, 13, 17, 18, 19, 20, -1, 0, 17];
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 3;
    g.beginPath();
    let pen = false;
    for (const i of bones) {
      if (i < 0) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(h[i].x, h[i].y);
      else g.moveTo(h[i].x, h[i].y);
      pen = true;
    }
    g.stroke();
    if (this.handPoint) {
      g.strokeStyle = this.pinched ? '#ffd27a' : 'rgba(255,255,255,0.8)';
      g.fillStyle = 'rgba(255,210,122,0.35)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(this.handPoint.x, this.handPoint.y, this.pinched ? 16 : 24, 0, Math.PI * 2);
      if (this.pinched) g.fill();
      g.stroke();
    }
  }
}
