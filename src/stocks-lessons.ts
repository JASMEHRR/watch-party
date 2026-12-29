// The stocks course: how it all works, in plain words, with pretend money. It never says what to buy.
import type { Unit } from './learn';

const say = (t: string, text: string, pic?: string) => ({ k: 'say' as const, t, text, pic });
const pick = (q: string, options: string[], ok: number, why: string, pic?: string) => ({ k: 'pick' as const, q, options, ok, why, pic });
const pairs = (q: string, list: [string, string][]) => ({ k: 'pairs' as const, q, pairs: list });

export const UNITS: Unit[] = [
  {
    title: 'What a share is',
    about: 'A small piece of a company',
    color: '#8fd3ff',
    lessons: [
      {
        id: 'share',
        title: 'A piece of the shop',
        steps: [
          say('A share is a slice', 'Cut a company into 100 equal pieces and each piece is a share. Hold 10, and 10 percent of it is yours.', 'pie:10,90'),
          pick('A company has 1,000 shares. You own 50. How much of it is yours?', ['5 percent', '50 percent', 'Half a percent'], 0, '50 out of 1,000 is 5 out of 100.', 'pie:5,95'),
          say('Why companies sell shares', 'To get money for growing: a new factory, more shops. They do not pay it back like a loan. The buyers share in what happens next, good or bad.'),
          pick('The company does badly. What can a shareholder lose?', ['What they paid for the shares', 'Nothing, it is safe', 'Their house'], 0, 'The shares can fall to zero, but not below. You never owe the company more.'),
        ],
      },
      {
        id: 'earn',
        title: 'Two ways to earn',
        steps: [
          say('The price can go up', 'Buy at ₹100, sell at ₹130, and you gained ₹30. If it falls to ₹70 you lost ₹30. Nobody knows beforehand.', 'line:100,104,99,108,115,111,121,130'),
          say('Some pay you while you wait', 'A company with a good year may hand part of the profit to its owners. That is a dividend. It can stop at any time.'),
          pairs('Match the words', [['Share', 'A piece of a company'], ['Dividend', 'Profit paid to owners'], ['Shareholder', 'Someone who owns shares']]),
          pick('You bought at ₹200. Today it is ₹250 and you still hold it. Have you made ₹50?', ['Only on paper, until you sell', 'Yes, it is in your bank'], 0, 'Tomorrow it may be ₹180. The gain is real once you sell.'),
        ],
      },
      {
        id: 'price',
        title: 'Why prices move',
        steps: [
          say('More buyers than sellers', 'If more people want to buy than sell, the price climbs until enough are willing to sell. The other way round, it falls.'),
          pick('A company says it sold far more than anyone expected. What usually happens?', ['The price rises', 'The price falls', 'Nothing ever'], 0, 'More people want a piece now.'),
          pick('Profit went up, and the price still fell. How can that be?', ['People had expected even more', 'It is a mistake'], 0, 'The price already holds what everyone expects. Surprises move it.'),
          { k: 'do' as const, q: 'Tap the day the bad news came', task: 'tap', data: '100,102,101,104,106,105,91,90,92,91', answer: 6, why: 'From 105 to 91 in one day. That is what a bad surprise looks like.' },
        ],
      },
    ],
  },
  {
    title: 'Where it happens',
    about: 'Exchanges, brokers and accounts',
    color: '#c9c4ff',
    lessons: [
      {
        id: 'exchange',
        title: 'The market place',
        steps: [
          say('An exchange brings them together', 'Buyers and sellers do not meet. The exchange matches them. In India the two big ones are the NSE and the BSE, both in Mumbai.'),
          say('You need two things', 'A broker, who passes your orders to the exchange, and a demat account, where your shares are kept, much like money in a bank.'),
          pairs('Who does what?', [['Exchange', 'Matches buyers and sellers'], ['Broker', 'Passes on your order'], ['Demat account', 'Keeps your shares'], ['SEBI', 'Makes and guards the rules']]),
          pick('When you buy a share on the exchange, who gets your money?', ['Whoever sold it to you', 'The company'], 0, 'The company got its money long ago, when the shares were first sold.'),
        ],
      },
      {
        id: 'orders',
        title: 'Two kinds of order',
        steps: [
          say('Market order: now', 'You buy or sell at once, at whatever the price is. Quick, but in a wild moment the price may not be the one you saw.'),
          say('Limit order: my price', 'You name the price. It happens only at that price or a better one. It may also never happen.'),
          pick('The price is ₹210. You want to pay ₹200 at most. What do you use?', ['A limit order at ₹200', 'A market order'], 0, 'It waits until someone sells at ₹200 or less.', 'line:204,207,205,209,212,210'),
          pick('Your limit to buy is ₹200. The price goes from ₹210 to ₹260. What happens?', ['Nothing, you did not buy', 'You bought at ₹200', 'You bought at ₹260'], 0, 'That is the price of waiting: it can run away without you.', 'line:210,214,222,231,247,260'),
          pick('Which one always goes through at once while the market is open and people trade?', ['Market order', 'Limit order'], 0, 'It takes the price there is.'),
        ],
      },
    ],
  },
  {
    title: 'Many at once',
    about: 'Index, funds, and not one basket',
    color: '#9ff0c8',
    lessons: [
      {
        id: 'index',
        title: 'What an index is',
        steps: [
          say('A thermometer for the market', 'An index follows a fixed list of companies and gives one number. The Nifty 50 follows 50 big Indian companies, the Sensex 30.'),
          pick('The Nifty 50 rose 1 percent today. What do you know?', ['Those 50 went up on the whole', 'Every share went up', 'Your share went up'], 0, 'Some of them will have fallen. The index tells you about the group.'),
          say('You can buy the whole list', 'An index fund holds everything on the list, so one purchase gives you a little of each. If it trades like a share, it is called an ETF.'),
          pairs('Match them', [['Index', 'A number for a group'], ['Index fund', 'Holds the whole list'], ['ETF', 'A fund traded like a share']]),
        ],
      },
      {
        id: 'basket',
        title: 'Not one basket',
        steps: [
          say('One company can go to zero', 'Even a famous one. If all your money is in it, all of it is gone. Spread over many, one failure is a scratch.'),
          { k: 'do' as const, q: 'Split ₹10,000 so that one company failing costs you at most ₹2,500', task: 'split', most: 2500, why: 'Whichever one fails, at least three quarters is still there.' },
          pick('You hold five shares, all of them banks. Well spread?', ['No, they can fall together', 'Yes, five is plenty'], 0, 'One rule for banks hits all five. Different kinds of business matter more than the number.'),
          pick('Does spreading protect you when the whole market falls?', ['No, not from that', 'Yes, always'], 0, 'It saves you from one company, not from all falling at once. Only time and money kept aside help there.'),
        ],
      },
    ],
  },
  {
    title: 'Risk',
    about: 'What can go wrong, and how much',
    color: '#ffb37a',
    lessons: [
      {
        id: 'risk',
        title: 'Up and down',
        steps: [
          say('More possible gain, more possible loss', 'They come together. A share that can double can also halve. Nobody gives away the first without the second.'),
          pick('Which of these two swings more?', ['The first', 'The second'], 1, 'The second jumps around far more, even if both end in the same place.', 'two:100,101,103,102,104,105,106,108|100,112,92,118,88,121,96,108'),
          pick('A share fell 50 percent. How much must it rise to be back?', ['100 percent', '50 percent', '75 percent'], 0, '₹100 to ₹50 is half gone. From ₹50 back to ₹100 it has to double.', 'line:100,92,80,66,50'),
          say('Falls are normal', 'Now and then whole markets drop by a third or more, and it can take years to come back. Anyone who needs the money in between has to sell low.'),
        ],
      },
      {
        id: 'when',
        title: 'Money you may need',
        steps: [
          say('First, a cushion', 'Money for rent, fees and surprises does not belong in shares. Many people keep several months of costs in the bank first.'),
          pick('Which money should not go into shares?', ['Next month’s college fee', 'Money not needed for ten years'], 0, 'If the market is down next month, the fee is still due.'),
          pick('Buying shares with borrowed money is dangerous because...', ['you owe the loan even if they fall', 'it is slow', 'shares cost more then'], 0, 'The loan and its interest stay, whatever happens to the price.'),
        ],
      },
      {
        id: 'mind',
        title: 'Your own head',
        steps: [
          say('Fear and greed', 'People like to buy when everyone is talking about a share, and sell in panic after a fall. That is buying high and selling low.', 'line:60,64,72,90,118,140,122,96,78,70'),
          { k: 'do' as const, q: 'Tap the point where everybody was most excited', task: 'tap', data: '60,64,72,90,118,140,122,96,78,70', answer: 5, why: 'The top feels the safest, and is the worst moment to buy. You only know it afterwards.' },
          pick('A share you hold falls. What is the useful question?', ['Has something about the company changed?', 'How do I win it back today?'], 0, 'Trying to win it back quickly is how small losses grow.'),
        ],
      },
    ],
  },
  {
    title: 'Reading a chart',
    about: 'What it shows, and what it does not',
    color: '#ffd75e',
    lessons: [
      {
        id: 'chart',
        title: 'The line',
        steps: [
          say('Time across, price up', 'Each point is the price on one day. Always look at the numbers on the side, too: a small move can be drawn to look huge.', 'line:310,316,312,320,331,327,338,342,336,349'),
          { k: 'do' as const, q: 'Tap the lowest price', task: 'tap', data: '88,92,90,84,79,74,81,86,95,93', answer: 5, why: '₹74, and it is easy to see now. On that day nobody knew it was the lowest.' },
          pick('The same share, twice. Which picture is honest?', ['Both, only the scale differs', 'Only the first'], 0, 'The first scale starts at zero, the second is zoomed in. Read the numbers, not the drama.', 'scale:100,101,102,101,103,104'),
          pick('A share rose for three months. Will it rise in the fourth?', ['The chart cannot tell you', 'Yes, it is going up'], 0, 'A chart shows what happened, never what will.'),
        ],
      },
      {
        id: 'candle',
        title: 'Candles',
        steps: [
          say('Four prices in one mark', 'The body runs from the first price of the day to the last. The thin lines show the highest and the lowest.', 'candle:100,118,94,112'),
          pick('This day opened at ₹120 and closed at ₹106. The share...', ['fell', 'rose'], 0, 'It ended lower than it began. Such days are often drawn in red.', 'candle:120,124,101,106'),
          pairs('Match them', [['Open', 'First price of the day'], ['Close', 'Last price of the day'], ['High', 'Top of the thin line'], ['Low', 'Bottom of the thin line']]),
        ],
      },
    ],
  },
  {
    title: 'Time and costs',
    about: 'Growth on growth, prices, and fees',
    color: '#a5e887',
    lessons: [
      {
        id: 'compound',
        title: 'Growth on growth',
        steps: [
          say('Gains earn gains', '₹1,000 growing 10 percent a year is ₹1,100 after one year. The next 10 percent is on ₹1,100, so it adds ₹110. Slow at first, then fast. Real markets never grow this evenly.', 'grow:10,30'),
          { k: 'do' as const, q: 'At 8 percent every year, when has ₹10,000 doubled?', task: 'years', rate: 8, times: 2, why: 'About nine years. A handy trick: 72 divided by the percent gives the years.' },
          pick('Using that trick: how long to double at 6 percent?', ['12 years', '6 years', '72 years'], 0, '72 divided by 6 is 12.'),
        ],
      },
      {
        id: 'inflation',
        title: 'Prices rise too',
        steps: [
          say('Money loses strength', 'If things cost 6 percent more each year, ₹100 buys less every year. That is inflation.'),
          pick('Your savings grew 5 percent, prices rose 6 percent. Are you better off?', ['No, you can buy a little less', 'Yes, by 5 percent'], 0, 'What counts is what is left after inflation.'),
          pick('Something grew 10 percent while prices rose 6. About how much is the real growth?', ['4 percent', '16 percent', '10 percent'], 0, 'Take one from the other, roughly.'),
        ],
      },
      {
        id: 'fees',
        title: 'Small costs add up',
        steps: [
          say('Every trade costs something', 'The broker, the exchange and taxes each take a little. On one trade you hardly notice. On a hundred you do.'),
          pick('Two funds hold the same list. One costs 0.2 percent a year, the other 2 percent. After 20 years...', ['the cheap one is far ahead', 'they are about the same'], 0, '1.8 percent every year, on growing money, is a large part of the whole.', 'fees:10,0.2,2,20'),
          pick('Who surely earns when you buy and sell every day?', ['The broker', 'You', 'The company'], 0, 'They are paid on every trade, whether you win or lose.'),
          say('Taxes', 'Gains and dividends can be taxed, and the rules change. Look them up for the year you are in, or ask a tax adviser.'),
        ],
      },
    ],
  },
  {
    title: 'Do not get fooled',
    about: 'Tips, promises and tricks',
    color: '#ff8f7f',
    lessons: [
      {
        id: 'scam',
        title: 'Too good to be true',
        steps: [
          say('Nobody can promise a return', 'If someone guarantees you profit on shares, it is a lie. That one sentence protects you from most frauds.'),
          pick('Which message is honest?', ['You may lose money', 'Guaranteed 5 percent a week', 'Sure tip, tell nobody'], 0, 'The truth sounds dull.'),
          say('Pump and dump', 'A group buys a tiny share, shouts about it everywhere, and sells to everyone who follows. Then the price collapses.', 'line:12,12,13,19,31,46,52,28,15,9'),
          { k: 'do' as const, q: 'Tap where the shouting began', task: 'tap', data: '12,12,13,19,31,46,52,28,15,9', answer: [2, 3], why: 'It was quiet, and then it rose without any real news. The followers came near the top.' },
          pick('A stranger adds you to a group with daily share tips. Best thing to do?', ['Leave it', 'Try a small amount', 'Ask for more tips'], 0, 'If the tips were good, they would not need you.'),
        ],
      },
      {
        id: 'safe',
        title: 'Stay safe',
        steps: [
          pick('Someone from “your broker” calls and asks for the code on your phone. You...', ['hang up', 'read it out, they are official', 'send a photo'], 0, 'Nobody honest ever needs that code. Call the broker yourself, on the number from their own site.'),
          pick('How do you check an adviser or a broker in India?', ['Look them up on SEBI’s own site', 'By the number of followers', 'By their car'], 0, 'SEBI keeps public lists of everyone who is registered.'),
          pairs('Safe or not?', [['Registered with SEBI', 'A good first check'], ['Guaranteed profit', 'A sure sign of fraud'], ['Asks for your password', 'Never give it'], ['Says you can lose', 'Honest']]),
          say('Now try it', 'The practice market has eight made-up companies and ₹1,00,000 of pretend money. Make your mistakes there.'),
        ],
      },
    ],
  },
];
