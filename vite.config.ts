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
  const disablePwa = true; // Force disable PWA to prevent cached routing lockups in production
  return {
    plugins: [
      // /sprint is its own page (sprint/index.html). Firebase Hosting rewrites the
      // clean URL in production; do the same for the dev and preview servers.
      {
        name: 'sprint-clean-url',
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (req.url === '/sprint' || req.url?.startsWith('/sprint?')) req.url = `/sprint/index.html${req.url.slice(7)}`;
            next();
          });
        },
        configurePreviewServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (req.url === '/sprint' || req.url?.startsWith('/sprint?')) req.url = `/sprint/index.html${req.url.slice(7)}`;
            next();
          });
        },
      },
      react(),
      tailwindcss(),
      ...(!disablePwa
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              includeAssets: ['icon.svg', 'apple-touch-icon.png'],
              manifest: {
                name: 'ParikshaGPT — PYQ Intelligence',
                short_name: 'ParikshaGPT',
                description: 'Practice official PYQs from UPSC, APPSC, TSPSC, SSC and more with AI explanations and pattern intelligence.',
                theme_color: '#0d1f1e',
                background_color: '#0d1f1e',
                display: 'standalone',
                orientation: 'portrait',
                scope: '/',
                start_url: '/',
                icons: [
                  {
                    src: 'pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                  },
                  {
                    src: 'pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                  },
                  {
                    src: 'pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
                navigateFallbackDenylist: [/^\/api/, /^\/questions/, /^\/admin/, /^\/__\/auth/],
                runtimeCaching: [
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
        // Two pages: the app, and the standalone Sprint page at /sprint.
        input: {
          main: path.resolve(__dirname, 'index.html'),
          sprint: path.resolve(__dirname, 'sprint/index.html'),
        },
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;

            // Small helpers shared by app code and recharts. Without this rule Vite
            // puts them in charts-vendor and every page has to download recharts.
            if (id.includes('/clsx/') || id.includes('/tailwind-merge/')) return 'utils-vendor';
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
          target: env.BACKEND_URL || (env.VITE_API_URL?.startsWith('http') ? env.VITE_API_URL : null) || 'https://api.parikshagpt.in',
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
