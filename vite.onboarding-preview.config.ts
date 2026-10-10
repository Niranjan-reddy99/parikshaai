import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Only the isolated tour is bundled. No App, auth, backend, or service worker.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { 'import.meta.env.VITE_ONBOARDING_PREVIEW': 'true' },
  build: {
    outDir: 'dist/onboarding-preview',
    rollupOptions: { input: 'onboarding-preview.html' },
  },
});
