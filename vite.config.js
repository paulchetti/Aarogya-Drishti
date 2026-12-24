import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { offlineAssets } from './offlineAssets.js';

// https://vitejs.dev/config/
export default defineConfig((env) => ({
  // Branch previews cannot share the live clinical API by default.
  ...(process.env.VERCEL_ENV === 'preview' && {
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify(process.env.PREVIEW_API_URL || '') },
  }),
  plugins: [react(), !process.env.VITEST && offlineAssets(env)],
  server: {
    port: 5173,
    host: true,
    open: false,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  test: {
    exclude: [...configDefaults.exclude, 'aarogya-drishti-ai/tests/**'],
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },
}));
