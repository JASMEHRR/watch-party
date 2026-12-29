// Claude, through Anthropic's own library. Fetched only when someone uses Claude for their notes (ai.ts).
import Anthropic from '@anthropic-ai/sdk';

const WAIT_MS = 120_000;
/** What went wrong: an answer with a status, or no answer at all (0). */
export interface Trouble {
  status: number;
}
export type Outcome<T> = { ok: T } | Trouble;

async function run<T>(key: string, go: (client: Anthropic) => Promise<T>): Promise<Outcome<T>> {
  try {
    // The key belongs to the person using this browser, so using it here shows it to nobody else
    return { ok: await go(new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, timeout: WAIT_MS })) };
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionError) return { status: 0 };
    if (e instanceof Anthropic.APIError && e.status) return { status: /credit balance/i.test(e.message) ? 402 : e.status };
    return { status: 0 };
  }
}
export const claudeModels = (key: string): Promise<Outcome<string[]>> => run(key, async (c) => (await c.models.list({ limit: 100 })).data.map((m) => m.id));

/** What Claude wrote, or null when it declined. */
export const claudeWrite = (key: string, model: string, system: string, text: string): Promise<Outcome<string | null>> =>
  run(key, async (c) => {
    const ask = { model, max_tokens: 16000, system, messages: [{ role: 'user' as const, content: text }] };
    // The newest models can hand a request they decline to another Claude model; older ones do not know the option
    const r = /^claude-(opus-5|fable-5|sonnet-5-[56])/.test(model)
      ? await c.beta.messages.create({ ...ask, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await c.messages.create(ask);
    if (r.stop_reason === 'refusal') return null;
    let said = '';
    for (const b of r.content) if (b.type === 'text') said += b.text;
    return said;
  });
