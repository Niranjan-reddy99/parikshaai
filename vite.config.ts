import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  // Re-enabled 2026-08-13 (staging only — see CHANGELOG). The June incident that
  // led to disabling this wasn't "service workers are unsafe", it was that the old
  // config precached index.html itself and served that stale shell via
  // navigateFallback, so an already-installed PWA could get stuck pointing at
  // JS/CSS bundle hashes a later deploy had already deleted. This config never
  // precaches or falls back to a cached index.html — navigation requests always
  // go network-first (3s timeout, then cache as an offline-only safety net), so a
  // new deploy is visible immediately. Only the content-hashed JS/CSS/asset
  // bundles are cached, which is safe: a hash never gets reused across deploys,
  // so a cached one is never stale, just eventually unused.
  const disablePwa = mode === 'development';
  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(!disablePwa
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              injectRegister: 'auto',
              // public/manifest.json is hand-maintained (icons already verified
              // artifact-free, theme colors matched to the light redesign) —
              // don't let this plugin generate or inject a competing one.
              manifest: false,
              includeAssets: ['icon.svg', 'apple-touch-icon.png', 'manifest.json'],
              workbox: {
                // Cache lazy page bundles when visited instead of downloading
                // every feature and chart library on each new installation.
                globPatterns: [],
                // vite-plugin-pwa defaults this to 'index.html' internally, which
                // silently re-adds Workbox's own precache-bound NavigationRoute
                // ahead of the runtimeCaching rule below — the exact stale-shell
                // fallback this config exists to avoid. Must override explicitly;
                // omitting this key is NOT the same as disabling it.
                navigateFallback: undefined,
                runtimeCaching: [
                  {
                    urlPattern: ({ url }: { url: URL }) =>
                      url.origin === self.location.origin &&
                      /^\/assets\/[^/]+-[A-Za-z0-9_-]+\.(?:js|css|woff2|png|webp|svg)$/.test(url.pathname),
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'visited-assets-v1',
                      expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
                      cacheableResponse: { statuses: [200] },
                    },
                  },
                  {
                    // The app shell: network-first so a new deploy is picked up
                    // on the very next navigation, not whenever the old service
                    // worker eventually notices it's stale. Cache is only a
                    // fallback for genuinely offline access.
                    urlPattern: ({ request }: { request: Request }) => request.mode === 'navigate',
                    handler: 'NetworkFirst',
                    options: {
                      cacheName: 'app-shell',
                      networkTimeoutSeconds: 3,
                      expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 24 },
                    },
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'google-fonts',
                      expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
                      cacheableResponse: { statuses: [0, 200] },
                    },
                  },
                ],
              },
            }),
          ]
        : []),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;

            if (id.includes('/recharts/')) return 'charts-vendor';
            if (id.includes('/motion/') || id.includes('/framer-motion/')) return 'motion-vendor';
            if (id.includes('/lucide-react/')) return 'icons-vendor';
            if (id.includes('/react/') || id.includes('/react-dom/')) return 'react-vendor';
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'clsx',
        'tailwind-merge',
        'recharts',
        'lucide-react',
        'motion/react',
      ],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify — file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      allowedHosts: ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.io'],
      proxy: {
        '/api': {
          // BACKEND_URL takes priority so VITE_API_URL can be set to a relative path (/api)
          // when tunneling — otherwise the two collide.
          // Falls back to production when nothing is set.
          target: env.BACKEND_URL || (env.VITE_API_URL?.startsWith('http') ? env.VITE_API_URL : null) || (mode === 'development' ? 'http://127.0.0.1:8000' : 'https://api.parikshagpt.in'),
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
      },
      watch: {
        ignored: ['**/backend/**']
      }
    },
  };
});
