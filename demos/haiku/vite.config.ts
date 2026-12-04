import { defineConfig } from 'vite';

// Fixed port 4176: 4173-4175 are taken on the build machine.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 4176, strictPort: true },
  preview: { host: '127.0.0.1', port: 4176, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
});
