// The sleep timer and privacy guard rules, fed made-up camera readings (no browser needed).
// Usage: node tests/watchers.mjs
import { GuardWatch, OPEN_RESET_MS, SleepWatch } from '../src/watchers.ts';
import { makeChecker } from './helpers.mjs';

const { check, state } = makeChecker();
const look = (at, eyesClosed, people = eyesClosed === null ? 0 : 1) => ({ at, faces: people, eyesClosed, people });

// Feeds readings every `step` ms from `from` to `to`, returns the events that came out.
function run(watch, from, to, eyes, step = 250, people) {
  const events = [];
  for (let t = from; t <= to; t += step) {
    const e = watch.update(look(t, typeof eyes === 'function' ? eyes(t) : eyes, people));
    if (e) events.push([t, e]);
  }
  return events;
}

{
  const w = new SleepWatch(2 * 60000);
  const ev = run(w, 0, 125000, true);
  check('eyes closed for 2 minutes sets off a 2 minute timer', ev.length === 1 && ev[0][1] === 'asleep' && ev[0][0] >= 120000 && ev[0][0] <= 121000, JSON.stringify(ev));
  const back = run(w, 125250, 130000, false);
  check('eyes open again says awake once', back.length === 1 && back[0][1] === 'awake' && back[0][0] - 125250 >= OPEN_RESET_MS, JSON.stringify(back));
}
{
  const w = new SleepWatch(60000);
  // Awake and blinking: one closed look every 4 s.
  const ev = run(w, 0, 10 * 60000, (t) => t % 4000 === 0);
  check('blinking for 10 minutes never counts as asleep', ev.length === 0 && w.closedFor < 2000, `closed ${w.closedFor} ms`);
}
{
  const w = new SleepWatch(60000);
  run(w, 0, 50000, true);
  const held = w.closedFor;
  run(w, 50250, 80000, null); // turned over, face out of view
  check('no face in view holds the count', w.closedFor === held, `${held} then ${w.closedFor}`);
  const ev = run(w, 80250, 92000, true);
  check('the count carries on after the face is back', ev.length === 1 && ev[0][1] === 'asleep', JSON.stringify(ev));
}
{
  const w = new SleepWatch(60000);
  run(w, 0, 40000, true);
  run(w, 40250, 41250, false); // a quick look, shorter than OPEN_RESET_MS
  check('a quick look does not restart the count', w.closedFor >= 39000, `${w.closedFor} ms`);
  run(w, 41500, 41500 + OPEN_RESET_MS + 500, false);
  check('eyes open long enough restart it', w.closedFor === 0, `${w.closedFor} ms`);
}
{
  const w = new SleepWatch(60000);
  w.update(look(0, true));
  w.update(look(10 * 60000, true)); // the tab froze for 10 minutes
  check('a long gap between looks counts as 2 s, not 10 minutes', w.closedFor === 2000, `${w.closedFor} ms`);
}
{
  const g = new GuardWatch();
  const one = [g.update(look(0, false, 2)), g.update(look(250, false, 1))];
  check('one odd frame with a second face does nothing', !one.includes(true));
  const short = run(g, 1000, 1500, false, 250, 2);
  g.update(look(1750, false, 1));
  check('a second person in view for half a second does nothing', short.length === 0, JSON.stringify(short));
  const g2 = new GuardWatch();
  const hits = [];
  for (let t = 0; t <= 3000; t += 250) if (g2.update(look(t, false, 2))) hits.push(t);
  check('the guard goes off after about 0.8 s, once', hits.length === 1 && hits[0] >= 800 && hits[0] <= 1000, JSON.stringify(hits));
  run(g2, 3250, 4750, false, 250, 1);
  const again = [];
  for (let t = 5000; t <= 6500; t += 250) if (g2.update(look(t, false, 2))) again.push(t);
  check('it can go off again after the person left view', again.length === 1, JSON.stringify(again));
  // A head turning away for one look should not start the count over.
  const g3 = new GuardWatch();
  const seq = [2, 2, 1, 2, 2, 2];
  const fired = seq.map((p, i) => g3.update(look(i * 250, false, p)));
  check('one missed look does not start the count again', fired.includes(true), JSON.stringify(fired));
  // Faces that flicker in and out (a poster or reflection the model half sees) do not set it off.
  const g4 = new GuardWatch();
  const flicker = [];
  for (let i = 0; i < 20; i++) if (g4.update(look(i * 250, false, i % 2 ? 2 : 1))) flicker.push(i);
  check('a face that flickers every other look does nothing', flicker.length === 0, JSON.stringify(flicker));
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
