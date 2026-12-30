// The deck page. Opened with #<game id> inside a room that unlocked the deck; the room page hands it the deck, and
// this page builds that game's table from it. Opened any other way it shows nothing.
import { $, load, soundButton } from './gamekit';
import { connect } from './gamelink';
import { lookButton } from './deck-look';
import type { Deck, DeckGame } from './deck-table';

const id = location.hash.slice(1);
// Another deck game in the same frame changes only the hash: start again for it
addEventListener('hashchange', () => location.reload());
const el = (tag: string, props: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElement => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
const button = (text: string, props: Record<string, string> = {}) => el('button', { type: 'button', ...props }, text);

/** Where you are (long distance or next to each other), then the row of heats. */
function top(game: DeckGame): HTMLElement[] {
  const row: HTMLElement[] = [el('div', { class: 'far', id: 'far', role: 'group', 'aria-label': 'Where are you' }, button('Long distance', { 'data-far': '1', 'aria-pressed': 'true', title: 'Cards you can do over the call' }), button('Next to me', { 'data-far': '0', 'aria-pressed': 'false', title: 'Cards for when you are in one room' }))];
  if (game.heats?.length) row.push(el('div', { class: 'heat', id: 'heat', role: 'group', 'aria-label': 'How far' }, ...game.heats.map((h) => button(h.name, { 'data-heat': h.id }))));
  return row;
}
function build(game: DeckGame): void {
  const t = $('table');
  const deal = () => el('article', { class: 'deal', id: 'deal', 'aria-live': 'polite' }, el('small', { id: 'deal-kind' }), el('p', { id: 'deal-text' }), el('div', { class: 'answers', id: 'answers', hidden: '' }), el('p', { class: 'said', id: 'said' }));
  if (game.type === 'cards')
    t.append(...top(game), deal(), el('section', { class: 'stakes', id: 'stakes', 'aria-live': 'polite' }), el('div', { class: 'modes', id: 'modes', role: 'group', 'aria-label': 'Pick a card' }, ...(game.modes ?? []).map((m) => button(m.name, { 'data-mode': m.id }))), button('Done, next turn', { class: 'go', id: 'next', hidden: '' }), button('Another card', { class: 'skip', id: 'skip', hidden: '' }));
  else if (game.type === 'dice')
    t.append(
      ...top(game),
      el('div', { class: 'dice', id: 'dice', 'aria-live': 'polite', style: `--n:${game.faces?.length ?? 3}` }, ...(game.faces ?? []).map((f, i) => el('div', { class: 'die', 'data-i': String(i) }, el('small', {}, f), el('b', { id: `d${i}` }, '?')))),
      el('p', { class: 'said', id: 'for' }),
      el('section', { class: 'stakes', id: 'stakes', 'aria-live': 'polite' }),
      button('Roll', { class: 'go', id: 'roll' }),
      button('Done, next turn', { class: 'skip', id: 'next', hidden: '' }),
    );
  else if (game.type === 'wheel')
    t.append(...top(game), el('div', { class: 'wheel-box' }, el('canvas', { class: 'wheel', id: 'wheel', width: '640', height: '640', 'aria-hidden': 'true' }), el('span', { class: 'pin', 'aria-hidden': 'true' })), el('article', { class: 'deal', id: 'deal', 'aria-live': 'polite' }, el('small', { id: 'deal-kind' }), el('p', { id: 'deal-text' })), el('section', { class: 'stakes', id: 'stakes', 'aria-live': 'polite' }), button('Spin', { class: 'go', id: 'spin' }), button('Done, next turn', { class: 'skip', id: 'next', hidden: '' }));
  else if (game.type === 'match') {
    t.classList.add('list');
    t.append(...(game.tags ? [] : top(game)), el('p', { class: 'said', id: 'match-note' }), el('div', { class: 'sets', id: 'sets', role: 'group', 'aria-label': 'Which list' }), el('ol', { class: 'asks', id: 'asks' }), el('section', { class: 'matches', id: 'matches', hidden: '', 'aria-live': 'polite' }), el('div', { class: 'match-foot' }, el('span', { id: 'progress' }), button('Show our matches', { class: 'go', id: 'reveal' })));
    if (game.tags) t.append(button(game.words?.forget ?? '', { class: 'skip', id: 'forget' }));
  } else if (game.type === 'likely') t.append(...top(game), deal(), button('Draw a question', { class: 'go', id: 'draw' }));
  else if (game.type === 'pact') {
    t.classList.add('pact');
    t.append(top(game)[0], el('div', { id: 'pact' }));
  }
}

soundButton();
$('card-text').textContent = 'Opening…';
(window as unknown as { opiGame: unknown }).opiGame = { room: () => null, state: () => ({ open: false }) };
void connect(`deck.html#${id}`).then(async (link) => {
  const deck = link?.deck as Deck | null | undefined;
  const game = deck?.games.find((g) => g.id === id);
  if (!link || !game) {
    $('card-text').textContent = 'There is nothing here.';
    return;
  }
  document.title = game.title;
  $('card-title').textContent = game.title;
  const how = { ...game.how, steps: [...game.how.steps, 'Long distance (on at the start) gives cards you can do over the call, on camera or by voice. Pick Next to me when you are in one room.'] };
  void import('./howto').then((m) => m.teach(`deck.html#${id}`, how));
  lookButton(deck!.looks);
  build(game);
  $('card').hidden = true;
  $('table').hidden = false;
  const far = load<boolean>('deck-far', true) !== false;
  const m = await (game.type === 'cards' ? import('./deck-cards') : game.type === 'dice' ? import('./deck-dice') : game.type === 'wheel' ? import('./deck-wheel') : game.type === 'match' ? import('./deck-match') : game.type === 'pact' ? import('./deck-pact') : import('./deck-likely'));
  m.run(game, link, far);
  link.onDeck((d) => {
    if (d) return;
    $('table').hidden = true;
    $('card').hidden = false;
    $('card-title').textContent = 'Deck';
    $('card-text').textContent = 'There is nothing here.';
  });
});
