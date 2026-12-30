// "How to play" for every game: the ? button on its bar, or the H key (gamelink.ts). Loaded the first time it opens.
interface How {
  goal: string;
  steps: string[];
  /** Keys and what they do, for a computer. */
  keys?: [string, string][];
}
const HOW: Record<string, How> = {
  'play.html': {
    goal: 'Knock every glowing core off the tower.',
    steps: ['With the camera: pinch your thumb and finger on the band, pull back, then open your hand.', 'With the mouse or a finger: drag the band back and let go.', 'Fewer shots means more stars.'],
    keys: [['R', 'Start the level again']],
  },
  'pool.html': {
    goal: 'Sink all seven of your balls, then the eight.',
    steps: ['Click where you want to aim. The wheel at the side turns the cue a tiny bit at a time.', 'Pull the cue back and let go. Further back is harder.', 'The first ball that drops decides who is solids and who is stripes.', 'Sink the white, or miss your own balls, and the other player puts the white where they like.', 'Sinking the eight early loses the game.'],
    keys: [['R', 'New game']],
  },
  'sketch.html': {
    goal: 'Draw so well that everyone guesses it.',
    steps: ['When it is your turn, pick one of the words and draw it. No letters or numbers.', 'When someone else draws, type what you think it is.', 'Guess early for more points. The one who draws gets points for each right guess.', 'Letters show up one by one if nobody gets it.'],
    keys: [['Enter', 'Send your guess']],
  },
  'land.html': {
    goal: 'Own the most land when the time is up.',
    steps: ['Go out of your land and back in. Everything inside your loop becomes yours.', "Cross someone's line while they are out and they are gone. All their land is yours.", 'Your own line is your weak spot, so keep loops small when someone is near.', 'On a phone, drag a finger to steer.'],
    keys: [['Mouse', 'Steer'], ['Arrows or W A S D', 'Steer']],
  },
  'worms.html': {
    goal: 'Be the longest worm when the time is up.',
    steps: ['Eat the glowing dots to grow.', 'If your head touches another worm, you are out and turn into dots.', 'Curl round the others, or cut in front of them, so they run into you.', 'Going fast costs a little length. On a phone, drag to steer and hold Fast.'],
    keys: [['Mouse', 'Steer'], ['Hold the mouse button or Space', 'Go fast'], ['Arrows or W A S D', 'Steer']],
  },
  'snakes.html': {
    goal: 'Be the first to land on 100.',
    steps: ['Press the die on your turn.', 'A ladder takes you up, a snake takes you down.', 'Roll a six and you go again.', 'You need the exact number to land on 100.'],
  },
  'four.html': {
    goal: 'Get four of your coins in a line.',
    steps: ['Pick a column. Your coin falls to the lowest free place.', 'Across, up or slanting all count.', 'Watch for three in a row on the other side, and block it.'],
  },
  'memory.html': {
    goal: 'Find more pairs than the other player, or use as few tries as you can alone.',
    steps: ['Turn over two cards.', 'If they match, you keep them and go again.', 'If not, remember where they were. They turn back.'],
  },
  'flip.html': {
    goal: 'Have the most coins of your side at the end.',
    steps: ['Put a coin so that theirs are caught in a line between two of yours. They all turn over.', 'You can only play where at least one coin turns. Those places are marked.', 'Corners can never be turned back, so go for them.'],
  },
  'boxes.html': {
    goal: 'Close more boxes than the other player.',
    steps: ['Draw one line between two dots that are next to each other.', 'Whoever draws the fourth side of a box gets it, and goes again.', 'Try not to draw the third side: it gives the box away.'],
  },
  'race.html': {
    goal: 'Finish three laps first.',
    steps: ['Pick a track and race the computer, your friends or the clock.', 'Brake before a bend and speed up out of it. Grass is slow.', 'On a phone, steer on the left and use gas and brake on the right.'],
    keys: [['Arrows or W A S D', 'Drive'], ['R', 'Back on the road']],
  },
  'chess.html': {
    goal: 'Trap the other king so it cannot escape. That is checkmate.',
    steps: ['Never played? Start with Learn: one piece at a time.', 'In Play, press a piece to see where it can go, then press the square.', 'If your king is attacked you have to save it first.', 'The light bulb shows you a good move, and you can take moves back against the computer.'],
  },
  'stocks.html': {
    goal: 'Learn how shares work without risking a rupee.',
    steps: ['Learn has short lessons with a question after each idea.', 'Practise is a made-up market with pretend money. Buy, sell and see what happens.', 'It teaches how things work. It is not advice on what to buy.'],
  },
};

let box: HTMLDialogElement | null = null;
/** A game whose words come from elsewhere hands its how-to in here. */
export function teach(page: string, how: How): void {
  HOW[page] = how;
}
export function showHow(page: string, title: string): void {
  if (box?.open) return box.close();
  const how = HOW[page];
  if (!how) return;
  if (!box) {
    box = document.createElement('dialog');
    box.className = 'how';
    box.setAttribute('aria-labelledby', 'how-title');
    const add = <K extends keyof HTMLElementTagNameMap>(to: HTMLElement, tag: K, text = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      if (text) e.textContent = text;
      to.append(e);
      return e;
    };
    add(box, 'h2', `How to play ${title}`).id = 'how-title';
    add(box, 'p', how.goal).className = 'how-goal';
    const list = add(box, 'ol');
    for (const s of how.steps) add(list, 'li', s);
    if (how.keys && matchMedia('(hover: hover)').matches) {
      const keys = add(box, 'dl');
      for (const [k, does] of [...how.keys, ['F', page === 'sketch.html' ? 'Paint bucket' : 'Full screen'], ['H', 'This help']]) {
        add(keys, 'dt', k);
        add(keys, 'dd', does);
      }
    }
    const ok = add(box, 'button', 'Got it');
    ok.type = 'button';
    ok.className = 'go';
    ok.addEventListener('click', () => box?.close());
    // A press beside it closes it too
    box.addEventListener('click', (e) => e.target === box && box?.close());
    // Escape closes this, not the game around it
    box.addEventListener('keydown', (e) => e.key === 'Escape' && e.stopPropagation());
    document.body.append(box);
  }
  box.showModal();
}
