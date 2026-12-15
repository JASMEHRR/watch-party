import { defineConfig } from 'vite';

// Relative base so the site works from any folder or host.
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
  define: { __OPI_EXT__: 'false' },
});
