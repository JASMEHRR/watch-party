// A deck game for two where one leads. Cards do things to the game itself: the other screen goes dark and the leader
// plays their next turns, words are off, every move needs a yes, a pose is held on a timer, a rule stays on, or
// something goes on the list for next time. Everyone's screen is worked out from the same table.
import { $, bad, clink, good, knock, load, save } from './gamekit';
import { fits, sheetOut, sitDown, unseen, isSeen, type Base, type DeckGame, type Table } from './deck-table';
import { askLead } from './deck-roles';
import { isPath, isSound, PATHS, play, playVoice, silence, SOUNDS, type Path, type Sound } from './deck-ear';
import { dropped, myself, onPeople, rateBar, themNow, type Me } from './deck-me';
import { isVoice, record, voiceBytes } from './deck-voice';
import { isStopped, stopAll, whenStopped } from './deck-safe';

export type Fx = 'dark' | 'hush' | 'hands' | 'ask' | 'title' | 'hold' | 'keep' | 'next' | 'swap' | 'double';
const FX: Fx[] = ['dark', 'hush', 'hands', 'ask', 'title', 'hold', 'keep', 'next', 'swap', 'double'];
export interface LeadCard {
  t: string;
  h: number;
  w: string;
  fx?: Fx | null;
  n?: number;
  need?: string | null;
}
export interface Perk {
  id: 'skip' | 'again' | 'light' | 'pass' | 'free';
  name: string;
  cost: number;
}
export interface LeadGame extends DeckGame {
  leads: LeadCard[];
  worlds: { id: string; name: string }[];
  perks: Perk[];
  say: Record<string, string>;
}
interface On {
  k: Fx;
  n: number;
  t: string;
}
interface Lead extends Base {
  lead: string;
  /** Who leads again once a swap runs out. */
  back: string;
  world: string;
  heat: number;
  i: number;
  no: number;
  on: On[];
  until: number;
  twice: boolean;
  asked: 0 | 1 | 2;
  purse: number;
  seen: string[];
}
const NEXT = 'deck-next';
const PURSE = 'deck-purse';
interface Later {
  t: string;
  at: number;
}
const isOn = (v: unknown): v is On => !!v && FX.includes((v as On).k) && Number.isInteger((v as On).n) && typeof (v as On).t === 'string' && (v as On).t.length < 400;

