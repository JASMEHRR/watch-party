// Words for Sketch It: easy to draw, easy to guess, known everywhere.
export const WORDS = `apple, umbrella, elephant, guitar, rocket, pizza, bicycle, lighthouse, cactus, penguin, sandwich, volcano, spider, balloon, camera, castle, dragon, ladder, mushroom, octopus,
rainbow, scissors, snowman, tornado, train, unicorn, violin, whale, zebra, anchor, backpack, banana, bat, beard, bee, birthday cake, bridge, broom, bus, butterfly,
candle, carrot, cat, chair, cherry, chess, chicken, clock, cloud, coconut, compass, cow, crab, cricket bat, crown, cup of tea, dice, dolphin, donkey, door,
drum, duck, egg, eye, fan, feather, fire, fish, flag, flower, fork, frog, ghost, giraffe, glasses, grapes, hammer, hat, headphones, heart,
helicopter, honey, horse, ice cream, igloo, island, jellyfish, juice, kangaroo, key, kite, lamp, leaf, lemon, lion, lipstick, lizard, mango, map, mask,
mermaid, microphone, monkey, moon, mountain, mouse, moustache, nest, noodles, nose, owl, palm tree, panda, parachute, parrot, peacock, pencil, piano, pineapple, pirate,
popcorn, potato, present, pumpkin, puppet, rabbit, rain, ring, river, robot, rose, sail boat, samosa, scarf, school bus, sheep, shark, shoe, shower, skateboard,
sleeping, snail, snake, sock, spoon, star, strawberry, submarine, sun, sunglasses, swimming, sword, table, taxi, teapot, telescope, tent, tiger, toilet, tooth,
toothbrush, tractor, traffic light, treasure, tree, trophy, turtle, television, vacuum, vampire, wallet, waterfall, watermelon, wedding, wheel, wizard, worm, yoga, yo-yo, zip`
  .split(',')
  .map((w) => w.trim());
/** Guesses count whatever the case, spaces and marks. */
export const plain = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '');
/** One letter off, for "so close". */
export function near(a: string, b: string): boolean {
  if (a === b || a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
