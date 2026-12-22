// The front page. The inline script in index.html decides whether it shows (first visit, no room in the link), so it
// is there before anything else loads. This moves the evening along with the scroll and opens the start page.
import { Scenery, type SceneId } from './scenery';

const root = document.documentElement;
const page = document.getElementById('landing')!;
const BEEN = 'opi-been';

const clamp = (v: number) => Math.max(0, Math.min(1, v));
let queued = false;
function evening(): void {
  queued = false;
  const far = page.scrollHeight - page.clientHeight;
  const at = far > 0 ? clamp(page.scrollTop / far) : 0;
  // Daylight through the first screens, the sun down by the middle, night for the last third.
  const night = clamp((at - 0.52) / 0.24);
  page.style.setProperty('--veil', clamp(page.scrollTop / (page.clientHeight * 0.8)).toFixed(3));
  page.style.setProperty('--sail', at.toFixed(4));
  page.style.setProperty('--dusk', (clamp((at - 0.16) / 0.26) * (1 - night * 0.9)).toFixed(3));
  page.style.setProperty('--night', night.toFixed(3));
  page.style.setProperty('--moon', clamp((at - 0.9) / 0.09).toFixed(3));
}
page.addEventListener(
  'scroll',
  () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(evening);
  },
  { passive: true },
);
addEventListener('resize', evening);

function leave(focus: string): void {
  root.classList.remove('landing-on');
  video.pause();
  try {
    localStorage.setItem(BEEN, '1');
  } catch {
    // Private window: the front page just shows again next time.
  }
  scrollTo(0, 0);
  document.getElementById(focus)?.focus();
}
// ---------- Try the views: a small window onto the same moving scenes the rooms have ----------
const VIEWS: [SceneId, string][] = [
  ['isles', 'Sky isles'],
  ['deep', 'Deep below'],
  ['night', 'Northern lights'],
  ['storm', 'Storm watch'],
  ['straw', 'Straw hat'],
  ['map', 'Treasure map'],
  ['voyage', 'Grand voyage'],
];
const pane = document.getElementById('ld-window')!;
let paneSeen = false;
let pick = 0;
let picked = false;
const view = new Scenery(pane.querySelector('canvas')!, { busy: () => !paneSeen || !root.classList.contains('landing-on'), calm: () => localStorage.getItem('opi-calm') === 'on', inRoom: () => false, landing: true }, pane);
const names = VIEWS.map(([, name], i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.addEventListener('click', () => {
    picked = true;
    choose(i);
  });
  return b;
});
document.getElementById('ld-view-names')!.append(...names);
function choose(i: number): void {
  pick = i;
  view.set(VIEWS[i][0]);
  names.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
}
choose(0);
new IntersectionObserver((seen) => (paneSeen = seen.some((s) => s.isIntersecting)), { root: page }).observe(pane);
// It wanders through them until someone picks one
window.setInterval(() => paneSeen && !picked && choose((pick + 1) % VIEWS.length), 6000);

const video = document.getElementById('ld-video') as HTMLVideoElement;
page.addEventListener('click', (e) => {
  const spot = (e.target as HTMLElement).closest<HTMLElement>('[data-to]')?.dataset.to;
  if (!spot) return;
  document.getElementById(spot)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  void video.play().catch(() => undefined);
});
page.addEventListener('click', (e) => {
  const to = (e.target as HTMLElement).closest<HTMLElement>('[data-go]')?.dataset.go;
  if (!to) return;
  leave(to === 'join' ? 'join-input' : 'name-input');
  if (to === 'pro') document.getElementById('lobby-pro-btn')?.click();
});
document.getElementById('tour-btn')?.addEventListener('click', () => {
  root.classList.add('landing-on');
  page.scrollTop = 0;
  evening();
});
// A room link pasted into the same tab goes to the room, not here.
addEventListener('hashchange', () => {
  if (/room=|tv=|pro=/.test(location.hash)) root.classList.remove('landing-on');
});
evening();
