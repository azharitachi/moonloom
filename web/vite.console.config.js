import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The operator Console is a second app built with the same tools as the store: `npm --prefix web run build:console` writes
// console/ui/dist, and the Console server (console/server) hands those files out. In development, `vite --config
// vite.console.config.js` serves it on port 5174 and sends /api calls to a Console started with `node console/server/index.mjs`.
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    outDir: '../console/ui/dist',
    emptyOutDir: true,
    // two pages: the Console, and the small page a free account sees (the server picks one by who is signed in)
    rollupOptions: { input: { console: 'console.html', member: 'member.html' } },
  },
  server: { port: 5174, proxy: { '/api': 'http://127.0.0.1:4780' } },
});
