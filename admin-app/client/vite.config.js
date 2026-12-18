import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In development the app runs on Vite (5173) and talks to the server on 3000 through this proxy,
// so cookies stay same-origin exactly as in production (where server.js serves dist/).
const server = process.env.ADMIN_SERVER || 'http://localhost:3000';
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': server, '/auth': server, '/health': server, '/e': server }
  },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 800 }
});