export function run(raw: DeckGame, link: Parameters<typeof sitDown>[0], _far: boolean): void {
  const game = raw as LeadGame;
  const cards = game.leads;
  const w = (k: string, or: string): string => game.say?.[k] ?? or;
  const box = $('lead');
  let g: Table<Lead>;
  let sheet = sheetOut();
  let spoken = '';
  let tick = 0;
  let later = (load<Later[]>(NEXT, []) ?? []).filter((x) => typeof x?.t === 'string' && typeof x.at === 'number');

  const other = (t: Lead) => g.players().find((id) => id !== t.lead) ?? '';
  const who = (id: string): Me | null => (id === g.me ? myself() : themNow(id));
  const names = (t: Lead) => ({ up: who(t.lead)?.up || g.nameOf(t.lead), down: who(other(t))?.down || g.nameOf(other(t)) });
  const fill = (text: string, t: Lead) => {
    const n = names(t);
    const s = text.replaceAll('{d}', n.up).replaceAll('{s}', n.down);
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const has = (t: Lead, k: Fx) => t.on.some((x) => x.k === k);
  /** The leader draws while the other cannot see or use their hands; otherwise the other draws, and may need a yes. */
  const drawer = (t: Lead) => (has(t, 'dark') || has(t, 'hands') ? t.lead : other(t));
  const fitting = (t: Lead): number[] => {
    const have = new Set([...(who(other(t))?.have ?? [])]);
    return cards.flatMap((c, i) => (c.h <= t.heat && (c.w === 'any' || t.world === 'any' || c.w === t.world) && (!c.need || have.has(c.need)) && fits(c.t, sheet) && !dropped(c.t) ? [i] : []));
  };
  function draw(again = false): void {
    const t = g.table;
    if (!t.lead || g.players().length < 2 || isStopped()) return;
    sheet = sheetOut();
    const ok = new Set(fitting(t));
    if (!ok.size) return void ($('lead-line').textContent = w('none', 'No cards fit. Try another choice above.'));
    const { i, seen } = unseen(t.seen, 'l', cards.length, (k) => ok.has(k));
    const c = cards[i];
    // What was running counts down by one card; a new effect starts at its full length
    let on = again ? t.on : t.on.map((x) => (x.k === 'keep' ? x : { ...x, n: x.n - 1 })).filter((x) => x.k === 'keep' || x.n > 0);
    let lead = t.lead;
    let back = t.back;
    if (back && !on.some((x) => x.k === 'swap')) {
      lead = back;
      back = '';
    }
    const fx = c.fx ?? null;
    let twice = again ? t.twice : false;
    if (fx === 'double') twice = true;
    else if (fx === 'keep') on = [...on, { k: fx, n: 0, t: c.t }].slice(-6);
    else if (fx === 'swap' && !back) {
      back = lead;
      lead = other(t);
      on = [...on.filter((x) => x.k !== 'dark' && x.k !== 'hands'), { k: fx, n: (c.n || 2) + 1, t: c.t }];
    } else if (fx && fx !== 'hold' && fx !== 'next' && fx !== 'swap') on = [...on.filter((x) => x.k !== fx), { k: fx, n: (c.n || 1) + 1, t: c.t }];
    g.share({ i, seen, no: t.no + 1, on, lead, back, until: 0, asked: 0, twice });
    if (fx === 'next') addLater(fill(c.t, g.table), true);
  }
  function addLater(t: string, tell: boolean): void {
    if (later.some((x) => x.t === t)) return;
    later = [...later, { t, at: Date.now() }].slice(-20);
    save(NEXT, later);
    if (!tell) return;
    g.send({ t: 'later', text: t });
    render();
  }
  function score(done: boolean): void {
    const t = g.table;
    const c = cards[t.i];
    if (!c || !t.no) return;
    const worth = (c.h + 1) * (t.twice ? 2 : 1);
    done ? good() : bad();
    g.share({ purse: Math.max(0, t.purse + (done ? worth : -1)), i: -1, until: 0, twice: false });
  }
  const lift = (n: number) => g.share({ on: g.table.on.filter((_, k) => k !== n) });

  // ---------- Drawing the screens ----------
  const el = (tag: string, cls = '', text = ''): HTMLElement => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  const btn = (text: string, act: () => void, cls = '', off = false): HTMLButtonElement => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, textContent: text, disabled: off });
    b.addEventListener('click', act);
    return b;
  };
  const row = (cls: string, ...kids: (Node | null)[]) => {
    const r = el('div', cls);
    r.append(...kids.filter((k): k is Node => !!k));
    return r;
  };
  let ear: { s: Sound; p: Path; v: number } = { s: 'breath', p: 'sway', v: 0.5 };
  let earOn = false;
  function earPanel(): HTMLElement {
    const d = document.createElement('details');
    d.className = 'ear';
    d.id = 'ear';
    d.open = earOpen;
    d.addEventListener('toggle', () => (earOpen = d.open));
    d.append(el('summary', '', w('ear', 'Sounds in their ears')));
    const send = () => {
      earOn = true;
      g.send({ t: 'ear', ...ear });
    };
    const set = (label: string, items: readonly string[], now: string, take: (x: string) => void) => {
      const r = el('div', 'heat');
      r.setAttribute('role', 'group');
      r.setAttribute('aria-label', label);
      for (const x of items) {
        const b = btn(w(`ear-${x}`, x), () => {
          take(x);
          send();
          render();
        });
        b.setAttribute('aria-pressed', String(x === now && earOn));
        r.append(b);
      }
      return r;
    };
    d.append(set(w('ear-what', 'Which sound'), SOUNDS, ear.s, (x) => (ear = { ...ear, s: x as Sound })), set(w('ear-where', 'Where'), PATHS, ear.p, (x) => (ear = { ...ear, p: x as Path })));
    const vol = Object.assign(document.createElement('input'), { type: 'range', min: '0.1', max: '1', step: '0.1', value: String(ear.v), ariaLabel: w('ear-loud', 'How loud') });
    vol.addEventListener('change', () => {
      ear = { ...ear, v: Number(vol.value) };
      if (earOn) send();
    });
    const talk = btn(w('ear-talk', 'Hold to whisper'), () => undefined, 'talk');
    let going: { stop: () => void } | null = null;
    let held = false;
    talk.addEventListener('pointerdown', async () => {
      held = true;
      talk.classList.add('on');
      try {
        const r = await record(10);
        going = r;
        if (!held) r.stop();
        const v = await r.note;
        if (v) g.send({ t: 'ear', voice: v, p: ear.p, v: ear.v });
      } catch {
        line(w('nomic', 'The microphone is not free.'));
      }
      going = null;
      talk.classList.remove('on');
    });
    for (const e of ['pointerup', 'pointerleave', 'pointercancel'])
      talk.addEventListener(e, () => {
        held = false;
        going?.stop();
      });
    d.append(row('ear-foot', vol, talk, btn(w('ear-off', 'Silence'), () => {
      earOn = false;
      g.send({ t: 'ear', off: true });
      render();
    }, 'skip')));
    return d;
  }
  let earOpen = false;
  let timer: HTMLElement | null = null;

  function render(): void {
    const t = g.table;
    const kids: Node[] = [];
    const pair = g.players().length > 1;
    const iLead = t.lead === g.me;
    timer = null;
    $('turn').textContent = !pair ? w('alone', 'Waiting for the other one') : t.lead ? `${iLead ? w('you-lead', 'You lead') : `${names(t).up} ${w('leads', 'leads')}`} · ${t.purse} ${w('coins', 'points')}` : '';
    if (!pair) kids.push(el('p', 'said', w('two', 'This one needs two people.')));
    else if (!t.lead) {
      kids.push(el('h2', '', w('who', 'Who leads tonight?')), askLead(link, g.players(), (id) => g.share({ lead: id, purse: Math.max(t.purse, load<number>(PURSE, 0) || 0) }), w('fits', '')), el('p', 'said', w('who-why', '')));
      const old = later.filter((x) => Date.now() - x.at > 60 * 60 * 1000);
      if (old.length) kids.push(todo(w('last', 'From last time'), old));
    } else {
      const c = cards[t.i];
      const canPick = iLead || !t.no;
      const worlds = el('div', 'heat');
      for (const x of game.worlds) {
        const b = btn(x.name, () => g.share({ world: x.id }), '', !canPick);
        b.setAttribute('aria-pressed', String(x.id === t.world));
        worlds.append(b);
      }
      const heats = el('div', 'heat');
      (game.heats ?? []).forEach((h, k) => {
        const b = btn(h.name, () => g.share({ heat: k + 1 }), '', !canPick);
        b.setAttribute('aria-pressed', String(k + 1 === t.heat));
        heats.append(b);
      });
      kids.push(row('lead-top', worlds, heats));
      if (t.on.length) {
        const ul = el('ul', 'running');
        t.on.forEach((x, k) => {
          const li = el('li', x.k === 'keep' ? 'keep' : '');
          li.append(el('b', '', w(`fx-${x.k}`, x.k)), el('span', '', x.k === 'keep' ? fill(x.t, t) : `${x.n}`));
          if (iLead) li.append(Object.assign(btn('×', () => lift(k)), { title: w('lift', 'End it'), ariaLabel: w('lift', 'End it') }));
          ul.append(li);
        });
        kids.push(ul);
      }
      const card = el('article', 'deal fresh');
      card.id = 'deal';
      card.setAttribute('aria-live', 'polite');
      card.append(el('small', '', c ? [c.fx ? w(`fx-${c.fx}`, c.fx) : w('card', 'Card'), t.twice ? w('twice', 'counts twice') : ''].filter(Boolean).join(' · ') : ''), Object.assign(el('p', '', c ? fill(c.t, t) : w('ready', 'Ready for the next card.')), { id: 'deal-text' }));
      if (c?.fx === 'hold') {
        timer = el('strong', 'clock');
        card.append(timer, iLead ? btn(t.until ? w('again', 'Start again') : w('start', 'Start the clock'), () => g.share({ until: Date.now() + (c.n || 30) * 1000 })) : el('span'));
      }
      if (c) card.append(rateBar(() => c.t));
      kids.push(card);
      const mineToDraw = drawer(t) === g.me;
      const needsYes = !iLead && has(t, 'ask') && t.asked !== 2;
      const acts = el('div', 'modes');
      if (iLead && c) acts.append(btn(w('done', 'Done well'), () => score(true), 'go'), btn(w('missed', 'Missed'), () => score(false)));
      if (mineToDraw && !needsYes && (!c || iLead)) acts.append(Object.assign(btn(w('draw', 'Next card'), () => draw(), c ? '' : 'go'), { id: 'lead-draw' }));
      if (!iLead && needsYes) acts.append(btn(t.asked ? w('asked', 'Asked. Wait.') : w('please', 'Please?'), () => g.share({ asked: 1 }), 'go', !!t.asked));
      if (iLead && t.asked === 1) acts.append(btn(w('yes', 'Yes, you may'), () => g.share({ asked: 2 }), 'go'), btn(w('no', 'Not yet'), () => g.share({ asked: 0 })));
      if (iLead && has(t, 'title')) acts.append(btn(w('slip', 'Forgot the title'), () => g.share({ purse: Math.max(0, t.purse - 1) })));
      if (!iLead && has(t, 'hush')) for (const k of ['hush-yes', 'hush-please', 'hush-thanks']) acts.append(btn(w(k, k.slice(5)), () => g.send({ t: 'tap', k })));
      kids.push(acts, Object.assign(el('p', 'said', ''), { id: 'lead-line', ariaLive: 'polite' }));
      if (!iLead && c && !has(t, 'dark')) {
        const shop = row('perks', el('small', '', w('shop', 'Spend points')));
        for (const p of game.perks) shop.append(btn(`${p.name} · ${p.cost}`, () => buy(p), '', t.purse < p.cost));
        kids.push(shop);
      }
      if (iLead) kids.push(earPanel());
      if (later.length) kids.push(todo(w('next', 'For next time'), later));
    }
    box.replaceChildren(...kids);
    dark(pair && !!t.lead && !iLead && has(t, 'dark') && !isStopped());
    clock();
  }
  function todo(title: string, items: Later[]): HTMLElement {
    const d = document.createElement('details');
    d.className = 'later';
    d.append(el('summary', '', `${title} (${items.length})`));
    const ul = document.createElement('ul');
    for (const x of items) {
      const li = el('li');
      li.append(el('span', '', x.t), btn(w('tick', 'Done'), () => dropLater(x.t, 3)), btn(w('drop', 'Drop it'), () => dropLater(x.t, 0)));
      ul.append(li);
    }
    d.append(ul);
    d.open = !g.table.lead;
    return d;
  }
  function dropLater(t: string, pay: number): void {
    later = later.filter((x) => x.t !== t);
    save(NEXT, later);
    g.send({ t: 'later-off', text: t });
    if (pay) g.share({ purse: g.table.purse + pay });
    else render();
  }
  function buy(p: Perk): void {
    const t = g.table;
    if (t.purse < p.cost) return;
    clink(0.4);
    const purse = t.purse - p.cost;
    if (p.id === 'again') {
      const c = cards[t.i];
      // The effect the thrown card brought goes with it
      g.share({ purse, on: t.on.filter((x) => x.t !== c?.t) });
      draw(true);
    } else if (p.id === 'light') g.share({ purse, on: t.on.filter((x) => x.k !== 'dark') });
    else if (p.id === 'pass') {
      g.share({ purse });
      say(w('passed', '{s} hands this card to {d}.'));
    } else if (p.id === 'free') g.share({ purse, on: t.on.filter((x) => x.k === 'keep').slice(0, -1).concat(t.on.filter((x) => x.k !== 'keep')) });
    else g.share({ purse, i: -1, on: t.on.filter((x) => x.t !== cards[t.i]?.t), until: 0 });
  }
  function say(text: string): void {
    const full = fill(text, g.table);
    g.send({ t: 'line', text: full });
    line(full);
  }
  const line = (text: string) => {
    const p = document.getElementById('lead-line');
    if (p) p.textContent = text;
  };

  // ---------- The dark screen: black, read out loud, and a tap anywhere on it is Stop ----------
  const cover = Object.assign(document.createElement('button'), { type: 'button', className: 'dark-cover', id: 'dark-cover', hidden: true });
  cover.append(el('span', '', w('dark', 'Lights out. Tap anywhere to stop.')));
  cover.addEventListener('click', stopAll);
  document.body.append(cover);
  function dark(on: boolean): void {
    if (cover.hidden === on) {
      cover.hidden = !on;
      if (on) cover.focus();
      else window.speechSynthesis?.cancel();
    }
    if (!on) return void (spoken = '');
    const t = g.table;
    const c = cards[t.i];
    const key = `${t.no}:${t.i}`;
    if (key === spoken || !c) return;
    spoken = key;
    aloud(fill(c.t, t));
  }
  function aloud(text: string): void {
    const s = window.speechSynthesis;
    if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.85;
    u.pitch = 0.8;
    u.volume = 0.8;
    s.speak(u);
  }
  function clock(): void {
    window.clearInterval(tick);
    const to = () => {
      const left = Math.max(0, Math.ceil((g.table.until - Date.now()) / 1000));
      if (timer) timer.textContent = g.table.until ? String(left) : `${cards[g.table.i]?.n ?? 0}`;
      if (g.table.until && !left) {
        window.clearInterval(tick);
        good();
      }
    };
    to();
    if (g.table.until > Date.now()) tick = window.setInterval(to, 250);
  }

  g = sitDown<Lead>(link, {
    start: { lead: '', back: '', world: 'any', heat: 1, i: -1, no: 0, on: [], until: 0, twice: false, asked: 0, purse: Math.max(0, load<number>(PURSE, 0) || 0), seen: [] },
    valid: (t) =>
      typeof t.lead === 'string' && typeof t.back === 'string' && game.worlds.some((x) => x.id === t.world) && [1, 2, 3].includes(t.heat as number) && Number.isInteger(t.i) && (t.i as number) >= -1 && (t.i as number) < cards.length && Number.isInteger(t.no) && Array.isArray(t.on) && t.on.length <= 20 && t.on.every(isOn) && Number.isFinite(t.until) && (t.until as number) < Date.now() + 600_000 && typeof t.twice === 'boolean' && [0, 1, 2].includes(t.asked as number) && Number.isInteger(t.purse) && (t.purse as number) >= 0 && isSeen(t.seen),
    show: (x, was) => {
      g = x;
      if (was && was.no !== x.table.no) knock(0.35, 700, 0.07);
      if (was && was.purse !== x.table.purse) save(PURSE, x.table.purse);
      if (x.table.lead && !x.players().includes(x.table.lead) && x.players().length > 1) return void x.share({ lead: '', on: [], i: -1, back: '' });
      render();
    },
    hear: (x, m, from) => {
      const leads = from === x.table.lead;
      if (m.t === 'ear' && leads) {
        if (m.off === true) silence();
        else if (isVoice(m.voice) && isPath(m.p) && typeof m.v === 'number' && !isStopped()) void playVoice(voiceBytes(m.voice), m.p, m.v).catch(() => undefined);
        else if (isSound(m.s) && isPath(m.p) && typeof m.v === 'number' && !isStopped()) play(m.s, m.p, m.v);
      } else if (m.t === 'tap' && typeof m.k === 'string' && /^hush-\w+$/.test(m.k)) window.setTimeout(() => line(`${names(x.table).down}: ${w(m.k as string, '')}`));
      else if (m.t === 'line' && typeof m.text === 'string') window.setTimeout(() => line(String(m.text).slice(0, 200)));
      else if (m.t === 'later' && typeof m.text === 'string') addLater(m.text.slice(0, 300), false);
      else if (m.t === 'later-off' && typeof m.text === 'string') {
        later = later.filter((y) => y.t !== m.text);
        save(NEXT, later);
      }
    },
  });
  onPeople(render);
  whenStopped(() => {
    silence();
    window.speechSynthesis?.cancel();
    window.clearInterval(tick);
    // Everything that was running ends, on both sides
    g.share({ on: [], until: 0, i: -1, asked: 0, twice: false, lead: g.table.back || g.table.lead, back: '' });
  });
  addEventListener('pagehide', silence);
}
