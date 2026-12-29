// The chess course: short lessons from how a rook moves to mates and forks. Goals of 'do' steps:
//   stars:a7,g7:2   pick up the stars with one piece (the last number is the fewest moves it takes)
//   moves:e2e4,d2d4 any of these moves; mate, check, castle: any move that does that; take:e5: take on that square
//   any             every legal move is fine; line:b3b5,d5d6,a4a6 my move, their answer, my move, and so on
import type { Unit } from './learn';
import { sq, uci, type Chess, type Move } from './chess-engine.ts';

const say = (t: string, text: string, pic?: string) => ({ k: 'say' as const, t, text, pic });
const pick = (q: string, options: string[], ok: number, why: string, pic?: string) => ({ k: 'pick' as const, q, options, ok, why, pic });
const act = (q: string, fen: string, goal: string, why: string) => ({ k: 'do' as const, q, fen, goal, why });

/** Whether a move does what the step asks. The game is the position before the move. */
export function fits(goal: string, game: Chess, m: Move): boolean {
  const [kind, what = ''] = goal.split(':');
  if (kind === 'any') return true;
  if (kind === 'castle') return !!m.castle;
  if (kind === 'take') return m.to === sq(what) && !!game.board[m.to];
  if (kind === 'moves' || kind === 'line') return what.split(',').includes(uci(m));
  const u = game.make(m);
  const ok = game.inCheck() && (kind === 'check' || !game.moves().length);
  game.unmake(m, u);
  return ok;
}

