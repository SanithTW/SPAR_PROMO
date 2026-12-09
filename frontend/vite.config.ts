import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // 5173/5174 are used by other local projects (SPAR Event Library); keep the promo app on its own port.
    port: 5180,
    strictPort: true,
    host: true,
    // Send /api to the backend from the dev server itself, so the app works from any URL
    // (this PC's network address, another machine on the LAN) without calling localhost:5001.
    proxy: {
      '/api': { target: 'http://localhost:5001', changeOrigin: true },
    },
  },
});
