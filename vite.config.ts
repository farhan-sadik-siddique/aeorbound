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
          '**/chunk-drawer-*.js',
          '**/chunk-cmdk-*.js',
          '**/chunk-lightbox-*.js',
          '**/chunk-lightbox-*.css',
          '**/chunk-chess-*.js',
          '**/chunk-chess-*.css',
          '**/CallOverlay-*.js',
          '**/webrtcSession-*.js',
          '**/WatchTogetherView-*.js',
          '**/chunk-ml-*.js',
          '**/chunk-games-fx-*.js',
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
            if (
              id.includes('react-chessboard') ||
              id.includes('/chess.js/') ||
              id.includes('@dnd-kit/')
            ) {
              return 'chunk-chess';
            }
            if (id.includes('yet-another-react-lightbox')) {
              return 'chunk-lightbox';
            }
            if (
              id.includes('@base-ui/react') ||
              id.includes('@base-ui/utils') ||
              id.includes('@floating-ui/')
            ) {
              return 'chunk-drawer';
            }
            if (
              id.includes('/cmdk/') ||
              id.includes('@radix-ui/') ||
              id.includes('react-remove-scroll') ||
              id.includes('use-callback-ref') ||
              id.includes('use-sidecar') ||
              id.includes('react-style-singleton') ||
              id.includes('get-nonce') ||
              id.includes('detect-node-es')
            ) {
              return 'chunk-cmdk';
            }
            if (id.includes('canvas-confetti') || id.includes('perfect-freehand')) {
              return 'chunk-games-fx';
            }
            if (id.includes('@huggingface/transformers') || id.includes('onnxruntime-')) {
              return 'chunk-ml';
            }
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/')) {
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