export const UNITS: Unit[] = [
  {
    title: 'The pieces',
    about: 'How each one moves',
    color: '#8fd3ff',
    lessons: [
      {
        id: 'rook',
        title: 'The rook',
        steps: [
          say('The rook goes straight', 'As far as it likes, up, down or sideways. It cannot jump over anything.', '8/8/8/3R4/8/8/8/8 w|d5>d8 d5>h5 d5>d1 d5>a5'),
          act('Pick up the star', '8/8/8/8/8/8/8/R7 w', 'stars:a6:1', 'Straight up, in one go.'),
          act('Both stars, in two moves', '8/8/8/8/8/8/8/R7 w', 'stars:a7,g7:2', 'Up, then across. One long move beats many small ones.'),
          pick('Can this rook reach h4 in one move?', ['Yes', 'No'], 1, 'Its own pawn stands in the way, and a rook cannot jump.', '8/8/8/8/R2P4/8/8/8 w|h4'),
          act('Go around the pawn', '8/8/8/8/R2P4/8/8/8 w', 'stars:h4:3', 'When the short way is shut, go around.'),
        ],
      },
      {
        id: 'bishop',
        title: 'The bishop',
        steps: [
          say('The bishop goes slanting', 'Any distance, always on a slant. So it stays on one colour for the whole game.', '8/8/8/3B4/8/8/8/8 w|d5>a8 d5>g8 d5>a2 d5>h1'),
          act('Pick up the stars', '8/8/8/8/8/8/8/2B5 w', 'stars:g5,d8:2', 'Two slants and you are there.'),
          pick('This bishop is on a dark square. Can it ever reach a light one?', ['Yes', 'No'], 1, 'A slant never changes colour. That is why you start with one of each.', '8/8/8/8/8/8/8/2B5 w|c1'),
          act('Three stars', '8/8/8/8/8/8/8/5B2 w', 'stars:a6,c8,h3:3', 'Along the long slants, from edge to edge.'),
        ],
      },
      {
        id: 'queen',
        title: 'The queen',
        steps: [
          say('The queen does both', 'She moves like a rook and like a bishop. She is the strongest piece, so do not lose her cheaply.', '8/8/8/3Q4/8/8/8/8 w|d5>d8 d5>h5 d5>d1 d5>a5 d5>a8 d5>g8 d5>a2 d5>h1'),
          act('Two stars, two moves', '8/8/8/8/8/8/8/3Q4 w', 'stars:d7,g4:2', 'Straight, then slanting.'),
          act('Three stars, three moves', '8/8/8/8/8/8/8/Q7 w', 'stars:a8,h8,h1:3', 'She crosses the whole board in one move.'),
          pick('Which move can a queen NOT make?', ['Like a knight', 'Like a rook', 'Like a bishop', 'One step, like a king'], 0, 'Only the knight moves in an L. The queen does everything else.'),
        ],
      },
      {
        id: 'king',
        title: 'The king',
        steps: [
          say('The king takes one step', 'In any direction. He is slow, but he is the whole game: lose him and you lose.', '8/8/8/3K4/8/8/8/8 w|d5>d6 d5>e6 d5>e5 d5>e4 d5>d4 d5>c4 d5>c5 d5>c6'),
          act('Walk to the star', '8/8/8/8/8/8/8/4K3 w', 'stars:g3:2', 'A slanting step goes up and sideways at once.'),
          say('He may never step into danger', 'A square that an enemy piece attacks is closed to the king. The rook here guards the whole d line.', '3r4/8/8/8/8/8/8/4K3 w|d1 d2 d8>d1'),
          pick('Where can this king go?', ['e2 or f2 or f1', 'd1', 'd2', 'Nowhere'], 0, 'The d line belongs to the rook. The other squares are free.', '3r4/8/8/8/8/8/8/4K3 w|d1 d2'),
        ],
      },
      {
        id: 'knight',
        title: 'The knight',
        steps: [
          say('The knight moves in an L', 'Two squares one way, then one to the side. It is the only piece that jumps over others.', '8/8/8/3N4/8/8/8/8 w|d5>e7 d5>f6 d5>f4 d5>e3 d5>c3 d5>b4 d5>b6 d5>c7'),
          act('One hop', '8/8/8/8/8/8/PPP5/1N6 w', 'stars:c3:1', 'Right over the pawns.'),
          act('Three stars', '8/8/8/8/8/8/8/1N6 w', 'stars:c3,e4,f6:3', 'Notice: every hop changes the colour of its square.'),
          pick('A knight on a dark square hops once. What colour is it on now?', ['Light', 'Dark', 'It depends'], 0, 'Always the other colour. It helps you count hops.'),
          act('Where does it need two hops?', '8/8/8/8/3N4/8/8/8 w', 'stars:d6:2', 'Two squares ahead takes a knight two hops.'),
        ],
      },
      {
        id: 'pawn',
        title: 'The pawn',
        steps: [
          say('Pawns only go forward', 'One square at a time. From its first square a pawn may go two.', '8/8/8/8/8/8/4P3/8 w|e2>e3 e2>e4'),
          act('Two squares, then one', '8/8/8/8/8/8/4P3/8 w', 'stars:e4,e5:2', 'The double step works only from the start.'),
          say('But they take slanting', 'A pawn never takes what stands in front of it. It takes one step ahead to the side.', '8/8/8/3p1p2/4P3/8/8/8 w|e4>d5 e4>f5'),
          act('Take the black pawn', '8/8/8/3pp3/4P3/8/8/8 w', 'take:d5', 'The pawn in front blocks you; the one to the side is yours.'),
          pick('Can the white pawn move at all?', ['Yes', 'No'], 1, 'It is blocked in front, and there is nothing beside to take.', '8/8/8/4p3/4P3/8/8/8 w|'),
        ],
      },
    ],
  },
  {
    title: 'Taking pieces',
    about: 'What they are worth, and when to trade',
    color: '#ffb37a',
    lessons: [
      {
        id: 'worth',
        title: 'What each is worth',
        steps: [
          say('Count in pawns', 'A pawn is 1. A knight or a bishop is 3. A rook is 5. The queen is 9. The king has no price.'),
          { k: 'pairs', q: 'Match each piece with its worth', pairs: [['Pawn', '1'], ['Knight', '3'], ['Rook', '5'], ['Queen', '9']] },
          pick('You can swap your bishop for a rook. Good idea?', ['Yes', 'No'], 0, 'You give 3 and get 5.'),
          pick('Which is worth more?', ['A queen', 'A rook and a knight'], 0, 'Nine against eight. Close, but the queen wins.'),
          act('Two things to take. Take the bigger one', '6k1/8/8/n2r4/8/8/8/3Q2K1 w', 'take:d5', 'Five beats three.'),
        ],
      },
      {
        id: 'free',
        title: 'Free pieces',
        steps: [
          say('Look before you take', 'If nothing guards a piece, it is free. If something does, you may lose what you took it with.', '6k1/5ppp/8/3r4/8/8/3R1PPP/3R2K1 w|d2>d5'),
          act('Something here is free. Take it', '6k1/5ppp/8/3r4/8/8/3R1PPP/3R2K1 w', 'take:d5', 'Nobody guards the rook.'),
          pick('Should the queen take the knight?', ['Yes', 'No'], 1, 'The pawn on e6 guards it. You would give 9 for 3.', '6k1/5ppp/4p3/3n4/8/8/3Q1PPP/6K1 w|e6>d5'),
          act('One knight is guarded, one is free', '6k1/5ppp/4p3/1n1n4/8/8/1R1R1PPP/6K1 w', 'take:b5', 'The pawn on e6 guards d5, but nobody guards b5.'),
        ],
      },
      {
        id: 'guard',
        title: 'Save your own',
        steps: [
          say('Three ways to save a piece', 'Move it away, guard it with another piece, or take the attacker.'),
          act('Your knight is attacked. Take the attacker', '6k1/5ppp/8/8/3Nr3/8/3Q1PPP/4R1K1 w', 'take:e4', 'The best defence is often to take first.'),
          act('Your rook is attacked by the bishop. Guard is not enough: move it to safety on d1', '6k1/5pp1/7p/8/8/2b5/3R1PPP/6K1 w', 'moves:d2d1', 'A rook for a bishop is a bad trade, so step away. From d1 it also guards the back row.'),
          pick('Your pawn is attacked by a queen and guarded by your own pawn. Worried?', ['No, she would lose 9 for 1', 'Yes, move it at once'], 0, 'A guard by a cheap piece scares off an expensive one.'),
        ],
      },
    ],
  },
  {
    title: 'Check',
    about: 'The king is attacked',
    color: '#ffd75e',
    lessons: [
      {
        id: 'check',
        title: 'Give check',
        steps: [
          say('Check means: your king is attacked', 'The other side has to answer it at once. No other move is allowed.', '4k3/8/8/8/8/8/8/4R1K1 b|e1>e8'),
          act('Give check with the rook', '4k3/8/8/8/8/8/8/R3K3 w', 'check', 'Along the top row, straight at the king.'),
          act('Give check with the knight', '4k3/8/8/8/4N3/8/8/4K3 w', 'check', 'A knight check cannot be blocked: it jumps.'),
          act('Give check with the bishop', '4k3/8/8/8/8/8/4B3/6K1 w', 'check', 'A slant is enough.'),
        ],
      },
      {
        id: 'escape',
        title: 'Get out of check',
        steps: [
          say('Run, block, or take', 'Those are the only three answers to a check. If none works, it is checkmate.'),
          act('Run: move the king out of check', '4k3/8/8/8/8/8/8/r3K3 w', 'any', 'Off the bottom row, and the rook hits nothing.'),
          act('Block: put a piece in between', '4r1k1/8/8/8/8/8/3P1P2/3QKB2 w', 'moves:f1e2', 'The bishop steps in. The queen could too, but she would be lost for a rook.'),
          act('Take the piece that gives check', '4k3/8/8/8/8/5n2/6P1/4K3 w', 'take:f3', 'Attacker gone, check gone.'),
          pick('A knight gives check. Which answer never works?', ['Blocking', 'Running', 'Taking it'], 0, 'There is nothing in between to block.'),
        ],
      },
    ],
  },
  {
    title: 'Checkmate',
    about: 'How games are won',
    color: '#ff8f7f',
    lessons: [
      {
        id: 'mate1',
        title: 'Mate in one',
        steps: [
          say('Checkmate ends the game', 'The king is in check and there is no way out: no square, no block, nothing to take the attacker with.', 'R5k1/5ppp/8/8/8/8/8/6K1 b|a8>g8'),
          act('The king is shut in by his own pawns. Mate him', '6k1/5ppp/8/8/8/8/8/R5K1 w', 'mate', 'The back row mate. It wins more games than any other.'),
          act('One rook holds the row, the other mates', '7k/R7/1R6/8/8/8/8/6K1 w', 'mate', 'Two rooks close the board like a lawn mower.'),
          act('King and rook together', '6k1/R7/6K1/8/8/8/8/8 w', 'mate', 'Your king takes away every square in front of his.'),
        ],
      },
      {
        id: 'mate2',
        title: 'Mate with the queen',
        steps: [
          say('The queen needs a helper', 'Right beside the king she is strong, but he can take her unless a friend guards her.', 'r4rk1/5ppQ/8/6N1/8/8/8/6K1 b|g5>h7'),
          act('Use the knight as the helper', 'r4rk1/5ppp/8/6N1/8/3Q4/8/6K1 w', 'mate', 'The knight guards h7, so the king cannot take her.'),
          act('Four moves into a game. Finish it', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq', 'mate', 'The famous quick mate on f7, guarded by the bishop.'),
          act('King and queen against king', '4k3/8/4K3/8/8/8/8/Q7 w', 'mate', 'Your king holds three squares, the queen does the rest.'),
        ],
      },
      {
        id: 'mate3',
        title: 'Prettier mates',
        steps: [
          act('The king is walled in by his own men', '6rk/6pp/8/4N3/8/8/8/6K1 w', 'mate', 'A smothered mate: only a knight can reach him.'),
          act('Two rooks, three moves', '8/8/8/3k4/R7/1R6/8/6K1 w', 'line:b3b5,d5d6,a4a6,d6d7,b5b7,d7d8,a6a8', 'Row by row, taking turns. This always works.'),
          pick('King in check, no squares, but his bishop can block. Is it mate?', ['Yes', 'No'], 1, 'One way out is enough. Look for all three: run, block, take.'),
        ],
      },
    ],
  },
  {
    title: 'Special moves',
    about: 'Castling, a new queen, and an odd pawn move',
    color: '#c9c4ff',
    lessons: [
      {
        id: 'castle',
        title: 'Castling',
        steps: [
          say('King and rook move together', 'The king goes two squares towards a rook and the rook jumps to his other side. It hides the king and wakes the rook.', '4k3/8/8/8/8/8/5PPP/4K2R w K|e1>g1 h1>f1'),
          act('Castle: move the king two squares', 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq', 'castle', 'Short or long, both are fine here.'),
          pick('Your king already moved and came back. May you castle?', ['Yes', 'No'], 1, 'Once the king or that rook has moved, castling with it is gone.'),
          pick('You are in check. May you castle out of it?', ['Yes', 'No'], 1, 'Not out of check, not through an attacked square, not into check.'),
        ],
      },
      {
        id: 'promote',
        title: 'A new queen',
        steps: [
          say('A pawn that reaches the end changes', 'It becomes a queen, rook, bishop or knight. Nearly always a queen.', '8/4P3/8/8/8/8/8/8 w|e7>e8'),
          act('Make a queen', '8/4P3/8/8/8/6k1/8/4K3 w', 'moves:e7e8q', 'From 1 to 9 in a single step.'),
          act('Now and then a knight is better. Find out why', '8/2q1P1k1/8/8/8/8/8/4K3 w', 'moves:e7e8n', 'Check, and the queen is attacked at the same time.'),
        ],
      },
      {
        id: 'passing',
        title: 'Taking in passing',
        steps: [
          say('En passant', 'A pawn jumps two squares and lands right beside yours. For one move only, you may take it as if it had gone one.', '4k3/8/8/3pP3/8/8/8/4K3 w - d6|e5>d6 d7>d5'),
          act('Black just played d7 to d5. Take it in passing', '4k3/8/8/3pP3/8/8/8/4K3 w - d6', 'moves:e5d6', 'You land behind it, and it is gone.'),
          pick('You did something else instead. Can you still take it in passing next move?', ['Yes', 'No'], 1, 'Right away or never.'),
        ],
      },
    ],
  },
  {
    title: 'When nobody wins',
    about: 'Draws, and how not to spoil a win',
    color: '#9ff0c8',
    lessons: [
      {
        id: 'draws',
        title: 'Stalemate',
        steps: [
          say('No move, but no check', 'If a player has no legal move and is not in check, it is stalemate: a draw. Many won games end like this by mistake.', '7k/5Q2/6K1/8/8/8/8/8 b|h8'),
          pick('Black to move. What is this?', ['Stalemate, a draw', 'Checkmate', 'Just check'], 0, 'Nothing attacks the king, but he has nowhere to go.', '7k/5Q2/6K1/8/8/8/8/8 b|g8 g7 h7'),
          act('Win it. Do not make it a draw', '7k/8/6K1/8/8/8/8/5Q2 w', 'mate', 'Queen to f8 is mate. One square short, on f7, it would be stalemate.'),
          { k: 'pairs', q: 'What ends the game how?', pairs: [['Checkmate', 'A win'], ['No move, no check', 'Stalemate'], ['Same position three times', 'Repetition'], ['Only two kings left', 'Nobody can mate']] },
        ],
      },
    ],
  },
  {
    title: 'The opening',
    about: 'The first ten moves',
    color: '#ffb3c7',
    lessons: [
      {
        id: 'open1',
        title: 'Three rules',
        steps: [
          say('Middle, pieces, king', 'Put a pawn in the middle. Bring out knights and bishops. Castle. That is a good opening, every time.'),
          act('Take a share of the middle', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', 'moves:e2e4,d2d4', 'It holds the centre and lets your pieces out.'),
          act('Bring out a knight and attack the pawn on e5', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq', 'moves:g1f3', 'A piece out, and a threat with it.'),
          act('Now a bishop, to a busy slant', 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq', 'moves:f1c4,f1b5', 'Both are played by champions. And now you can castle.'),
          act('And hide the king', 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq', 'castle', 'Middle, pieces, king: done in four moves.'),
        ],
      },
      {
        id: 'open2',
        title: 'Early mistakes',
        steps: [
          pick('Which is the worst idea early on?', ['The same pawn and queen, again and again', 'A knight to the middle', 'Castling soon'], 0, 'Your other pieces stay asleep, and the queen gets chased.'),
          act('White threatens mate on f7. Stop it', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq', 'moves:g7g6,d8e7,d8f6', 'The pawn to g6 is best: it blocks and chases the queen.'),
          pick('Where do knights usually do more?', ['Near the middle', 'At the edge'], 0, 'In the middle a knight reaches eight squares, at the edge three or four.', '8/8/8/3N4/8/8/8/N7 w|d5>e7 d5>f6 d5>f4 d5>e3 d5>c3 d5>b4 d5>b6 d5>c7 a1>b3 a1>c2'),
        ],
      },
    ],
  },
  {
    title: 'Tricks that win',
    about: 'Two threats with one move',
    color: '#7ff0ee',
    lessons: [
      {
        id: 'fork',
        title: 'The fork',
        steps: [
          say('One piece attacks two', 'They can only save one. Knights are the best at it.', 'r3k3/2N5/8/8/8/8/8/4K3 b|c7>a8 c7>e8'),
          act('Attack king and rook at once', 'r3k3/8/8/3N4/8/8/8/4K3 w', 'moves:d5c7', 'The king has to move, and the rook is yours.'),
          act('Even a pawn can do it', '4k3/8/2n1b3/8/3PP3/8/8/4K3 w', 'moves:d4d5', 'Two pieces attacked by a pawn, and your other pawn guards it.'),
          act('Now with the queen: give check in a way that wins the rook', '4k2r/8/8/8/8/6Q1/8/4K3 w', 'moves:g3e5,g3b8', 'The king has to answer the check, and then the rook in the corner is yours.'),
        ],
      },
      {
        id: 'pin',
        title: 'Pin and skewer',
        steps: [
          say('A pin', 'The piece in front cannot move, because something bigger stands behind it.', '4k3/3r4/8/1B6/8/8/8/6K1 b|b5>e8'),
          act('Pin the rook to its king', '4k3/3r4/8/8/8/8/4B3/6K1 w', 'moves:e2b5', 'The rook may not leave the line, and you take it next.'),
          say('A skewer is a pin turned around', 'The big one stands in front. It has to step aside, and you take what was behind.', '8/8/8/q2k3R/8/8/8/6K1 b|h5>a5'),
          act('Skewer king and queen', '8/8/8/q2k4/8/8/8/6KR w', 'moves:h1h5', 'The king must go, and the queen falls.'),
        ],
      },
      {
        id: 'discover',
        title: 'The hidden attack',
        steps: [
          say('Move one, attack with two', 'A piece steps aside and opens the line for the one behind it. Both threaten something.', '4k3/8/8/4N3/8/8/8/4RK2 w|e1>e8'),
          act('Give check with the rook and attack the queen with the knight', '4k3/q7/8/4N3/8/8/8/4RK2 w', 'moves:e5c6', 'He must answer the check, and the queen is gone.'),
          { k: 'pairs', q: 'Name the trick', pairs: [['One attacks two', 'Fork'], ['Cannot move, king behind', 'Pin'], ['Big one in front', 'Skewer'], ['Step aside, line opens', 'Discovered attack']] },
        ],
      },
    ],
  },
  {
    title: 'The endgame',
    about: 'Few pieces left, and how to win it',
    color: '#a5e887',
    lessons: [
      {
        id: 'end1',
        title: 'Kings come out',
        steps: [
          say('Now the king fights too', 'With the queens gone he is safe in the open. Walk him to the middle and help your pawns.'),
          pick('What wins most endgames?', ['Making a new queen', 'A quick mate with pawns', 'Waiting'], 0, 'A pawn that gets through is worth nine.'),
          act('Run. Black cannot catch this pawn', '8/8/8/P6k/8/8/8/6K1 w', 'line:a5a6,h5g6,a6a7,g6f7,a7a8q', 'The king was too far away. Count the squares before you run.'),
          act('Close him in with king and queen', '8/8/8/8/8/2K5/7Q/k7 w', 'mate', 'Your king guards the queen, so she can go right up to him.'),
          pick('King and one bishop against a king. Who wins?', ['Nobody, it is a draw', 'The side with the bishop'], 0, 'A bishop alone can never mate. Keep a pawn on the board.'),
        ],
      },
    ],
  },
];
