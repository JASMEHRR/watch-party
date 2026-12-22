// The front page. The inline script in index.html decides whether it shows (first visit, no room in the link), so it
// is there before anything else loads. This moves the evening along with the scroll and opens the start page.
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
  try {
    localStorage.setItem(BEEN, '1');
  } catch {
    // Private window: the front page just shows again next time.
  }
  scrollTo(0, 0);
  document.getElementById(focus)?.focus();
}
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
