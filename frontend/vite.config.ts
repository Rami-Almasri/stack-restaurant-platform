/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

// Dev: http://localhost:5180, API proxied to Laravel on :8100.
// Build: emitted into backend/public/app, where Laravel serves it with SEO tags injected
// at the <!--app-head--> placeholder (see backend/app/Http/Controllers/WebController.php).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: process.env.NODE_ENV === 'production' ? '/app/' : '/',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:8100',
      '/storage': 'http://127.0.0.1:8100',
      '/og': 'http://127.0.0.1:8100',
    },
  },
  build: {
    outDir: '../backend/public/app',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('motion')) return 'motion';
            if (id.includes('pusher') || id.includes('laravel-echo')) return 'realtime';
            if (id.includes('react')) return 'react';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
