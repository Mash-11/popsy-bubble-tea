import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        account: resolve(import.meta.dirname, 'account.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
      },
    },
  },
  server: {
    // /api is proxied to the local API server (npm run dev:api).
    proxy: { '/api': process.env.API_PROXY || 'http://localhost:3001' },
  },
});
