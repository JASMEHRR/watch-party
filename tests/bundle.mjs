// Loads one of the site's own modules in Node, with chosen imports swapped for stand-ins.
import { rolldown } from 'rolldown';
import { fileURLToPath } from 'node:url';

/** stand: { './account': 'export const accountNow = () => null;' } */
export async function load(file, stand = {}) {
  const build = await rolldown({
    input: fileURLToPath(new URL(`../src/${file}`, import.meta.url)),
    plugins: [{ name: 'stand-ins', resolveId: (id) => (id in stand ? `\0${id}` : null), load: (id) => (id[0] === '\0' && id.slice(1) in stand ? stand[id.slice(1)] : null) }],
  });
  const { output } = await build.generate({ format: 'es', codeSplitting: false });
  return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`);
}
