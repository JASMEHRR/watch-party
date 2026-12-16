// Settings shared by the popup and the effect runner, kept in chrome.storage.local.
import { FREE_FX, isFxId, isFxQuality, isHandSign, type FxId, type FxQuality, type HandSign, isTrailStyle, type TrailStyle } from '../../src/fx';

export interface ExtSettings {
  /** Effects on for new camera starts. */
  on: boolean;
  effect: FxId;
  /** The hand sign that vanishes you, or null for none. */
  hand: HandSign | null;
  trail: boolean;
  /** Which trail look: coloured copies or neon outlines. */
  trailStyle: TrailStyle;
  /** The wire shape over your hand (Pro). */
  figure: boolean;
  quality: FxQuality;
  /** A Pro code that was checked against the list: its body and when it runs out (null: never). */
  pro: { code: string; until: number | null } | null;
}

export const DEFAULTS: ExtSettings = { on: true, effect: 'crows', hand: 'Combo', trail: false, trailStyle: 'ghost', figure: false, quality: 'auto', pro: null };
const KEY = 'opiFx';

export function clean(raw: unknown): ExtSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pro = r.pro as ExtSettings['pro'];
  return {
    on: typeof r.on === 'boolean' ? r.on : DEFAULTS.on,
    effect: isFxId(r.effect) ? r.effect : DEFAULTS.effect,
    hand: r.hand === null ? null : isHandSign(r.hand) ? r.hand : DEFAULTS.hand,
    trail: r.trail === true,
    trailStyle: isTrailStyle(r.trailStyle) ? r.trailStyle : 'ghost',
    figure: r.figure === true,
    quality: isFxQuality(r.quality) ? r.quality : DEFAULTS.quality,
    pro:
      pro && typeof pro.code === 'string' && (pro.until === null || typeof pro.until === 'number')
        ? { code: pro.code, until: pro.until }
        : null,
  };
}

export async function load(): Promise<ExtSettings> {
  const got = await chrome.storage.local.get(KEY);
  return clean(got[KEY]);
}

export async function save(s: ExtSettings): Promise<void> {
  await chrome.storage.local.set({ [KEY]: s });
}

export function onChange(fn: (s: ExtSettings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) fn(clean(changes[KEY].newValue));
  });
}

export const proOn = (s: ExtSettings): boolean => !!s.pro && (s.pro.until === null || s.pro.until > Date.now());

/** The effect to play: a Pro one falls back to Crows without Pro. */
export const allowed = (s: ExtSettings, fx: FxId): FxId => (proOn(s) || FREE_FX.includes(fx) ? fx : 'crows');
