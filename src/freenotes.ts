// The free note writer: no key, no account, nothing leaves this computer. Where Chrome or Edge has its own AI ready it
// writes the summary; everywhere else the lines that matter are picked out by counting words. (ainotes.ts)

interface Line {
  who: string;
  text: string;
  /** Typed by hand, so it matters: typed notes are always kept. */
  typed: boolean;
}
interface Summary {
  summarize(text: string, o?: { context?: string }): Promise<string>;
  destroy?(): void;
}
type Ready = 'unavailable' | 'downloadable' | 'downloading' | 'available';
interface Maker {
  availability(o: object): Promise<Ready>;
  create(o: object): Promise<Summary>;
}
const OPTIONS = { type: 'key-points', format: 'plain-text', length: 'medium', expectedInputLanguages: ['en'], outputLanguage: 'en' };
const maker = (): Maker | undefined => (window as unknown as { Summarizer?: Maker }).Summarizer;

/** Is the browser's own AI here? 'downloadable' means it could be, after one big download. */
export async function browserAi(): Promise<Ready> {
  try {
    return (await maker()?.availability(OPTIONS)) ?? 'unavailable';
  } catch {
    return 'unavailable';
  }
}
/** Gets the browser's own AI. Only from a click: it is a big download. */
export async function fetchBrowserAi(progress: (part: number) => void): Promise<boolean> {
  try {
    const s = await maker()!.create({
      ...OPTIONS,
      monitor: (m: EventTarget) => m.addEventListener('downloadprogress', (e) => progress((e as ProgressEvent).loaded)),
    });
    s.destroy?.();
    return true;
  } catch {
    return false;
  }
}

/** Reads back what Notes.forAi put together. */
export function readLines(text: string): Line[] {
  const [, body = ''] = text.split('----------');
  const at = body.indexOf('What was said:\n');
  const typed = (at < 0 ? body : body.slice(0, at)).replace(/^\s*Typed notes:\n/, '');
  const said = at < 0 ? '' : body.slice(at + 15);
  const out: Line[] = [];
  let who = '';
  for (const l of typed.split('\n')) {
    const mark = /^\[(.*)\]$/.exec(l.trim());
    if (mark) who = mark[1].split(', ').pop() ?? '';
    else if (l.trim()) out.push({ who, text: l.trim(), typed: true });
  }
  for (const l of said.split('\n')) {
    const m = /^\[[^\]]*\] ([^:]{1,60}): (.+)$/.exec(l.trim());
    // What is heard comes without full stops, but a long piece may still hold a few sentences
    if (m) for (const s of m[2].split(/(?<=[.!?।])\s+/)) if (s.trim()) out.push({ who: m[1], text: s.trim(), typed: false });
  }
  return out;
}

const TO_DO = /\b(i'?ll|i will|you'?ll|will (bring|send|do|make|call|book|buy|check|ask|share|finish|pay)|need(s)? to|have to|has to|must|remember to|don'?t forget|make sure|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight)|karna hai|karni hai|kar (lunga|lungi|dunga|dungi|dena)|laana|bhej)\b|करना है|करनी है|कर (दूंगा|दूंगी|लूंगा|लूंगी|देना)|भेज/i;
const DECIDED = /\b(decided|agreed|let'?s (go with|do|watch|play|meet)|we'?re going with|final(ly|ised|ized)?|settled|moved to|pakka|tay)\b|तय|पक्का/i;
const COMMON = new Set(
  'the a an and or but so if then than that this these those there here is are was were be been being am do does did have has had i you he she it we they me him her us them my your his its our their of in on at to for from with by as about into over up down out off not no yes yeah okay ok oh um uh like just really very too also can could will would should may might going go get got know think mean want need see say said one some any all more much many what when where who why how hai hain ka ki ke ko se mein par aur ya nahi haan toh bhi yeh woh kya kar raha rahi tha thi ho gaya hum tum main है हैं का की के को से में पर और या नहीं हां तो भी यह वह क्या'.split(' '),
);
const words = (t: string): string[] => (t.toLowerCase().match(/[\p{L}\p{M}\p{N}']+/gu) ?? []).filter((w) => w.length > 2 && !COMMON.has(w));

/** The lines worth keeping, in the order they were said. */
export function pickOut(lines: Line[]): { topics: string[]; points: Line[]; decided: Line[]; todo: Line[] } {
  const seen = new Map<string, number>();
  for (const l of lines) for (const w of new Set(words(l.text))) seen.set(w, (seen.get(w) ?? 0) + 1);
  const said = lines.filter((l) => !l.typed);
  const once = new Set<string>();
  const fresh = (l: Line): boolean => {
    const k = words(l.text).sort().join(' ') || l.text.toLowerCase();
    if (once.has(k)) return false;
    once.add(k);
    return true;
  };
  const decided = lines.filter((l) => DECIDED.test(l.text) && fresh(l)).slice(0, 8);
  const todo = lines.filter((l) => TO_DO.test(l.text) && fresh(l)).slice(0, 10);
  const typed = lines.filter((l) => l.typed && fresh(l));
  const score = (l: Line): number => {
    const w = words(l.text);
    if (w.length < 3) return 0;
    return w.reduce((n, x) => n + Math.log2(1 + (seen.get(x) ?? 0)), 0) / Math.sqrt(w.length) + (/\d/.test(l.text) ? 1.2 : 0) + (l.text.endsWith('?') ? 0.4 : 0);
  };
  const most = Math.max(3, Math.min(10, Math.round(said.length / 5)));
  const best = new Set(
    said
      .map((l) => ({ l, s: score(l) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.l)
      .filter(fresh)
      .slice(0, most),
  );
  const topics = [...seen].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
  return { topics, points: [...typed, ...said.filter((l) => best.has(l))], decided, todo };
}

const clip = (t: string): string => (t.length > 220 ? `${t.slice(0, 217).trimEnd()}...` : t);
const asLine = (l: Line): string => `- ${l.typed || !l.who ? '' : `${l.who}: `}${clip(l.text)}`;

export async function writeFree(text: string): Promise<string> {
  const lines = readLines(text);
  const { topics, points, decided, todo } = pickOut(lines);
  let main = points.map(asLine).join('\n');
  const talk = lines.map((l) => `${l.who ? `${l.who}: ` : ''}${l.text}`).join('\n');
  if (talk.length > 300 && (await browserAi()) === 'available') {
    try {
      const s = await maker()!.create(OPTIONS);
      const out = await s.summarize(talk.slice(-12_000), { context: 'A call between friends. Keep names, dates and decisions.' });
      s.destroy?.();
      if (out.trim()) main = out.trim().replace(/^\s*[*•-]\s*/gm, '- ');
    } catch {
      // It could not this time: the picked lines are used
    }
  }
  return [
    topics.length ? `Mostly about: ${topics.join(', ')}.` : '',
    main,
    decided.length ? `Decided:\n${decided.map(asLine).join('\n')}` : '',
    todo.length ? `To do:\n${todo.map(asLine).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
