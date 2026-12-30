// Stand-ins for the AI companies and the browser's speech engine (tests/ai-notes.mjs, tests/ai-listen.mjs).
import { sleep, waitFor } from './helpers.mjs';

export const shots = 'E:/imp/scratch/watch-party/shots';
// A speech engine that hears what the test says
export const speech = () => {
  window.ears = [];
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start(track) { this.track = !!track; window.ears.push(this); }
    abort() { window.ears = window.ears.filter((x) => x !== this); }
  };
  window.say = (text) => { for (const e of window.ears) e.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] }); return window.ears.length; };
  window.opened = [];
  window.open = (u) => { window.opened.push(u); return null; };
};
export const asked = [];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
export const answer = { reply: 'They talked about Friday.\n- Snacks are needed\nTo do:\n- Kai brings **popcorn**', status: 200 };
const json = (route, body, code = 200) => route.fulfill({ status: code, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
export async function fakeAis(page) {
  await page.context().route(/api\.meta\.ai|api\.openai\.com|generativelanguage\.googleapis\.com|api\.anthropic\.com|api\.groq\.com|openrouter\.ai/, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': r.headers()['access-control-request-headers'] ?? '*' } });
    const u = new URL(r.url());
    const h = await r.allHeaders();
    asked.push({ host: u.host, path: u.pathname, h, body: r.postData() ?? '' });
    const key = h.authorization ?? h['x-api-key'] ?? h['x-goog-api-key'] ?? '';
    if (key.includes('wrong')) return u.host.includes('google') ? json(route, { error: { message: 'API key not valid' } }, 400) : json(route, { error: { message: 'no' } }, 401);
    if (r.method() === 'GET') {
      if (u.host.includes('google')) return json(route, { models: ['gemini-3.6-flash', 'gemini-embedding-1', 'gemini-3.8-flash', 'gemini-3.1-pro'].map((m) => ({ name: `models/${m}` })) });
      if (u.host.includes('anthropic')) return json(route, { data: [{ type: 'model', id: 'claude-sonnet-5-6' }, { type: 'model', id: 'claude-opus-5-6' }], has_more: false });
      if (u.host.includes('groq')) return json(route, { data: ['whisper-large-v3', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b'].map((id) => ({ id })) });
      if (u.host.includes('openrouter')) return json(route, { data: ['openai/gpt-5', 'google/gemma-4-31b-it:free', 'google/gemma-4-31b-it'].map((id) => ({ id })) });
      if (u.host.includes('openai')) return json(route, { data: ['gpt-4o', 'gpt-5', 'gpt-5.4-mini', 'whisper-1'].map((id) => ({ id })) });
      return json(route, { data: ['muse-image-2.0', 'muse-spark-1.1', 'muse-spark-1.3', 'muse-spark-1.3-contributor', 'muse-ember-1.1'].map((id) => ({ id })) });
    }
    await sleep(400);
    if (answer.status !== 200) return json(route, { error: { message: 'x' } }, answer.status);
    if (u.host.includes('google')) return json(route, { candidates: [{ content: { parts: [{ text: 'hidden', thought: true }, { text: answer.reply }] } }] });
    if (u.host.includes('anthropic')) return json(route, { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: answer.reply }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
    return json(route, { choices: [{ message: { content: answer.reply } }] });
  });
}
export const list = (p) => p.$$eval('#notes-list .note p', (e) => e.map((x) => x.textContent));
export const until = async (fn, ms = 8000) => !!(await waitFor(fn, ms, 100));
export const text = (p, s) => p.$eval(s, (e) => e.textContent);
export const connect = async (p, id, key) => {
  if (!(await p.isVisible('#ai-sheet'))) await p.click('#notes-ai');
  await p.click(`#ai-pick [data-ai="${id}"]`);
  await p.fill('#ai-key', key);
  await p.click('#ai-connect');
};
export const KEY = 'test-key-0123456789';

