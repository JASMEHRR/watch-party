// Who is in charge at a table for two: asked at the table, with a nudge towards whoever said they like it, and their
// names put into the cards, so a card never talks about someone nobody can place.
import { myself, themNow } from './deck-me';
import type { GameLink } from './gamelink';

export interface Roles {
  ask: string;
  why?: string;
  /** The words a card uses for each of the two. */
  up: string;
  down: string;
  /** Words that may follow the second name at the start of a line. */
  verbs?: string;
  fits?: string;
}
const who = (link: GameLink, id: string) => (id === link.self.id ? myself() : themNow(id));
const plain = (link: GameLink, id: string) => (id === link.self.id ? link.self.name : link.nameOf(id));
export const callUp = (link: GameLink, id: string): string => who(link, id)?.up || plain(link, id);
export const callDown = (link: GameLink, id: string): string => who(link, id)?.down || plain(link, id);
/** Whoever likes to lead when the other does not; nobody when it is not clear. */
export function likesToLead(link: GameLink, ids: string[]): string {
  const side = (id: string) => who(link, id)?.side ?? '';
  const up = ids.filter((id) => side(id) === 'up');
  if (up.length === 1) return up[0];
  const down = ids.filter((id) => side(id) === 'down');
  return ids.length === 2 && down.length === 1 && !up.length ? (ids.find((id) => id !== down[0]) ?? '') : '';
}
/** One button for each person, the likely one lit. */
export function askLead(link: GameLink, ids: string[], pick: (id: string) => void, hint = ''): HTMLElement {
  const box = document.createElement('div');
  box.className = 'modes ask-lead';
  const best = likesToLead(link, ids);
  for (const id of ids) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: id === best ? 'go' : '' });
    b.append(id === link.self.id ? 'You' : link.nameOf(id));
    if (id === best && hint) b.append(Object.assign(document.createElement('small'), { textContent: hint }));
    b.addEventListener('click', () => pick(id));
    box.append(b);
  }
  return box;
}
/** A card with both names put in. */
export function named(text: string, r: Roles, up: string, down: string): string {
  const s = text
    .replace(new RegExp(`\\b(?:your|the|their) (?:${r.up})\\b(?! names?\\b)`, 'gi'), up)
    .replace(new RegExp(`\\b(?:your|the|their) (?:${r.down})\\b(?! names?\\b)`, 'gi'), down)
    .replace(new RegExp(`(^|[.!?] )(?:${r.up}),`, 'g'), `$1${up},`)
    .replace(new RegExp(`(^|[.!?] )(?:${r.down})(?=,${r.verbs ? `| (?:${r.verbs})\\b` : ''})`, 'g'), `$1${down}`);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
