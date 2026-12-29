// Writing down what is said, for AI notes. One person asks, everyone else is asked first, and only the people who say yes
// are written down. Each browser turns its own microphone into words and sends them to the person who asked, nobody else.

export type ScribeMsg = { t: 'ask'; lang: string } | { t: 'stop' } | { t: 'yes' } | { t: 'no' } | { t: 'cant' } | { t: 'line'; text: string };
export interface Said {
  at: number;
  name: string;
  text: string;
}
export type Answer = 'waiting' | 'yes' | 'no' | 'cant';
export interface ScribeRoom {
  roomId: string;
  me: () => string;
  online: () => Set<string>;
  nameOf: (id: string) => string;
  mic: () => MediaStreamTrack | null;
  micOn: () => boolean;
  send: (msg: ScribeMsg, to: string) => void;
  toast: (text: string, kind?: 'info' | 'error' | 'ok') => void;
  /** Something to show changed. */
  changed: () => void;
}

const MAX_LINE = 600;
const MAX_CHARS = 200_000;
const KEY = 'opi-heard';

interface Listener {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: (track?: MediaStreamTrack) => void;
  abort: () => void;
}
const Recognizer = (): (new () => Listener) | undefined => {
  const w = window as unknown as Record<string, new () => Listener>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
/** On a phone, listening takes the microphone away from the call, so only computers do it. */
export const canListen = (): boolean => !!Recognizer() && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export class Scribe {
  /** Am I collecting? And what each person answered. */
  on = false;
  readonly answers = new Map<string, Answer>();
  said: Said[] = [];
  private lang = 'en-IN';
  /** People who asked me and I said yes to. */
  private readonly giving = new Map<string, string>();
  private readonly asked = new Map<string, string>();
  private ear: Listener | null = null;
  private earLang = '';
  private again = 0;
  private fails = 0;

  constructor(private readonly room: ScribeRoom) {
    try {
      const v = JSON.parse(sessionStorage.getItem(`${KEY}:${room.roomId}`) ?? '[]') as Said[];
      if (Array.isArray(v)) this.said = v.filter((s) => s && typeof s.text === 'string' && typeof s.name === 'string' && typeof s.at === 'number');
    } catch {
      // nothing kept
    }
    $('scribe-yes').addEventListener('click', () => this.answer(true));
    $('scribe-no').addEventListener('click', () => this.answer(false));
    $('scribe-end').addEventListener('click', () => this.quit());
    window.setInterval(() => this.tick(), 2000);
  }

  /** Start collecting: my own words, and a question to everyone here. */
  start(lang: string): void {
    this.on = true;
    this.lang = lang;
    this.answers.clear();
    for (const id of this.room.online()) this.invite(id);
    this.listen();
    this.draw();
  }
  stop(): void {
    if (!this.on) return;
    this.on = false;
    for (const id of this.answers.keys()) this.room.send({ t: 'stop' }, id);
    this.answers.clear();
    this.listen();
    this.draw();
  }
  /** Someone came in, or came back after a reload: they are asked afresh, or told that I am not listening. */
  greet(id: string): void {
    if (id === this.room.me()) return;
    this.answers.delete(id);
    if (this.on) this.invite(id);
    else this.room.send({ t: 'stop' }, id);
  }
  private invite(id: string): void {
    if (!this.on || id === this.room.me() || this.answers.has(id)) return;
    this.answers.set(id, 'waiting');
    this.room.send({ t: 'ask', lang: this.lang }, id);
    this.draw();
  }
  forget(): void {
    this.said = [];
    this.keep();
    this.draw();
  }
  /** I left or was sent out: nothing more is heard. */
  end(): void {
    this.on = false;
    this.answers.clear();
    this.giving.clear();
    this.asked.clear();
    this.listen();
    this.draw();
  }

  hear(raw: unknown, from: string): void {
    const m = raw as Partial<{ t: string; text: unknown; lang: unknown }> | null;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ask') {
      if (!canListen()) return this.room.send({ t: 'cant' }, from);
      if (this.giving.has(from)) return this.room.send({ t: 'yes' }, from);
      this.asked.set(from, typeof m.lang === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(m.lang) ? m.lang : 'en-IN');
    } else if (m.t === 'stop') {
      this.asked.delete(from);
      this.giving.delete(from);
      this.listen();
    } else if (this.on && this.answers.has(from)) {
      if (m.t === 'yes' || m.t === 'no' || m.t === 'cant') this.answers.set(from, m.t);
      else if (m.t === 'line' && this.answers.get(from) === 'yes' && typeof m.text === 'string') this.note(this.room.nameOf(from), m.text);
    }
    this.draw();
  }
  /** The microphone was switched on or off: nothing is heard while it is off. */
  micChanged(): void {
    this.listen();
  }

  private answer(yes: boolean): void {
    const [id, lang] = this.asked.entries().next().value ?? [];
    if (!id) return;
    this.asked.delete(id);
    if (yes) this.giving.set(id, lang!);
    this.room.send({ t: yes ? 'yes' : 'no' }, id);
    this.listen();
    this.draw();
  }
  /** I change my mind: from now on nothing I say is written down for anyone. */
  private quit(): void {
    for (const id of this.giving.keys()) this.room.send({ t: 'no' }, id);
    this.giving.clear();
    this.listen();
    this.draw();
  }

  private note(name: string, text: string): void {
    const t = text.trim().slice(0, MAX_LINE);
    if (!t) return;
    this.said.push({ at: Date.now(), name: name.slice(0, 40), text: t });
    this.keep();
    if (this.said.reduce((n, s) => n + s.text.length, 0) > MAX_CHARS) {
      this.stop();
      this.room.toast('That is as much talk as fits in one go, so listening stopped. Write the notes, then start again.', 'info');
    }
    this.room.changed();
  }
  private keep(): void {
    try {
      sessionStorage.setItem(`${KEY}:${this.room.roomId}`, JSON.stringify(this.said));
    } catch {
      // no room left: it is still here until the tab closes
    }
  }

  private listen(): void {
    const want = (this.on || this.giving.size > 0) && this.room.micOn() && canListen();
    const lang = this.on ? this.lang : (this.giving.values().next().value ?? this.lang);
    if (this.ear && (!want || lang !== this.earLang)) {
      const ear = this.ear;
      this.ear = null;
      ear.onresult = ear.onend = ear.onerror = null;
      ear.abort();
    }
    window.clearTimeout(this.again);
    if (!want || this.ear) return;
    const ear = new (Recognizer()!)();
    ear.lang = this.earLang = lang;
    ear.continuous = true;
    ear.interimResults = false;
    ear.onresult = (e) => {
      if (this.ear !== ear || !this.room.micOn()) return;
      this.fails = 0;
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) this.speak(e.results[i][0].transcript);
    };
    ear.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.fails++;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'language-not-supported' || this.fails > 5) this.deaf();
    };
    // Browsers stop listening after a while by themselves: carry on
    ear.onend = () => {
      if (this.ear !== ear) return;
      this.ear = null;
      this.again = window.setTimeout(() => this.listen(), Math.min(8000, 300 * 2 ** this.fails));
    };
    this.ear = ear;
    try {
      // The call's own microphone, already cleaned of the film's sound; browsers that cannot take it use the usual one
      const track = this.room.mic();
      if (track && track.readyState === 'live') {
        try {
          ear.start(track);
        } catch {
          ear.start();
        }
      } else ear.start();
    } catch {
      this.ear = null;
      this.deaf();
    }
  }
  private speak(words: string): void {
    const text = words.trim();
    if (!text) return;
    if (this.on) this.note(this.room.nameOf(this.room.me()), text);
    for (const id of this.giving.keys()) this.room.send({ t: 'line', text: text.slice(0, MAX_LINE) }, id);
  }
  /** This browser cannot turn speech into words after all. */
  private deaf(): void {
    const ear = this.ear;
    this.ear = null;
    if (ear) {
      ear.onresult = ear.onend = ear.onerror = null;
      ear.abort();
    }
    this.fails = 0;
    for (const id of this.giving.keys()) this.room.send({ t: 'cant' }, id);
    this.giving.clear();
    this.room.toast('This browser could not turn your speech into words, so your own words are not written down.', 'error');
    this.draw();
  }
  private tick(): void {
    const here = this.room.online();
    let gone = false;
    for (const map of [this.asked, this.giving, this.answers]) for (const id of [...map.keys()]) if (!here.has(id)) gone = map.delete(id) || gone;
    if (!gone) return;
    this.listen();
    this.draw();
  }
  private draw(): void {
    const ask = this.asked.keys().next().value;
    $('scribe-ask').hidden = !ask;
    if (ask) $('scribe-who').textContent = `${this.room.nameOf(ask)} wants AI notes of this call`;
    $('scribe-on').hidden = !this.giving.size;
    if (this.giving.size) $('scribe-to').textContent = `Writing down what you say for ${[...this.giving.keys()].map(this.room.nameOf).join(' and ')}`;
    this.room.changed();
  }
}
