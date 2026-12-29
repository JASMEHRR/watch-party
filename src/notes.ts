// Notes in the room: jot something down during the call or the film. "Just me" stays on this device; "Everyone" is
// shared with the room and each person can add. A note remembers where the film was, so you can jump back to it.
// Notes are kept per room on this device, so they are still there the next time you open the same room.

import type { Said } from './scribe';

export interface Note {
  id: string;
  /** Who wrote it (their id in the room) and their name at the time. */
  by: string;
  name: string;
  text: string;
  /** When it was written, and last changed. */
  at: number;
  edited: number;
  /** The film that was on, and how far in, in seconds. */
  film?: string;
  pos?: number;
  /** Deleted: kept as an empty mark, so a copy from someone else does not bring it back. */
  gone?: boolean;
  /** Written by an AI: its name. */
  ai?: string;
}
export type NoteMsg = { notes: Note[] };
export interface NotesRoom {
  roomId: string;
  me: () => { id: string; name: string };
  /** Is this person here now? Then only they may change their own notes. */
  online: (id: string) => boolean;
  /** The film and the moment it is at, or null. */
  film: () => { name: string; pos: number } | null;
  /** Jump everyone to that moment; false when it cannot be done now. */
  jump: (film: string, pos: number) => boolean;
  nameOf: (id: string) => string;
  send: (msg: NoteMsg, to?: string) => void;
  toast: (text: string, kind?: 'info' | 'error' | 'ok') => void;
  /** Say that someone wrote a note, until the notes are opened. */
  news: (text: string | null) => void;
  clock: (seconds: number) => string;
}

