import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      // The legacy build of pdf.js carries polyfills, so older browsers work too.
      { find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' },
    ],
  },
  build: { target: ['es2020', 'chrome100', 'firefox114', 'safari15'] },
  worker: { format: 'es' },
  test: { environment: 'node', testTimeout: 60000 },
});
