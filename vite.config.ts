import { defineConfig } from 'vite';

// The built site is served from a per-run sub-path, never guaranteed to be the
// origin root, so every emitted URL (JS, CSS and art alike) must be page-relative.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
  },
});
