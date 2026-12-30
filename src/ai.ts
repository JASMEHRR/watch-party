// What writes your notes. Free from the start: the writer in the page (freenotes.ts). Or you bring an AI with your own
// key: Gemini, Groq and OpenRouter have free ones; Muse (Meta), Claude and ChatGPT bill the key. The key is kept
// in this browser and goes only to the company it came from, straight from the page. OnePieceIt has no server in between.

export type AiId = 'free' | 'groq' | 'openrouter' | 'muse' | 'gemini' | 'claude' | 'chatgpt';
export interface AiLink {
  id: AiId;
  key: string;
  model: string;
  /** Every model this key can use, best pick first. */
  models: string[];
}
export interface AiKind {
  id: AiId;
  name: string;
  /** Where a key is made, and the app where notes can be pasted without one. */
  keys: string;
  app: string;
  /** What it costs and what the company does with it, in one line. */
  fine: string;
  /** Costs nothing to use. */
  free?: true;
}
export const AIS: AiKind[] = [
  { id: 'free', name: 'Free notes', keys: '', app: '', fine: '', free: true },
  { id: 'muse', name: 'Muse', keys: 'https://dev.meta.ai/', app: 'https://www.meta.ai/', fine: 'Meta bills your key for what you use, and decides which countries can make one.' },
  { id: 'gemini', name: 'Gemini', keys: 'https://aistudio.google.com/apikey', app: 'https://gemini.google.com/app', fine: 'Has a free plan. On the free plan, Google may use what you send to improve its products.', free: true },
  { id: 'groq', name: 'Groq', keys: 'https://console.groq.com/keys', app: 'https://chatgpt.com/', fine: 'Has a free plan with a daily limit, and is very quick.', free: true },
  { id: 'openrouter', name: 'OpenRouter', keys: 'https://openrouter.ai/settings/keys', app: 'https://chatgpt.com/', fine: 'Only its free models are offered here. Whoever runs a free model may keep what you send.', free: true },
  { id: 'claude', name: 'Claude', keys: 'https://platform.claude.com/settings/keys', app: 'https://claude.ai/new', fine: 'Anthropic bills your key for what you use.' },
  { id: 'chatgpt', name: 'ChatGPT', keys: 'https://platform.openai.com/api-keys', app: 'https://chatgpt.com/', fine: 'OpenAI bills your key for what you use. A ChatGPT plan does not include a key.' },
];
export const FREE: AiLink = { id: 'free', key: '', model: '', models: [] };
export const aiKind = (id: AiId): AiKind => AIS.find((a) => a.id === id)!;

/** Something went wrong, already said in plain words. */
export class AiError extends Error {}

const KEY = 'opi-ai';
const WAIT_MS = 120_000;

/** The connected AI: kept on this device, or only until the tab closes. */
export function loadAi(): AiLink | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const v = JSON.parse(store.getItem(KEY) ?? 'null') as Partial<AiLink> | null;
      if (v && AIS.some((a) => a.id === v.id) && typeof v.key === 'string' && v.key && typeof v.model === 'string' && v.model)
        return { id: v.id!, key: v.key, model: v.model, models: Array.isArray(v.models) ? v.models.filter((m) => typeof m === 'string') : [v.model] };
    } catch {
      // unreadable: as if nothing was connected
    }
  }
  return null;
}
/** Is the key kept after the tab closes? */
export const aiKept = (): boolean => localStorage.getItem(KEY) !== null;
export function saveAi(link: AiLink | null, keep = true): void {
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
  if (link) (keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(link));
}

/** Version numbers in a name, for newest first: gemini-3.8-flash is newer than gemini-3.6-flash. */
const version = (id: string): number => {
  const m = /(\d+)(?:\.(\d+))?/.exec(id);
  return m ? Number(m[1]) * 1000 + Number(m[2] ?? 0) : 0;
};
const USABLE: Record<AiId, RegExp> = {
  free: /^$/,
  groq: /^(?!.*(whisper|guard|tts|orpheus|compound)).+$/i,
  openrouter: /^[^~].*:free$/,
  muse: /^muse-(spark|wonder|ember)-\d+(\.\d+)?$/,
  gemini: /^gemini-\d+(\.\d+)?-(flash|flash-lite|pro)$/,
  claude: /^claude-/,
  chatgpt: /^gpt-\d+(\.\d+)?(-mini)?$/,
};
const FIRST: Record<AiId, RegExp> = {
  free: /^$/,
  groq: /gpt-oss-120b$/,
  openrouter: /nemotron-[\d.]+-super|gemma-4-31b/,
  muse: /^muse-spark-/,
  gemini: /^gemini-[\d.]+-flash$/,
  claude: /^claude-opus-5-6$/,
  chatgpt: /-mini$/,
};
/** The models worth offering, best pick first. */
export function pickModels(id: AiId, all: string[]): string[] {
  const usable = all.filter((m) => USABLE[id].test(m));
  const first = (m: string): number => (FIRST[id].test(m) ? 1 : 0);
  // Claude's own list is already newest first
  return usable.sort((a, b) => first(b) - first(a) || (id === 'claude' ? 0 : version(b) - version(a)));
}

