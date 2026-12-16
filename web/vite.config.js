import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// https://vitejs.dev/config/
export default defineConfig({
  base: '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@crons/shared': path.resolve(__dirname, '../packages/shared/src/index.ts'),
    },
  },
  server: {
    proxy: {
      '/api/v1': {
        target: 'http://localhost/harshit_invoice_website',
        changeOrigin: true,
      },
      '/invoice_backend/api': {
        target: 'http://localhost/harshit_invoice_website',
        changeOrigin: true,
      },
      '/invoice_backend/uploads': {
        target: 'http://localhost/harshit_invoice_website',
        changeOrigin: true,
      },
    },
  },
});
