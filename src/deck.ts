// The deck page. Opened with #<game id> inside a room that unlocked the deck; the room page hands it the deck, and
// this page builds that game's table from it. Opened any other way it shows nothing.
import { $, load, soundButton } from './gamekit';
import { connect } from './gamelink';
import { lookButton } from './deck-look';
import type { Deck, DeckGame } from './deck-table';
import type { LeadGame } from './deck-lead';
import type { RowsGame } from './deck-rows';
import { countTime, type DaysGame } from './deck-days';
import { askMe, myself, rate, rateBar, swapMe } from './deck-me';
import { careButtons } from './deck-safe';

const id = location.hash.slice(1);
// The ` key puts everything of the deck away on this screen at once.
addEventListener('keydown', (e) => {
  if (e.code === 'Backquote' && window.parent !== window) {
    document.body.hidden = true;
    window.parent.postMessage({ opi: 'game-away' }, location.origin);
  }
});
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
  } else if (game.type === 'lead') {
    t.classList.add('lead-table');
    t.append(el('div', { class: 'lead', id: 'lead' }));
  } else if (game.type === 'days') {
    t.classList.add('lead-table');
    t.append(el('div', { class: 'lead days', id: 'days' }));
  } else if (game.type === 'rows') {
    const say = (game as RowsGame).say ?? {};
    t.classList.add('lead-table');
    t.append(
      top(game)[0],
      el('div', { class: 'heat', id: 'boards', role: 'group', 'aria-label': say.boards ?? 'Board' }, ...(game as RowsGame).boards.map((b) => button(b.name, { 'data-board': b.id }))),
      el('ol', { class: 'rows', id: 'rows', 'aria-live': 'polite' }),
      el('p', { class: 'said', id: 'rows-more', 'aria-live': 'polite' }),
      el('div', { class: 'modes' }, button('Roll', { class: 'go', id: 'roll' }), button(say.quiet ?? 'Secret roll', { id: 'quiet' }), button(say.gamble ?? 'Double or nothing', { id: 'gamble' }), button(say.next ?? 'Done, next turn', { id: 'next' })),
      el('p', { class: 'said', id: 'points' }),
    );
  }
  // A like, a dislike, and a skip under every plain card
  const d = document.getElementById('deal');
  const said = document.getElementById('deal-text');
  if (d && said && ['cards', 'wheel', 'likely'].includes(game.type)) {
    d.append(rateBar(() => said.textContent ?? ''));
    document.getElementById('skip')?.addEventListener('click', () => rate(said.textContent ?? '', -1), { capture: true });
  }
}
/** A button on the bar. */
function tool(id: string, label: string, path: string, act: () => void): void {
  const b = button('', { class: 'icon', id, title: label, 'aria-label': label });
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  b.addEventListener('click', act);
  document.querySelector('.tools')?.prepend(b);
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
  const how = { ...game.how, steps: game.type === 'lead' || game.type === 'days' ? game.how.steps : [...game.how.steps, 'Long distance (on at the start) gives cards you can do over the call, on camera or by voice. Pick Next to me when you are in one room.'] };
  void import('./howto').then((m) => m.teach(`deck.html#${id}`, how));
  lookButton(deck!.looks);
  if (deck!.sheet && game.id !== deck!.sheet.id && !load<unknown>('deck-agreed', null)) {
    // The sheet comes first: without it a game could bring up something one of you does not want
    $('card-text').textContent = deck!.sheet.text;
    const go = button(deck!.sheet.go, { class: 'go', id: 'to-sheet' });
    go.addEventListener('click', () => window.parent.postMessage({ opi: 'game-open', game: `deck.html#${deck!.sheet!.id}` }, location.origin));
    $('card').append(go);
    return;
  }
  if (deck!.me) {
    const f = deck!.me;
    if (!myself()) {
      $('card').hidden = true;
      await askMe(f);
    }
    tool('me-edit', f.edit, 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5', () => {
      if (!document.getElementById('me')) void askMe(f).then(() => location.reload());
    });
  }
  build(game);
  careButtons(link, deck!.care);
  $('card').hidden = true;
  $('table').hidden = false;
  const far = load<boolean>('deck-far', true) !== false;
  const m = await (game.type === 'cards' ? import('./deck-cards') : game.type === 'dice' ? import('./deck-dice') : game.type === 'wheel' ? import('./deck-wheel') : game.type === 'match' ? import('./deck-match') : game.type === 'pact' ? import('./deck-pact') : game.type === 'lead' ? import('./deck-lead') : game.type === 'rows' ? import('./deck-rows') : game.type === 'days' ? import('./deck-days') : import('./deck-likely'));
  m.run(game as LeadGame & RowsGame & DaysGame, link, far);
  swapMe(link);
  countTime(link);
  link.onDeck((d) => {
    if (d) return;
    $('table').hidden = true;
    $('card').hidden = false;
    $('card-title').textContent = 'Deck';
    $('card-text').textContent = 'There is nothing here.';
  });
});
