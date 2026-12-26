import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      manifest: false,
      workbox: {
        // Precache strictly static app-shell assets. Never cache Supabase API
        // responses, auth payloads, user data, wasm binaries, or ML weights.
        globPatterns: ['**/*.{html,js,css,woff2,svg,png,json}'],
        globIgnores: [
          '**/ort-wasm*.wasm',
          '**/*.wasm',
          '**/onDeviceWorker-*.js',
          '**/node_modules/**/*',
        ],
        navigateFallback: '/offline.html',
        navigateFallbackDenylist: [
          /^\/rest\//,
          /^\/auth\//,
          /^\/storage\//,
          /^\/realtime\//,
          /^\/functions\//,
          /^\/api\//,
        ],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        importScripts: ['/sw-push.js'],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules')) {
            if (id.includes('/react/') || id.includes('/react-dom/')) {
              return 'vendor-react';
            }
            if (id.includes('@supabase/')) {
              return 'vendor-supabase';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
          }
          return undefined;
        },
      },
    },
  },
});
