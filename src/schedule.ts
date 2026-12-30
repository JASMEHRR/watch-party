// Watch parties planned for later: the calendar links and file, the Schedule sheet on the start page, and the list of
// what is coming up. A plan is only a room link with its time in it (#room=...&at=...), so nothing is kept on a server.
export interface Plan {
  id: string;
  title: string;
  /** When it starts, ms. */
  at: number;
  mins: number;
}

const KEY = 'opi-planned';
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const stamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** The next whole hour, as a datetime-local value in this device's time. */
export function nextHourLocal(): string {
  const d = new Date(Date.now() + 3_600_000);
  d.setMinutes(0, 0, 0);
  return localValue(d);
}
function localValue(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "Fri, 2 Jan, 8:00 PM", in the reader's own time. */
export const whenText = (at: number): string =>
  new Date(at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

export function googleCalendar(p: Plan, link: string, text: string): string {
  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', p.title);
  url.searchParams.set('dates', `${stamp(p.at)}/${stamp(p.at + p.mins * 60_000)}`);
  url.searchParams.set('details', `${text}: ${link}`);
  url.searchParams.set('location', link);
  return url.href;
}

/** A calendar file Outlook, Apple Calendar and most others open, with a reminder 10 minutes before. */
export function downloadIcs(p: Plan, link: string, text: string): void {
  const esc = (t: string): string => t.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OnePieceIt//Watch party//EN',
    'BEGIN:VEVENT',
    `UID:${p.id}-${p.at}@onepieceit`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(p.at)}`,
    `DTEND:${stamp(p.at + p.mins * 60_000)}`,
    `SUMMARY:${esc(p.title)}`,
    `DESCRIPTION:${esc(`${text}: ${link}`)}`,
    `URL:${link}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(p.title)}`,
    'TRIGGER:-PT10M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'watch-party.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** The time in an invite link, while the party is still ahead. */
export function plannedStart(): number | null {
  const at = Number(new URLSearchParams(location.hash.slice(1)).get('at'));
  return Number.isFinite(at) && at > Date.now() && at < Date.now() + 5 * 365 * 86_400_000 ? at : null;
}

const linkOf = (p: Plan): string => `${location.origin}${location.pathname}#room=${p.id}&at=${p.at}`;

/** Plans kept on this device, soonest first. They go six hours after they end. */
function load(): Plan[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(v)) return [];
    return v
      .filter((p): p is Plan => !!p && typeof p.id === 'string' && typeof p.title === 'string' && Number.isFinite(p.at) && Number.isFinite(p.mins))
      .filter((p) => p.at + (p.mins + 360) * 60_000 > Date.now())
      .sort((a, b) => a.at - b.at);
  } catch {
    return [];
  }
}
function save(list: Plan[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Storage full or blocked: the link still works, the list just does not remember it.
  }
}

export interface ScheduleNeeds {
  newRoom(name: string): string;
  isRoomId(id: string): boolean;
  inviteText: string;
}

export function startSchedule(needs: ScheduleNeeds): { renderPlans(show: boolean): void } {
  const sheet = $<HTMLDialogElement>('plan-sheet');
  const form = $<HTMLFormElement>('plan-form');
  const name = $<HTMLInputElement>('plan-name');
  const when = $<HTMLInputElement>('plan-when');
  const long = $<HTMLSelectElement>('plan-long');
  const note = $('plan-note');
  const linkBox = $<HTMLInputElement>('plan-link');
  let now: Plan | null = null;
  let shown = false;

  const showMade = (p: Plan): void => {
    now = p;
    form.hidden = true;
    $('plan-made').hidden = false;
    $('plan-title').textContent = p.title;
    $('plan-lead').textContent = `${whenText(p.at)}. Send the link; it opens the room, and says when it starts.`;
    const link = linkOf(p);
    const text = `${p.title}, ${whenText(p.at)}. ${needs.inviteText}: ${link}`;
    linkBox.value = link;
    $('plan-status').textContent = '';
    $<HTMLAnchorElement>('plan-whatsapp').href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    $<HTMLAnchorElement>('plan-email').href = `mailto:?subject=${encodeURIComponent(p.title)}&body=${encodeURIComponent(text)}`;
    $<HTMLAnchorElement>('plan-gcal').href = googleCalendar(p, link, needs.inviteText);
  };
  const openNew = (): void => {
    now = null;
    form.hidden = false;
    $('plan-made').hidden = true;
    $('plan-title').textContent = 'Schedule a watch party';
    $('plan-lead').textContent = 'Pick a time and get a link to send now.';
    note.textContent = '';
    name.value = $<HTMLInputElement>('room-name-input').value.trim();
    when.value = nextHourLocal();
    when.min = localValue(new Date());
    sheet.showModal();
    name.focus();
  };
  $('plan-btn').addEventListener('click', openNew);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const at = new Date(when.value).getTime();
    if (!Number.isFinite(at) || at < Date.now() - 60_000) {
      note.textContent = 'Pick a time that is still ahead.';
      when.focus();
      return;
    }
    const typed = name.value.trim();
    const p: Plan = { id: needs.newRoom(typed), title: typed || 'Watch party', at, mins: Number(long.value) || 120 };
    save([...load(), p]);
    renderPlans(shown);
    showMade(p);
  });
  $('plan-copy').addEventListener('click', () => {
    navigator.clipboard.writeText(linkBox.value).then(
      () => ($('plan-status').textContent = 'Copied. Paste it in a chat with your friends.'),
      () => {
        linkBox.select();
        $('plan-status').textContent = 'Selected. Press Ctrl+C (Cmd+C on a Mac) to copy it.';
      },
    );
  });
  $('plan-ics').addEventListener('click', () => now && downloadIcs(now, linkOf(now), needs.inviteText));

  function renderPlans(show: boolean): void {
    shown = show;
    const list = show ? load().filter((p) => needs.isRoomId(p.id)) : [];
    $('planned').hidden = !list.length;
    $('planned-list').replaceChildren(
      ...list.map((p) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.className = 'recent-room';
        a.href = linkOf(p);
        const title = Object.assign(document.createElement('span'), { className: 'recent-title', textContent: p.title });
        const sub = Object.assign(document.createElement('span'), { className: 'recent-sub', textContent: whenText(p.at) });
        a.append(title, sub);
        a.addEventListener('click', (e) => {
          e.preventDefault();
          location.hash = `room=${p.id}&at=${p.at}`;
          location.reload();
        });
        const button = (icon: string, label: string, go: () => void): HTMLButtonElement => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'recent-forget';
          b.dataset.icon = icon;
          b.title = label;
          b.setAttribute('aria-label', `${label}: ${p.title}`);
          b.addEventListener('click', go);
          return b;
        };
        li.append(
          a,
          button('link', 'Send the link', () => {
            showMade(p);
            sheet.showModal();
          }),
          button('x', 'Cancel this plan', () => {
            if (!confirm(`Cancel "${p.title}"? It goes from this list. Tell anyone you already sent the link to.`)) return;
            save(load().filter((q) => q.id !== p.id));
            renderPlans(shown);
          }),
        );
        return li;
      }),
    );
  }
  return { renderPlans };
}