const MAX_NOTES = 400;
const MAX_TEXT = 2000;
const KEEP_ROOMS = 40;
const KEY = 'opi-notes';
export type Side = 'mine' | 'all';
interface Kept {
  mine: Note[];
  all: Note[];
  draft: string;
  side: Side;
  used: number;
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
/** What came from someone else's browser, made safe; null when it is not a note. */
export function readNote(v: unknown): Note | null {
  const n = v as Partial<Note> | null;
  if (!n || typeof n !== 'object') return null;
  const id = str(n.id, 40);
  const by = str(n.by, 80);
  const now = Date.now() + 60_000;
  if (!id || !by || typeof n.at !== 'number' || typeof n.edited !== 'number' || !Number.isFinite(n.at + n.edited) || n.at > now || n.edited > now) return null;
  const text = str(n.text, MAX_TEXT);
  if (!text.trim() && n.gone !== true) return null;
  const out: Note = { id, by, name: str(n.name, 40) || 'Someone', text: n.gone === true ? '' : text, at: n.at, edited: n.edited };
  if (typeof n.ai === 'string' && n.ai) out.ai = n.ai.slice(0, 20);
  if (n.gone === true) out.gone = true;
  else if (typeof n.pos === 'number' && Number.isFinite(n.pos) && n.pos >= 0) {
    out.pos = Math.round(n.pos);
    out.film = str(n.film, 200);
  }
  return out;
}
/** The later version of each note wins. While its writer is here, only they can change it. Returns the new ones. */
export function mergeNotes(have: Note[], news: Note[], from: string, online: (id: string) => boolean): Note[] {
  const fresh: Note[] = [];
  for (const n of news) {
    const i = have.findIndex((x) => x.id === n.id);
    if (i < 0) {
      if (n.by !== from && online(n.by) && !n.gone) continue; // the writer sends it themselves
      if (have.length >= MAX_NOTES) continue;
      have.push(n);
      if (!n.gone) fresh.push(n);
    } else if (n.edited > have[i].edited && n.by === have[i].by && (n.by === from || !online(n.by))) have[i] = n;
  }
  have.sort((a, b) => a.at - b.at);
  return fresh;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export class Notes {
  private readonly kept: Kept;
  private readonly key: string;
  private editing: string | null = null;
  private unseen = 0;
  private readonly panel = $('notes-panel');
  private readonly list = $('notes-list');
  private readonly input = $<HTMLTextAreaElement>('notes-input');
  private readonly stamp = $('notes-stamp');

  constructor(private readonly room: NotesRoom) {
    this.key = `${KEY}:${room.roomId}`;
    this.kept = this.load();
    this.input.value = this.kept.draft;
    $('notes-close').addEventListener('click', () => this.open(false));
    $('notes-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.add();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        this.add();
      }
    });
    this.input.addEventListener('input', () => {
      this.grow();
      this.kept.draft = this.input.value;
      this.save();
    });
    this.panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (this.editing) this.edit(null);
      else this.open(false);
    });
    this.panel.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.side as Side)));
    $('notes-copy').addEventListener('click', () => this.copy());
    $('notes-save').addEventListener('click', () => this.download());
    window.setInterval(() => this.drawStamp(), 1000);
    this.draw();
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }
  open(on: boolean): void {
    this.panel.hidden = !on;
    document.body.classList.toggle('notes-open', on);
    $('notes-btn').setAttribute('aria-pressed', String(on));
    $('notes-btn').classList.toggle('on', on);
    if (!on) return this.edit(null);
    this.seen();
    this.draw();
    this.grow();
    this.list.scrollTop = this.list.scrollHeight;
    if (matchMedia('(pointer: fine)').matches) this.input.focus({ preventScroll: true });
  }

  /** Someone came in: they get what the room has written so far. */
  greet(peer: string): void {
    const all = this.kept.all;
    for (let i = 0; i < all.length; i += 40) this.room.send({ notes: all.slice(i, i + 40) }, peer);
  }
  /** Notes from someone else. */
  hear(msg: unknown, from: string): void {
    const raw = (msg as NoteMsg | null)?.notes;
    if (!Array.isArray(raw)) return;
    const news = raw.slice(0, MAX_NOTES).map(readNote).filter((n): n is Note => !!n);
    const mine = this.room.me().id;
    const fresh = mergeNotes(this.kept.all, news.filter((n) => n.by !== mine || !this.kept.all.some((x) => x.id === n.id)), from, this.room.online);
    this.save();
    const written = fresh.filter((n) => n.by === from && Date.now() - n.at < 30_000);
    if (!this.isOpen && written.length) {
      this.unseen += written.length;
      if (this.unseen === written.length) this.room.news(`${written[0].name} wrote a note for everyone. It is under More, Notes.`);
    }
    this.draw();
  }

  private add(): void {
    const text = this.input.value.trim().slice(0, MAX_TEXT);
    if (!text) return;
    const list = this.kept[this.kept.side];
    if (list.length >= MAX_NOTES) return this.room.toast('That is as many notes as one room keeps. Save them as a file and delete a few.', 'error');
    const me = this.room.me();
    const film = this.room.film();
    const now = Date.now();
    const n: Note = { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`, by: me.id, name: me.name, text, at: now, edited: now };
    if (film) Object.assign(n, { film: film.name, pos: Math.round(film.pos) });
    list.push(n);
    this.input.value = '';
    this.kept.draft = '';
    this.grow();
    this.tell(n);
    this.draw();
    this.list.scrollTop = this.list.scrollHeight;
  }
  private change(n: Note, text: string): void {
    const t = text.trim().slice(0, MAX_TEXT);
    if (t === n.text) return this.edit(null);
    n.edited = Date.now();
    n.text = t;
    if (!t) {
      n.gone = true;
      delete n.film;
      delete n.pos;
      if (this.kept.side === 'mine') this.kept.mine = this.kept.mine.filter((x) => x !== n);
    }
    this.tell(n);
    this.edit(null);
  }
  private tell(n: Note, side: Side = this.kept.side): void {
    this.save();
    if (side === 'all') this.room.send({ notes: [n] });
  }
  private edit(id: string | null): void {
    this.editing = id;
    this.draw();
    this.list.querySelector<HTMLTextAreaElement>('.note-edit')?.focus();
  }
  private show(side: Side): void {
    this.kept.side = side;
    this.editing = null;
    this.save();
    this.draw();
    this.list.scrollTop = this.list.scrollHeight;
  }
  get side(): Side {
    return this.kept.side;
  }
  nameOf(id: string): string {
    return this.room.nameOf(id);
  }
  /** What the AI gets to read: what is new since it last wrote here, or all of it when nothing is. Empty when there is nothing. */
  forAi(said: Said[], side: Side = this.kept.side): string {
    const live = this.kept[side].filter((n) => !n.gone);
    const since = Math.max(0, ...live.filter((n) => n.ai).map((n) => n.at));
    const typed = live.filter((n) => !n.ai);
    let notes = typed.filter((n) => n.edited > since);
    let talk = said.filter((s) => s.at > since);
    if (!notes.length && !talk.length) [notes, talk] = [typed, said];
    if (!notes.length && !talk.length) return '';
    const film = this.room.film();
    return [
      film ? `On screen: ${film.name}` : '',
      '----------',
      notes.length ? `Typed notes:\n${this.asText(notes, side)}` : '',
      talk.length ? `What was said:\n${talk.map((s) => `[${this.clockOf(s.at)}] ${s.name}: ${s.text}`).join('\n')}` : '',
      '----------',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  /** What the AI wrote, as notes of mine. Long ones are cut between lines, never thrown away. */
  addFromAi(text: string, ai: string, side: Side, at: number): void {
    const me = this.room.me();
    const parts: string[] = [];
    let rest = text.trim();
    while (rest.length > MAX_TEXT) {
      const cut = rest.lastIndexOf('\n', MAX_TEXT);
      const end = cut > MAX_TEXT / 2 ? cut : MAX_TEXT;
      parts.push(rest.slice(0, end).trim());
      rest = rest.slice(end).trim();
    }
    parts.push(rest);
    parts.forEach((t, i) => {
      const n: Note = { id: `${at.toString(36)}${Math.random().toString(36).slice(2, 8)}`, by: me.id, name: me.name, text: t, at: at + i, edited: at + i, ai };
      this.kept[side].push(n);
      this.tell(n, side);
    });
    this.draw();
    this.list.scrollTop = this.list.scrollHeight;
  }
  private seen(): void {
    this.unseen = 0;
    this.room.news(null);
    $('notes-btn').classList.remove('news');
  }

  private clockOf(at: number): string {
    return new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  }
  private when(n: Note): string {
    const d = new Date(n.at);
    const time = this.clockOf(n.at);
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`;
  }
  private drawStamp(): void {
    if (!this.isOpen) return;
    const film = this.room.film();
    this.stamp.textContent = film ? `Marks ${this.room.clock(film.pos)} in the film` : 'Enter saves it, Shift and Enter starts a new line';
  }
  private draw(): void {
    const { side } = this.kept;
    $('notes-btn').classList.toggle('news', this.unseen > 0);
    const count = (s: Side) => this.kept[s].filter((n) => !n.gone).length;
    this.panel.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((b) => {
      const s = b.dataset.side as Side;
      b.setAttribute('aria-pressed', String(s === side));
      b.querySelector('.n')!.textContent = count(s) ? String(count(s)) : '';
    });
    this.input.placeholder = side === 'all' ? 'Write a note for everyone…' : 'Write a note…';
    const none = !count(side);
    $<HTMLButtonElement>('notes-copy').disabled = none;
    $<HTMLButtonElement>('notes-save').disabled = none;
    this.drawStamp();
    if (!this.isOpen) return;
    const me = this.room.me().id;
    const items = this.kept[side].filter((n) => !n.gone).map((n) => this.row(n, side, me));
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'notes-none';
      li.textContent = side === 'all' ? 'Nothing here yet. What you write here, everyone in the room can read.' : 'Nothing here yet. These notes stay on this device, only you see them.';
      items.push(li);
    }
    this.list.replaceChildren(...items);
  }
  private row(n: Note, side: Side, me: string): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'note';
    li.dataset.id = n.id;
    const own = side === 'mine' || n.by === me;
    const head = document.createElement('div');
    head.className = 'note-head';
    if (n.pos !== undefined) {
      const at = document.createElement('button');
      at.type = 'button';
      at.className = 'note-at';
      at.textContent = this.room.clock(n.pos);
      at.title = `Go to this moment${n.film ? ` in ${n.film}` : ''}`;
      at.addEventListener('click', () => {
        if (!this.room.jump(n.film ?? '', n.pos!)) this.room.toast(`That moment is in ${n.film || 'another film'}, which is not on now.`);
      });
      head.append(at);
    }
    const who = document.createElement('span');
    const writer = n.ai ? `${n.ai}${side === 'all' && n.by !== me ? ` for ${n.name}` : ''} · ` : side === 'all' ? `${n.by === me ? 'You' : n.name} · ` : '';
    who.textContent = `${writer}${this.when(n)}`;
    li.classList.toggle('by-ai', !!n.ai);
    head.append(who);
    li.append(head);
    if (own && this.editing === n.id) {
      const box = document.createElement('textarea');
      box.className = 'note-edit';
      box.value = n.text;
      box.maxLength = MAX_TEXT;
      box.rows = Math.min(8, n.text.split('\n').length + 1);
      box.setAttribute('aria-label', 'Change this note');
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          this.change(n, box.value);
        }
      });
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'btn mini';
      done.textContent = 'Save';
      done.addEventListener('click', () => this.change(n, box.value));
      li.append(box, done);
      return li;
    }
    const text = document.createElement('p');
    text.textContent = n.text;
    li.append(text);
    if (own) {
      const act = (word: string, says: string, go: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'note-act';
        b.textContent = word;
        b.setAttribute('aria-label', says);
        b.addEventListener('click', go);
        return b;
      };
      const acts = document.createElement('div');
      acts.className = 'note-acts';
      acts.append(act('Edit', 'Edit this note', () => this.edit(n.id)), act('Delete', 'Delete this note', () => this.change(n, '')));
      head.append(acts);
    }
    return li;
  }

  private asText(list: Note[] = this.kept[this.kept.side], side: Side = this.kept.side): string {
    const me = this.room.me().id;
    return list
      .filter((n) => !n.gone)
      .map((n) => {
        const marks = [n.pos !== undefined ? `${this.room.clock(n.pos)}${n.film ? ` in ${n.film}` : ''}` : '', this.when(n), n.ai ? `written by ${n.ai}` : side === 'all' ? (n.by === me ? this.room.me().name : n.name) : ''];
        return `[${marks.filter(Boolean).join(', ')}]\n${n.text}`;
      })
      .join('\n\n');
  }
  private copy(): void {
    navigator.clipboard.writeText(this.asText()).then(
      () => this.room.toast('Notes copied.', 'ok'),
      () => this.room.toast("Your browser blocked copying. Use Save as a file instead.", 'error'),
    );
  }
  private download(): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([this.asText() + '\n'], { type: 'text/plain;charset=utf-8' }));
    a.download = `Notes ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.txt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  private grow(): void {
    this.input.style.height = 'auto';
    this.input.style.height = `${Math.min(150, this.input.scrollHeight + 2)}px`;
  }
  private load(): Kept {
    const blank: Kept = { mine: [], all: [], draft: '', side: 'mine', used: Date.now() };
    try {
      const v = JSON.parse(localStorage.getItem(this.key) ?? 'null') as Partial<Kept> | null;
      if (!v) return blank;
      const notes = (x: unknown): Note[] => (Array.isArray(x) ? x.map(readNote).filter((n): n is Note => !!n) : []);
      return { mine: notes(v.mine), all: notes(v.all), draft: str(v.draft, MAX_TEXT), side: v.side === 'all' ? 'all' : 'mine', used: Date.now() };
    } catch {
      return blank;
    }
  }
  private save(): void {
    const { mine, all, draft } = this.kept;
    if (!mine.length && !all.length && !draft && !localStorage.getItem(this.key)) return;
    this.kept.used = Date.now();
    try {
      localStorage.setItem(this.key, JSON.stringify(this.kept));
    } catch {
      this.room.toast('This browser has no room left to keep your notes. Save them as a file.', 'error');
    }
    this.tidy();
  }
  /** Only shared copies of old rooms are let go; what you wrote for yourself is never thrown away. */
  private tidy(): void {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(`${KEY}:`) && k !== this.key);
    if (keys.length < KEEP_ROOMS) return;
    const old = keys
      .map((k) => {
        try {
          const v = JSON.parse(localStorage.getItem(k) ?? '{}') as Partial<Kept>;
          return { k, used: v.used ?? 0, own: !!v.mine?.length };
        } catch {
          return { k, used: 0, own: false };
        }
      })
      .filter((x) => !x.own)
      .sort((a, b) => a.used - b.used);
    for (const x of old.slice(0, keys.length - KEEP_ROOMS + 1)) localStorage.removeItem(x.k);
  }
}
