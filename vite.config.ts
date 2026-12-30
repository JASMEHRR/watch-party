import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Relative base so the site works from any folder or host.
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', modulePreload: { polyfill: false }, rollupOptions: { input: { main: resolve(__dirname, 'index.html'), play: resolve(__dirname, 'play.html'), pool: resolve(__dirname, 'pool.html'), four: resolve(__dirname, 'four.html'), chess: resolve(__dirname, 'chess.html'), stocks: resolve(__dirname, 'stocks.html'), race: resolve(__dirname, 'race.html'), land: resolve(__dirname, 'land.html'), worms: resolve(__dirname, 'worms.html'), deck: resolve(__dirname, 'deck.html'), memory: resolve(__dirname, 'memory.html'), boxes: resolve(__dirname, 'boxes.html'), flip: resolve(__dirname, 'flip.html'), snakes: resolve(__dirname, 'snakes.html'), sketch: resolve(__dirname, 'sketch.html'), fog: resolve(__dirname, 'fog.html'), tv: resolve(__dirname, 'tv.html'), privacy: resolve(__dirname, 'privacy.html'), terms: resolve(__dirname, 'terms.html') }, output: { codeSplitting: { groups: [
    // The tiny pieces many pages share travel as one file, so the front page asks for few
    { name: 'base', test: /preload-helper|roundrect|lucide/, minShareCount: 2 },
  ] } } } },
  define: { __OPI_EXT__: 'false' },
});
