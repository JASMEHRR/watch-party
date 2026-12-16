import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: './',
  define: { __OPI_EXT__: 'false' },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  server: { fs: { allow: ['..'] } },
});
