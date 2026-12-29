// Words for Sketch It: easy to draw, easy to guess, known everywhere.
export const WORDS = `apple, umbrella, elephant, guitar, rocket, pizza, bicycle, lighthouse, cactus, penguin, sandwich, volcano, spider, balloon, camera, castle, dragon, ladder, mushroom, octopus,
rainbow, scissors, snowman, tornado, train, unicorn, violin, whale, zebra, anchor, backpack, banana, bat, beard, bee, birthday cake, bridge, broom, bus, butterfly,
candle, carrot, cat, chair, cherry, chess, chicken, clock, cloud, coconut, compass, cow, crab, cricket bat, crown, cup of tea, dice, dolphin, donkey, door,
drum, duck, egg, eye, fan, feather, fire, fish, flag, flower, fork, frog, ghost, giraffe, glasses, grapes, hammer, hat, headphones, heart,
helicopter, honey, horse, ice cream, igloo, island, jellyfish, juice, kangaroo, key, kite, lamp, leaf, lemon, lion, lipstick, lizard, mango, map, mask,
mermaid, microphone, monkey, moon, mountain, mouse, moustache, nest, noodles, nose, owl, palm tree, panda, parachute, parrot, peacock, pencil, piano, pineapple, pirate,
popcorn, potato, present, pumpkin, puppet, rabbit, rain, ring, river, robot, rose, sail boat, samosa, scarf, school bus, sheep, shark, shoe, shower, skateboard,
sleeping, snail, snake, sock, spoon, star, strawberry, submarine, sun, sunglasses, swimming, sword, table, taxi, teapot, telescope, tent, tiger, toilet, tooth,
toothbrush, tractor, traffic light, treasure, tree, trophy, turtle, television, vacuum, vampire, wallet, waterfall, watermelon, wedding, wheel, wizard, worm, yoga, yo-yo, zip,
acorn, aeroplane, alarm clock, alien, ambulance, angel, ant, arrow, astronaut, avocado, baby, badminton, ball, bandage, bank, barbecue, basket, basketball, bath, battery,
beach, bear, bed, bell, belt, bench, binoculars, bird, blanket, bone, book, boots, bottle, bow tie, bowling, bread, brick, broccoli, bubbles, bucket,
burger, cage, calculator, calendar, campfire, car wash, cards, cave, chain, cheese, chef, chimney, chocolate, church, cinema, circus, clown, coat, coffee, comb,
computer, cookie, corn, crayon, crocodile, cupcake, curtain, dancing, deer, desert, diamond, dinosaur, doctor, doll, donut, dream, dress, dustbin, eagle, earphones,
earth, elbow, envelope, escalator, fairy, farmer, fence, ferris wheel, finger, fire engine, fireworks, fishing, flamingo, flashlight, flood, football, footprint, fountain, fox, fridge,
garage, garden, garlic, gate, genie, gift, globe, glove, glue, goat, goggles, gorilla, grass, graveyard, hair dryer, hairbrush, hand, hedgehog, hook, hospital,
hot air balloon, hotel, iron, jacket, jam, jeans, jungle, ketchup, king, kitchen, knee, knight, knot, koala, laptop, laundry, lemonade, letter, light bulb, lightning,
lock, lollipop, luggage, magnet, mailbox, maze, medal, milk, mirror, mosquito, motorbike, museum, necklace, needle, newspaper, ninja, ocean, onion, orange, oven,
paint, pancake, paper plane, passport, peanut, pillow, pirate ship, plate, police car, pool, puzzle, pyramid, queen, radio, railway, rice, roller coaster, roof, rope, ruler,
sandcastle, saxophone, scarecrow, seahorse, seesaw, shell, shopping cart, skeleton, skirt, slide, sloth, smoke, sneeze, soap, soup, spaceship, spaghetti, squirrel, stairs, starfish,
statue, sunrise, surfboard, swan, swing, tablet, tap, tattoo, teacher, tennis, tie, toast, tomato, torch, towel, toy, trampoline, trousers, trumpet, tunnel,
ufo, vase, village, wave, web, wheelchair, whistle, window, wind, windmill, wings, witch, wolf, zombie, auto rickshaw, bangle, chai, coconut tree, curry, elephant ride,
henna, kabaddi, ludo, marigold, monsoon, mosque, namaste, paneer, rangoli, sari, sitar, tabla, taj mahal, temple, tiffin, turban, bullock cart, cobra, diya, jalebi`
  .split(',')
  .map((w) => w.trim());
/** Guesses count whatever the case, spaces and marks. */
export const plain = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]/gu, '');
/** A letter with its marks counts as one, in any alphabet. */
const parts = (w: string): string[] => w.match(/[\p{L}\p{N}]\p{M}*|[^]/gu) ?? [];
const isLetter = (p: string): boolean => /^[\p{L}\p{N}]/u.test(p);
/** The places in a word that hold a letter. */
export const letters = (w: string): number[] => parts(w).flatMap((p, i) => (isLetter(p) ? [i] : []));
/** The word with a blank for every letter that is not shown yet. */
export const masked = (w: string, shown: Set<number>): string =>
  parts(w)
    .map((p, i) => (isLetter(p) && !shown.has(i) ? '_' : p))
    .join('');
/** One letter off, for "so close". */
export function near(a: string, b: string): boolean {
  if (a === b || a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
