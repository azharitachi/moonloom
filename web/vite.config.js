import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In dev, API calls go to `wrangler dev` (npm run dev:api) on port 8787.
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022' },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
});