function says(name: string, status: number): string {
  if (status === 401) return `${name} does not know this key. Copy it again, all of it.`;
  if (status === 402) return `${name} says this key has no credit left.`;
  if (status === 403) return `${name} does not let this key in. It may not be open in your country, or the key may be limited.`;
  if (status === 404) return `${name} does not have this model any more. Pick another one.`;
  if (status === 413) return `That is too much for ${name} in one go.`;
  if (status === 429) return `${name} says this key is out of credit or has done too much for now. Wait a minute, or pick another model.`;
  if (status >= 500) return `${name} is having trouble right now. Try again in a minute.`;
  return `${name} did not accept that (${status}).`;
}
async function call(name: string, url: string, headers: Record<string, string>, body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(WAIT_MS),
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new AiError(`${name} did not answer. Check your internet and try again.`);
  }
  if (!res.ok) {
    // Google answers 400, not 401, for a key it does not know
    const why = res.status === 400 ? await res.text().catch(() => '') : '';
    throw new AiError(says(name, /API_KEY_INVALID|API key not valid/i.test(why) ? 401 : res.status));
  }
  try {
    return await res.json();
  } catch {
    throw new AiError(`${name} sent something unreadable. Try again.`);
  }
}

async function claude<T>(go: (lib: typeof import('./claude')) => Promise<import('./claude').Outcome<T>>): Promise<T> {
  let lib: typeof import('./claude');
  try {
    lib = await import('./claude');
  } catch {
    throw new AiError('The part that talks to Claude did not load. Check your internet and try again.');
  }
  const r = await go(lib);
  if ('ok' in r) return r.ok;
  throw new AiError(r.status ? says('Claude', r.status) : 'Claude did not answer. Check your internet and try again.');
}

const OPENAI_LIKE: Partial<Record<AiId, string>> = { groq: 'https://api.groq.com/openai/v1', openrouter: 'https://openrouter.ai/api/v1', muse: 'https://api.meta.ai/v1', chatgpt: 'https://api.openai.com/v1' };
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';

/** Checks the key by asking what it can use. Costs nothing. */
export async function connectAi(id: AiId, typed: string): Promise<AiLink> {
  const { name } = aiKind(id);
  const key = typed.trim();
  if (!/^[\x21-\x7e]{12,400}$/.test(key)) throw new AiError('That does not look like a whole key. Copy it again.');
  let all: string[];
  if (id === 'claude') {
    all = await claude((lib) => lib.claudeModels(key));
  } else if (id === 'gemini') {
    const v = (await call(name, `${GEMINI}/models?pageSize=1000`, { 'x-goog-api-key': key })) as { models?: { name?: string }[] };
    all = (v.models ?? []).map((m) => String(m.name ?? '').replace(/^models\//, ''));
  } else {
    // OpenRouter shows its models to anyone, so the key is asked about first
    if (id === 'openrouter') await call(name, `${OPENAI_LIKE[id]}/key`, { Authorization: `Bearer ${key}` });
    const v = (await call(name, `${OPENAI_LIKE[id]}/models`, { Authorization: `Bearer ${key}` })) as { data?: { id?: string }[] };
    all = (v.data ?? []).map((m) => String(m.id ?? ''));
  }
  const models = pickModels(id, all);
  if (!models.length) throw new AiError(`The key works, but ${name} gives it no model that can write notes.`);
  return { id, key, model: models[0], models };
}

/** Asks the AI and gives back what it wrote. */
export async function askAi(link: AiLink, system: string, text: string): Promise<string> {
  if (link.id === 'free') {
    const made = await import('./freenotes').then((m) => m.writeFree(text)).catch(() => null);
    if (made === null) throw new AiError('The note writer did not load. Check your internet and try again.');
    if (!made) throw new AiError('There is not enough here to write notes from yet.');
    return made;
  }
  const { name } = aiKind(link.id);
  let out = '';
  if (link.id === 'claude') {
    const said = await claude((lib) => lib.claudeWrite(link.key, link.model, system, text));
    if (said === null) throw new AiError('Claude would not write notes about this.');
    out = said;
  } else if (link.id === 'gemini') {
    const v = (await call(name, `${GEMINI}/models/${encodeURIComponent(link.model)}:generateContent`, { 'x-goog-api-key': link.key }, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text }] }],
    })) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    out = (v.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  } else {
    const v = (await call(name, `${OPENAI_LIKE[link.id]}/chat/completions`, { Authorization: `Bearer ${link.key}` }, {
      model: link.model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: text }],
    })) as { choices?: { message?: { content?: string | null } }[] };
    out = v.choices?.[0]?.message?.content ?? '';
  }
  if (typeof out !== 'string' || !out.trim()) throw new AiError(`${name} sent back nothing. Try again.`);
  return out.trim();
}
